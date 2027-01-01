/**
 * 挂卡管理器
 *
 * 基于 GameSimulator 实现自动挂卡流程：
 * - 队列管理
 * - 自动轮换
 * - 卡牌掉落检测（通过 Badge API 轮询）
 * - 并发控制
 */

import type SteamUser from 'steam-user';
import { GameSimulator } from './GameSimulator.js';
import type {
  CardDropStatus,
  CardFarmConfig,
  CardFarmState,
  FarmableGame,
} from '../types/index.js';

export interface CardFarmerCallbacks {
  /** 当前游戏切换回调 */
  onGameSwitch?: (game: FarmableGame) => void;
  /** 卡牌掉落回调 */
  onCardDrop?: (status: CardDropStatus) => void;
  /** 挂卡完成回调 */
  onComplete?: (appid: number) => void;
  /** 错误回调 */
  onError?: (error: Error) => void;
  /** 状态变化回调 */
  onStateChange?: (state: CardFarmState) => void;
  /** 日志回调 */
  onLog?: (message: string) => void;
}

/**
 * 挂卡管理器
 *
 * 协调多个游戏的挂卡调度，支持队列、轮换和自动停止。
 */
export class CardFarmer {
  private simulator: GameSimulator;
  private queue: FarmableGame[] = [];
  private currentBatch: FarmableGame[] = [];
  private currentGame: FarmableGame | null = null;
  private state: CardFarmState;
  private config: Required<CardFarmConfig>;
  private callbacks: CardFarmerCallbacks;
  private rotateTimer: NodeJS.Timeout | null = null;
  private switchTimer: NodeJS.Timeout | null = null;
  private checkTimer: NodeJS.Timeout | null = null;

  constructor(
    _user: SteamUser,
    simulator: GameSimulator,
    config: CardFarmConfig = {},
    callbacks: CardFarmerCallbacks = {}
  ) {
    this.simulator = simulator;
    this.config = {
      maxConcurrent: 1,
      maxTimePerGame: 180,
      switchInterval: 3600,
      autoRotate: false,
      checkInterval: 60000,
      ...config,
    };
    this.callbacks = callbacks;
    this.state = this.buildState();
  }

  /**
   * 添加游戏到挂卡队列
   */
  addToQueue(games: FarmableGame | FarmableGame[]): void {
    const arr = Array.isArray(games) ? games : [games];
    for (const game of arr) {
      if (!this.queue.some((g) => g.appid === game.appid)) {
        this.queue.push(game);
      }
    }
    this.sortQueue();
    this.emitStateChange();
    this.log(`已添加 ${arr.length} 款游戏到挂卡队列`);
  }

  /**
   * 从挂卡队列移除游戏
   */
  removeFromQueue(appid: number): void {
    const before = this.queue.length;
    this.queue = this.queue.filter((g) => g.appid !== appid);
    if (this.queue.length < before) {
      this.emitStateChange();
      this.log(`已从队列移除 AppID ${appid}`);
    }
  }

  /**
   * 清空挂卡队列
   */
  clearQueue(): void {
    this.queue = [];
    this.emitStateChange();
    this.log('已清空挂卡队列');
  }

  /**
   * 开始挂卡
   */
  async start(): Promise<void> {
    if (this.state.isRunning && !this.state.isPaused) {
      this.log('挂卡已在运行中');
      return;
    }

    if (this.state.isPaused) {
      this.resume();
      return;
    }

    if (this.queue.length === 0) {
      this.log('挂卡队列为空，无法开始');
      return;
    }

    this.state.isRunning = true;
    this.state.isPaused = false;
    this.emitStateChange();

    this.log('开始挂卡');
    await this.processQueue();
  }

  /**
   * 暂停挂卡
   */
  pause(): void {
    if (!this.state.isRunning || this.state.isPaused) return;

    this.state.isPaused = true;
    this.stopTimers();
    this.simulator.stopAll();
    this.emitStateChange();
    this.log('挂卡已暂停');
  }

  /**
   * 恢复挂卡
   */
  resume(): void {
    if (!this.state.isRunning || !this.state.isPaused) return;

    this.state.isPaused = false;
    this.emitStateChange();
    this.log('挂卡已恢复');

    if (this.currentGame) {
      this.simulator.simulateGame(this.currentGame.appid, this.currentGame.name);
      this.startTimers();
    } else {
      void this.processQueue();
    }
  }

  /**
   * 停止所有挂卡
   *
   * 将当前正在运行的游戏归还到队列头部，以便下次 start() 时继续
   */
  stop(): void {
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.currentGame = null;

    // 将正在运行的游戏归还到队列头部
    if (this.currentBatch.length > 0) {
      this.queue.unshift(...this.currentBatch);
      this.currentBatch = [];
    }

    this.stopTimers();
    this.simulator.stopAll();
    this.emitStateChange();
    this.log('挂卡已停止');
  }

  /**
   * 取消挂卡（清空队列并停止）
   */
  cancel(): void {
    this.clearQueue();
    this.stop();
  }

  /**
   * 获取当前状态
   */
  getState(): CardFarmState {
    return this.buildState();
  }

