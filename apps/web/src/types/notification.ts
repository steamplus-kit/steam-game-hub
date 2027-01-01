/**
 * 通知服务类型定义
 *
 * 设计参考 nice-today-web-2.0 的通知类型模型，针对 Steam 场景做以下调整：
 * - 通知类型枚举覆盖四个 Steam 场景（价格变动/游戏打折/卡牌挂卡/好友游玩）+ system
 * - 通知项增加 scopeKey（去重维度，如 appId / steamId）与丰富的 metadata
 * - 触发器拆为轮询型（PollTrigger）与事件型（EventTrigger）两类
 *   轮询型由调度器按 intervalMs 周期调用 evaluate
 *   事件型自驱动订阅，命中时直接通过 emit 回调产出通知
 */

// ============================================================
// 通知类型与优先级
// ============================================================

/** 通知类型 */
export type NotificationType =
  | 'price-drop' // 价格变动（史低/降到阈值）
  | 'game-discount' // 游戏打折（折扣开始）
  | 'card-drop' // 卡牌挂卡（掉卡/挂卡完成）
  | 'friend-playing' // 好友游玩（好友开始游戏）
  | 'friend-game-end' // 好友结束游戏（含切换游戏）
  | 'friend-status' // 好友上线/下线
  | 'friend-achievement' // 好友成就解锁
  | 'system'; // 系统通知

/** 通知优先级：low/normal 在静默时段被跳过，high/urgent 始终发送 */
export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

/** 通知重复模式（预留，当前仅 none） */
export type NotificationRepeat = 'none' | 'daily' | 'weekly';

/** 通知权限状态 */
export type NotificationPermission = 'default' | 'granted' | 'denied';

// ============================================================
// 通知项
// ============================================================

/** 通知元数据：承载各场景的附加信息，供通知中心渲染图标与跳转 */
export interface NotificationMetadata {
  appId?: number;
  appName?: string;
  steamId?: string;
  personaName?: string;
  oldPrice?: number;
  newPrice?: number;
  discountPercent?: number;
  currency?: string;
  cardName?: string;
  cardCount?: number;
  [k: string]: unknown;
}

/** 通知项：调度器发送与历史记录的统一数据结构 */
export interface NotificationItem {
  /** 唯一 ID（uuid） */
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  /** 图标 URL（游戏封面等） */
  icon?: string;
  /** 点击跳转地址（steam://run/appid 等） */
  actionUrl?: string;
  actionLabel?: string;
  priority: NotificationPriority;
  /** 去重维度，如 `appId:730`、`steamId:xxx` */
  scopeKey?: string;
  /** 创建时间 ISO 字符串 */
  createdAt: string;
  read: boolean;
  metadata?: NotificationMetadata;
}

// ============================================================
// 适配器接口（策略模式）
// ============================================================

/** 适配器运行平台 */
export type NotificationPlatform = 'web' | 'tauri';

/** 通知适配器：抽象跨平台通知通道，只负责「把通知弹到 OS」 */
export interface NotificationAdapter {
  readonly name: string;
  readonly platform: NotificationPlatform;
  /** 当前环境是否支持该适配器 */
  isSupported(): boolean;
  /** 请求通知权限 */
  requestPermission(): Promise<NotificationPermission>;
  /** 获取当前权限状态 */
  getPermission(): NotificationPermission;
  /** 发送一条通知（权限未授予时静默返回） */
  send(item: NotificationItem): Promise<void>;
}

// ============================================================
// 触发器接口（轮询型 + 事件型混合模型）
// ============================================================

/** 触发器评估上下文（依赖注入） */
export interface TriggerContext {
  now: Date;
  activeUserId?: string;
}

/** 触发器产出的通知载荷（不含 id/createdAt/read，由调度器补充） */
export interface TriggerPayload {
  type: NotificationType;
  title: string;
  body: string;
  priority: NotificationPriority;
  scopeKey?: string;
  actionUrl?: string;
  actionLabel?: string;
  icon?: string;
  metadata?: NotificationMetadata;
}

