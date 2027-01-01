/**
 * 游戏模拟器
 *
 * 通过 Steam CM Protocol 的 gamesPlayed 消息，让 Steam 服务器认为
 * 指定游戏正在运行。适用于：
 * - 挂游戏时长
 * - 触发卡牌掉落
 * - 展示"正在游玩"状态
 */

import SteamUser from 'steam-user';
import type { GameSimulationState } from '../types/index.js';

export interface GameSimulatorConfig {
  /** 游戏状态变化回调 */
  onGameStatusChange?: (appid: number, status: 'playing' | 'stopped') => void;
  /** 错误回调 */
  onError?: (error: Error) => void;
}

/**
 * 游戏模拟器
 *
 * 管理当前"运行中"的游戏列表，并通过 Steam CM Protocol 与服务器同步状态。
 */
export class GameSimulator {
  private user: SteamUser;
  private activeGames: Map<number, GameSimulationState> = new Map();
  private config: GameSimulatorConfig;

  constructor(user: SteamUser, config: GameSimulatorConfig = {}) {
    this.user = user;
    this.config = config;
    this.attachEventHandlers();
  }

  /**
   * 模拟运行单个游戏
   *
   * @param appid 游戏 AppID
   * @param name 游戏名称（可选，用于日志/展示）
   */
  simulateGame(appid: number, name?: string): void {
    this.activeGames.set(appid, {
      appid,
      name,
      startedAt: Date.now(),
    });
    this.syncGamesPlayed();
    this.config.onGameStatusChange?.(appid, 'playing');
  }

  /**
   * 模拟运行多个游戏（批量挂卡）
   *
   * @param appids 游戏 AppID 数组
   */
  simulateGames(appids: number[]): void {
    const now = Date.now();
    for (const appid of appids) {
      if (!this.activeGames.has(appid)) {
        this.activeGames.set(appid, {
          appid,
          startedAt: now,
        });
      }
    }
    this.syncGamesPlayed();

    for (const appid of appids) {
      this.config.onGameStatusChange?.(appid, 'playing');
    }
  }

  /**
   * 停止指定游戏的模拟运行
   *
   * @param appid 游戏 AppID
   */
  stopGame(appid: number): void {
    if (this.activeGames.delete(appid)) {
      this.syncGamesPlayed();
      this.config.onGameStatusChange?.(appid, 'stopped');
    }
  }

  /**
   * 停止所有游戏的模拟运行
   */
  stopAll(): void {
    const wasPlaying = this.activeGames.size > 0;
    const appids = Array.from(this.activeGames.keys());
    this.activeGames.clear();

    if (wasPlaying) {
      this.syncGamesPlayed();
      for (const appid of appids) {
        this.config.onGameStatusChange?.(appid, 'stopped');
      }
    }
  }

  /**
   * 获取当前正在模拟运行的游戏列表
   */
  getActiveGames(): GameSimulationState[] {
    return Array.from(this.activeGames.values());
  }

  /**
   * 获取当前正在模拟运行的 AppID 列表
   */
  getActiveAppIds(): number[] {
    return Array.from(this.activeGames.keys());
  }

  /**
   * 判断指定游戏是否正在模拟运行
   */
  isPlaying(appid: number): boolean {
    return this.activeGames.has(appid);
  }

  /**
   * 同步 gamesPlayed 状态到 Steam 服务器
   */
  private syncGamesPlayed(): void {
    const games = Array.from(this.activeGames.keys());
    try {
      this.user.gamesPlayed(games);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.config.onError?.(error);
    }
  }

  /**
   * 附加事件处理器
   */
  private attachEventHandlers(): void {
    // 当服务器确认游戏启动/退出时更新内部状态
    this.user.on('appLaunched', (_appid: number) => {
      // 服务器已确认游戏启动，可以在这里触发额外逻辑
    });

    this.user.on('appQuit', (appid: number) => {
      // 如果服务器报告游戏已退出，但我们认为它还在运行，可能是被外部因素停止
      if (this.activeGames.has(appid)) {
        this.activeGames.delete(appid);
        this.config.onGameStatusChange?.(appid, 'stopped');
        // 服务器主动通知退出时，需重新同步当前游戏列表
        this.syncGamesPlayed();
      }
    });
  }
}
