/**
 * Steam CM Protocol 客户端
 *
 * 基于 node-steam-user 的高层封装，提供：
 * - 登录管理（支持 refresh token）
 * - 游戏模拟运行（挂时长/挂卡）
 * - 挂卡农场调度
 * - PICS/Depot 信息访问
 * - 统一事件系统
 */

import SteamUser from 'steam-user';
import { LoginManager } from './auth/LoginManager.js';
import { GameSimulator } from './gaming/GameSimulator.js';
import { CardFarmer } from './gaming/CardFarmer.js';
import { PICSClient } from './pics/PICSClient.js';
import type {
  SteamCredentials,
  SteamClientOptions,
  SteamConnectionStatus,
  LoginResult,
  SteamClientEventListener,
  SteamClientEvents,
  CardFarmConfig,
  FarmableGame,
} from './types/index.js';
import type { CardFarmerCallbacks } from './gaming/index.js';

export interface SteamClientConfig {
  credentials: SteamCredentials;
  options?: SteamClientOptions;
  /**
   * Steam Guard 验证码回调
   */
  onSteamGuard?: (
    domain: string | null,
    lastCodeWrong: boolean
  ) => Promise<string>;
}

/**
 * Steam CM Protocol 客户端
 */
export class SteamClient {
  private user: SteamUser;
  private loginManager: LoginManager;
  private simulator: GameSimulator;
  private farmer: CardFarmer;
  private pics: PICSClient;
  private status: SteamConnectionStatus = 'disconnected';
  private eventListeners = new Map<keyof SteamClientEvents, Set<(...args: unknown[]) => void>>();
  private steamId: string | null = null;
  private accountName: string | null = null;

  constructor(config: SteamClientConfig) {
    this.loginManager = new LoginManager({
      credentials: config.credentials,
      options: config.options,
      onSteamGuard: config.onSteamGuard,
    });
    this.user = this.loginManager.getUser();
    this.simulator = new GameSimulator(this.user, {
      onGameStatusChange: (appid, status) => {
        this.emit(status === 'playing' ? 'gameStarted' : 'gameStopped', { appid });
      },
      onError: (error) => this.emit('error', { error }),
    });
    this.farmer = new CardFarmer(this.user, this.simulator);
    this.pics = new PICSClient(this.user);

    this.attachConnectionHandlers();
  }

  // ═══ 登录/连接 ═══

  /**
   * 登录 Steam
   *
   * 注意：'loggedOn' 事件和 status 设置由 attachConnectionHandlers 中的
   * user.on('loggedOn') 统一处理，此处不再重复触发，避免双重事件。
   */
  async login(): Promise<LoginResult> {
    this.setStatus('loggingOn');
    const result = await this.loginManager.login();

    if (!result.success) {
      this.setStatus('error', result.error);
    }
    // 成功时由 attachConnectionHandlers 中的 user.on('loggedOn') 统一处理状态和事件

    return result;
  }

  /**
   * 登出 Steam
   */
  logout(): void {
    this.setStatus('disconnecting');
    this.simulator.stopAll();
    this.farmer.stop();
    this.loginManager.logout();
    this.steamId = null;
    this.accountName = null;
    this.setStatus('disconnected');
    this.emit('loggedOff', undefined);
  }

  /**
   * 是否已登录
   */
  isLoggedOn(): boolean {
    return this.status === 'loggedOn';
  }

  /**
   * 获取当前 Steam ID
   */
  getSteamId(): string | null {
    return this.steamId;
  }

  /**
   * 获取当前账号名
   */
  getAccountName(): string | null {
    return this.accountName;
  }

  /**
   * 获取当前连接状态
   */
  getStatus(): SteamConnectionStatus {
    return this.status;
  }

  // ═══ 游戏模拟 ═══

  /**
   * 模拟运行单个游戏
   */
  simulateGame(appid: number, name?: string): void {
    this.simulator.simulateGame(appid, name);
  }

  /**
   * 模拟运行多个游戏
   */
  simulateGames(appids: number[]): void {
    this.simulator.simulateGames(appids);
  }

  /**
   * 停止模拟运行指定游戏
   */
  stopGame(appid: number): void {
    this.simulator.stopGame(appid);
  }

  /**
   * 停止所有游戏模拟
   */
  stopAllGames(): void {
    this.simulator.stopAll();
  }