  /**
   * 处理队列中的下一个游戏
   */
  private async processQueue(): Promise<void> {
    if (!this.state.isRunning || this.state.isPaused) return;

    if (this.queue.length === 0) {
      this.log('挂卡队列已空');
      this.state.isRunning = false;
      this.currentGame = null;
      this.simulator.stopAll();
      this.emitStateChange();
      return;
    }

    // 取出队列中前 N 个游戏（并发控制）
    const batchSize = Math.min(this.config.maxConcurrent, this.queue.length);
    const batch: FarmableGame[] = [];
    for (let i = 0; i < batchSize; i++) {
      const game = this.queue.shift();
      if (game) batch.push(game);
    }

    if (batch.length === 0) return;

    this.currentBatch = batch;
    this.currentGame = batch[0];

    const appids = batch.map((g) => g.appid);
    this.simulator.simulateGames(appids);

    for (const game of batch) {
      this.callbacks.onGameSwitch?.(game);
      this.log(`开始挂卡: ${game.name} (AppID ${game.appid}, 剩余 ${game.cardsRemaining} 张卡牌)`);
    }

    this.emitStateChange();
    this.startTimers();
  }

  /**
   * 完成当前批次，处理下一个
   */
  private completeCurrentBatch(reason: 'timeout' | 'cardsDropped' | 'stopped'): void {
    const batch = this.simulator.getActiveAppIds();

    for (const appid of batch) {
      this.state.completedGames.push(appid);
      this.callbacks.onComplete?.(appid);

      const game = this.currentGame;
      if (game?.appid === appid) {
        this.log(`挂卡完成 [${reason}]: ${game.name} (AppID ${appid})`);
      }
    }

    this.simulator.stopAll();
    this.stopTimers();
    this.currentGame = null;
    this.currentBatch = [];

    void this.processQueue();
  }

  /**
   * 启动轮换和检测定时器
   */
  private startTimers(): void {
    this.stopTimers();

    // 最大时长定时器
    const maxTimeMs = this.config.maxTimePerGame * 60 * 1000;
    this.rotateTimer = setTimeout(() => {
      this.log(`当前批次达到最大挂卡时长 ${this.config.maxTimePerGame} 分钟，切换下一批`);
      this.completeCurrentBatch('timeout');
    }, maxTimeMs);

    // 自动轮换定时器（如果启用且队列长度超过并发数）
    if (this.config.autoRotate && this.queue.length > 0) {
      this.switchTimer = setTimeout(() => {
        this.log(`自动轮换时间到 ${this.config.switchInterval} 秒，切换下一批`);
        this.completeCurrentBatch('timeout');
      }, this.config.switchInterval * 1000);
    }

    // 卡牌掉落检测定时器
    if (this.config.checkInterval > 0) {
      this.checkTimer = setInterval(() => {
        void this.checkCardDrops();
      }, this.config.checkInterval);
      // 立即执行一次检测
      void this.checkCardDrops();
    }
  }

  /**
   * 停止所有定时器
   */
  private stopTimers(): void {
    if (this.rotateTimer) {
      clearTimeout(this.rotateTimer);
      this.rotateTimer = null;
    }
    if (this.switchTimer) {
      clearTimeout(this.switchTimer);
      this.switchTimer = null;
    }
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
  }

  /**
   * 检查卡牌掉落
   *
   * 注意：node-steam-user 没有直接暴露卡牌掉落 API，
   * 实际项目中应结合 Steam Web API (IPlayerService/GetBadges) 或 PICS 获取精确状态。
   *
   * TODO: 生产环境实现思路：
   * 1. 通过 user.getWebSession() 获取 web auth cookie
   * 2. 调用 /profiles/{steamid}/badges/ 获取卡牌数据
   * 3. 解析 progress_info_bold 元素获取剩余卡牌数
   * 4. 当 cardsRemaining=0 时，标记该游戏已完成
   *
   * 当前版本：cardsRemaining 设置为 -1（未知），避免 consumers 误判为"已完成"
   */
  private async checkCardDrops(): Promise<void> {
    if (!this.state.isRunning || this.state.isPaused) return;

    try {
      // TODO: 集成精确的卡牌掉落检测
      // 方式 1: 通过外部 WebAPIClient 调用 GetBadges
      // 方式 2: 通过 node-steam-user 的 PICS/内部消息
      // 当前仅作为占位，触发回调供上层实现
      const activeAppIds = this.simulator.getActiveAppIds();
      for (const appid of activeAppIds) {
        this.callbacks.onCardDrop?.({
          appid,
          cardsDropped: 0,
          cardsRemaining: -1, // -1 表示"未知"，避免误判为已完成
          totalCards: 0,
        });
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.callbacks.onError?.(error);
    }
  }

  /**
   * 按剩余卡牌数降序排序队列
   */
  private sortQueue(): void {
    this.queue.sort((a, b) => b.cardsRemaining - a.cardsRemaining);
  }

  /**
   * 构建状态对象
   */
  private buildState(): CardFarmState {
    return {
      currentGame: this.currentGame,
      queue: [...this.queue],
      activeAppIds: this.simulator.getActiveAppIds(),
      isRunning: this.state?.isRunning ?? false,
      isPaused: this.state?.isPaused ?? false,
      completedGames: [...(this.state?.completedGames ?? [])],
      droppedCards: this.state?.droppedCards ?? 0,
    };
  }

  /**
   * 触发状态变化回调
   */
  private emitStateChange(): void {
    this.state = this.buildState();
    this.callbacks.onStateChange?.(this.state);
  }

  /**
   * 记录日志
   */
  private log(message: string): void {
    const timestamp = new Date().toISOString();
    const fullMessage = `[${timestamp}] ${message}`;
    this.callbacks.onLog?.(fullMessage);
  }
}
