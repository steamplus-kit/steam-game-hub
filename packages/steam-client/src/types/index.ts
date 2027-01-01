/**
 * Steam Client 公共类型定义
 */

/** Steam 登录凭据 */
export interface SteamCredentials {
  /** Steam 账号名 */
  accountName?: string;
  /** Steam 密码 */
  password?: string;
  /** Refresh Token（推荐，避免频繁输入密码和 2FA） */
  refreshToken?: string;
}

/** Steam 客户端连接状态 */
export type SteamConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'loggingOn'
  | 'loggedOn'
  | 'disconnecting'
  | 'error';

/** Steam 客户端配置选项 */
export interface SteamClientOptions {
  /** 数据目录，用于存储服务器列表、machine auth token 等 */
  dataDirectory?: string | null;
  /** 是否自动重新登录 */
  autoRelogin?: boolean;
  /** 连接协议 */
  protocol?: 'Tcp' | 'WebSocket' | 'Auto';
  /** 本地绑定地址 */
  localAddress?: string | null;
  /** 本地绑定端口 */
  localPort?: number | null;
  /** HTTP 代理 */
  httpProxy?: string;
  /** SOCKS 代理 */
  socksProxy?: string;
  /** Web 兼容模式（防火墙/代理环境） */
  webCompatibilityMode?: boolean;
  /** 语言 */
  language?: string;
}

/** 登录结果 */
export interface LoginResult {
  success: boolean;
  steamId?: string;
  accountName?: string;
  error?: string;
}

/** 游戏模拟状态 */
export interface GameSimulationState {
  appid: number;
  name?: string;
  startedAt: number;
}

/** 卡牌掉落状态 */
export interface CardDropStatus {
  appid: number;
  cardsDropped: number;
  cardsRemaining: number;
  totalCards: number;
}

/** 可挂卡游戏 */
export interface FarmableGame {
  appid: number;
  name: string;
  cardsRemaining: number;
  cardsTotal: number;
  /** 预计剩余挂卡时间（分钟） */
  estimatedTimeRemaining: number;
}

/** 挂卡农场状态 */
export interface CardFarmState {
  currentGame: FarmableGame | null;
  queue: FarmableGame[];
  activeAppIds: number[];
  isRunning: boolean;
  isPaused: boolean;
  completedGames: number[];
  droppedCards: number;
}

/** 挂卡配置 */
export interface CardFarmConfig {
  /** 最大同时挂卡游戏数（默认 1） */
  maxConcurrent?: number;
  /** 单个游戏挂卡时长上限（分钟，默认 180） */
  maxTimePerGame?: number;
  /** 自动轮换间隔（秒，默认 3600） */
  switchInterval?: number;
  /** 是否启用自动轮换 */
  autoRotate?: boolean;
  /** 卡牌掉落检测间隔（毫秒，默认 60000） */
  checkInterval?: number;
}

/** 产品信息（PICS 返回） */
export interface ProductInfo {
  appid: number;
  changeNumber: number;
  missingToken: boolean;
  appinfo: Record<string, unknown>;
}

/** 包信息（PICS 返回） */
export interface PackageInfo {
  packageid: number;
  changeNumber: number;
  missingToken: boolean;
  packageinfo: Record<string, unknown>;
}

/** PICS 查询结果 */
export interface PICSProductInfo {
  apps: Record<number, ProductInfo>;
  packages: Record<number, PackageInfo>;
  unknownApps: number[];
  unknownPackages: number[];
}

/** SteamClient 事件 */
export interface SteamClientEvents {
  statusChanged: { status: SteamConnectionStatus; error?: string };
  loggedOn: { steamId: string; accountName?: string };
  loggedOff: void;
  gameStarted: { appid: number };
  gameStopped: { appid: number };
  cardDropped: { appid: number; cardsDropped: number; cardsRemaining: number };
  error: { error: Error };
}

/** 事件监听器类型 */
export type SteamClientEventListener<T extends keyof SteamClientEvents> = (
  payload: SteamClientEvents[T]
) => void;