  /**
   * 获取正在模拟运行的游戏列表
   */
  getActiveGames() {
    return this.simulator.getActiveGames();
  }

  /**
   * 获取正在模拟运行的 AppID 列表
   */
  getActiveAppIds(): number[] {
    return this.simulator.getActiveAppIds();
  }

  // ═══ 挂卡农场 ═══

  /**
   * 配置 CardFarmer
   */
  configureFarmer(config: CardFarmConfig, callbacks?: CardFarmerCallbacks): void {
    // 先停止旧 farmer 的定时器，防止泄漏
    this.farmer.stop();
    this.farmer = new CardFarmer(this.user, this.simulator, config, callbacks);
  }

  /**
   * 添加游戏到挂卡队列
   */
  addToFarmQueue(games: FarmableGame | FarmableGame[]): void {
    this.farmer.addToQueue(games);
  }

  /**
   * 开始挂卡
   */
  async startFarming(): Promise<void> {
    await this.farmer.start();
  }

  /**
   * 暂停挂卡
   */
  pauseFarming(): void {
    this.farmer.pause();
  }

  /**
   * 恢复挂卡
   */
  resumeFarming(): void {
    this.farmer.resume();
  }

  /**
   * 停止挂卡
   */
  stopFarming(): void {
    this.farmer.stop();
  }

  /**
   * 取消挂卡
   */
  cancelFarming(): void {
    this.farmer.cancel();
  }

  /**
   * 获取挂卡状态
   */
  getFarmState() {
    return this.farmer.getState();
  }

  // ═══ PICS / Depot ═══

  /**
   * 获取 PICS 客户端
   */
  getPICSClient(): PICSClient {
    return this.pics;
  }

  // ═══ 事件系统 ═══

  /**
   * 订阅事件
   * 返回取消订阅函数
   */
  on<T extends keyof SteamClientEvents>(
    event: T,
    listener: SteamClientEventListener<T>
  ): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    const internalListener = listener as (...args: unknown[]) => void;
    this.eventListeners.get(event)!.add(internalListener);

    return () => {
      this.eventListeners.get(event)?.delete(internalListener);
    };
  }

  /**
   * 取消订阅事件
   */
  off<T extends keyof SteamClientEvents>(
    event: T,
    listener: SteamClientEventListener<T>
  ): void {
    this.eventListeners.get(event)?.delete(listener as (...args: unknown[]) => void);
  }

  /**
   * 订阅一次性事件
   */
  once<T extends keyof SteamClientEvents>(
    event: T,
    listener: SteamClientEventListener<T>
  ): void {
    const wrapped: SteamClientEventListener<T> = (payload) => {
      this.off(event, wrapped);
      listener(payload);
    };
    this.on(event, wrapped);
  }

  // ═══ 内部方法 ═══

  /**
   * 设置状态并触发事件
   */
  private setStatus(status: SteamConnectionStatus, error?: string): void {
    this.status = status;
    this.emit('statusChanged', { status, error });
  }

  /**
   * 触发事件
   */
  private emit<T extends keyof SteamClientEvents>(
    event: T,
    payload: SteamClientEvents[T]
  ): void {
    const listeners = this.eventListeners.get(event);
    if (!listeners) return;

    for (const listener of listeners) {
      try {
        (listener as SteamClientEventListener<T>)(payload);
      } catch (err) {
        console.error(`[SteamClient] 事件 ${event} 处理失败:`, err);
      }
    }
  }

  /**
   * 附加连接事件处理器
   */
  private attachConnectionHandlers(): void {
    this.user.on('loggedOn', () => {
      this.steamId = this.user.steamID?.getSteamID64() ?? null;
      this.accountName = this.user.accountInfo?.name ?? null;
      this.setStatus('loggedOn');
      this.emit('loggedOn', {
        steamId: this.steamId ?? '',
        accountName: this.accountName ?? undefined,
      });
    });

    this.user.on('loggedOff', () => {
      this.setStatus('disconnected');
      this.emit('loggedOff', undefined);
    });

    this.user.on('disconnected', (_eresult, msg) => {
      if (this.status !== 'disconnecting') {
        this.setStatus('disconnected', msg);
      }
    });

    this.user.on('error', (err) => {
      this.setStatus('error', err.message);
      this.emit('error', { error: err });
    });

    this.user.on('reconnect', () => {
      this.setStatus('connecting');
    });
  }
}