/** 触发器评估结果：fire=false 附带原因，fire=true 返回 0..N 条载荷 */
export type TriggerResult =
  | { fire: false; reason?: string }
  | { fire: true; items: TriggerPayload[] };

/** 触发器基础字段 */
export interface TriggerBase {
  id: string;
  type: NotificationType;
  name: string;
  description: string;
  /** 用户可关闭的单个触发器开关（与配置中的 typeEnabled 共同作用） */
  enabled: boolean;
}

/**
 * 轮询型触发器
 *
 * 调度器按 intervalMs 周期调用 evaluate，适合需要主动拉取并对比历史的场景
 * （价格变动、游戏打折）。
 */
export interface PollTrigger extends TriggerBase {
  kind: 'poll';
  intervalMs: number;
  evaluate(ctx: TriggerContext): Promise<TriggerResult>;
}

/**
 * 事件型触发器
 *
 * 调度器调用 subscribe 注册回调，触发器自行订阅事件源；
 * 命中时通过 emit 产出通知载荷。subscribe 返回取消订阅函数。
 * 适合被动接收的事件场景（卡牌挂卡、好友游玩）。
 */
export interface EventTrigger extends TriggerBase {
  kind: 'event';
  subscribe(emit: (payload: TriggerPayload) => void): () => void;
}

export type NotificationTrigger = PollTrigger | EventTrigger;

// ============================================================
// 配置
// ============================================================

/** 价格变动场景的细化配置 */
export interface PriceDropConfig {
  /** 触发通知的最小降价百分比，默认 20 */
  minDiscountPercent: number;
  /** 仅通知愿望单中的游戏，默认 true */
  onlyWishlist: boolean;
}

/** 游戏打折场景的细化配置 */
export interface GameDiscountConfig {
  /** 仅通知愿望单，默认 true */
  onlyWishlist: boolean;
}

/** 好友游玩场景的细化配置 */
export interface FriendPlayingConfig {
  /** 仅通知收藏好友，默认 true */
  onlyFavorites: boolean;
}

/** 卡牌挂卡场景的细化配置 */
export interface CardDropConfig {
  /** 每掉一张卡都通知（易打扰，默认 false=仅挂卡完成时通知） */
  notifyPerCard: boolean;
}

/** 通知总配置 */
export interface NotificationConfig {
  /** 总开关 */
  enabled: boolean;
  /** 每类通知独立开关 */
  typeEnabled: Record<NotificationType, boolean>;
  /** 静默时段（支持跨午夜，如 23:00-08:00） */
  quietHours: { start: string; end: string };
  /** 权限状态 */
  permission: NotificationPermission;
  /** 场景级细化配置 */
  priceDrop: PriceDropConfig;
  gameDiscount: GameDiscountConfig;
  friendPlaying: FriendPlayingConfig;
  cardDrop: CardDropConfig;
}

/** 默认配置：总开关关闭，friend-playing 默认关闭且仅收藏好友 */
export const DEFAULT_NOTIFICATION_CONFIG: NotificationConfig = {
  enabled: false,
  typeEnabled: {
    'price-drop': true,
    'game-discount': true,
    'card-drop': true,
    'friend-playing': false,
    'friend-game-end': false,
    'friend-status': false,
    'friend-achievement': false,
    system: true,
  },
  quietHours: { start: '23:00', end: '08:00' },
  permission: 'default',
  priceDrop: { minDiscountPercent: 20, onlyWishlist: true },
  gameDiscount: { onlyWishlist: true },
  friendPlaying: { onlyFavorites: true },
  cardDrop: { notifyPerCard: false },
};

/** 历史记录上限 */
export const NOTIFICATION_HISTORY_LIMIT = 200;

/** 存储相关常量 */
export const NOTIFICATION_STORAGE_KEYS = {
  /** 配置在 settings 表中的 key 前缀（实际 key 带 platform:userId 后缀） */
  configBase: 'notification:config',
  /** 迁移标记：旧 ui.lowPriceAlert 已迁移到通知配置 */
  migratedFlag: 'notification:migrated-lowPriceAlert',
} as const;
