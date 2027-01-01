/**
 * 挂卡（Card Farming）IPC 类型定义
 *
 * 与 Tauri Rust 后端的命令响应和事件 payload 保持契约一致。
 * Rust 端事件结构体需使用 `#[serde(rename_all = "camelCase")]`
 * 以保证字段名与 TypeScript 约定对齐。
 */

/** 单个挂卡操作响应 */
export interface IdleResponse {
  success: boolean;
  message: string;
}

/** 批量挂卡启动响应 */
export interface BatchIdleResponse {
  queue: number[];
  started: boolean;
}

/** 调度引擎状态 */
export type IdleState =
  | 'Idle'
  | 'Running'
  | 'Polling'
  | 'Switching'
  | 'Paused'
  | 'Completed'
  | 'Error';

/** 调度引擎当前状态快照 */
export interface IdleStatus {
  state: IdleState;
  currentAppId: number | null;
  queueLength: number;
}

/** 进度事件 payload（每 30 秒轮询推送） */
export interface IdleProgressPayload {
  /** 当前挂卡游戏 AppID */
  appid: number;
  /** 游戏名称（可选） */
  name?: string;
  /** 当前徽章等级 */
  badgeLevel: number;
  /** 已掉落卡牌数（估算） */
  cardsDropped: number;
  /** 剩余卡牌数（估算） */
  cardsRemaining: number;
  /** 单套卡牌总数（估算） */
  totalCards: number;
  /** 预计剩余时长（分钟） */
  estimatedTimeRemaining: number;
  /** 是否已完成 */
  isCompleted: boolean;
  /** 是否已停滞（连续轮询无变化） */
  isStalled: boolean;
  /** 进度百分比 0-100 */
  progress: number;
  /** 队列中的位置（Rust 端必填，等于当前游戏之前已完成的游戏数） */
  queueIndex: number;
  /** 队列总长度（Rust 端必填） */
  queueLength: number;
  /** 事件时间戳（毫秒，Rust 端必填） */
  timestamp: number;
}

/** 单个游戏挂卡完成事件 payload */
export interface IdleCompletedPayload {
  /** 完成的游戏 AppID */
  appid: number;
  /** 游戏名称（可选） */
  name?: string;
  /** 已掉落卡牌数 */
  cardsDropped: number;
  /** 卡牌总数 */
  totalCards: number;
  /** 队列中的位置（Rust 端必填） */
  queueIndex: number;
  /** 队列总长度（Rust 端必填） */
  queueLength: number;
  /** 是否所有游戏均已完成（Rust 端必填） */
  allCompleted: boolean;
  /** 已完成游戏数量（Rust 端必填） */
  totalCompleted: number;
  /** 批量队列总数量（Rust 端必填） */
  totalCount: number;
  /** 事件时间戳（毫秒，Rust 端必填） */
  timestamp: number;
}

/** 挂卡错误事件 payload */
export interface IdleErrorPayload {
  /** 发生错误的游戏 AppID（可选） */
  appid?: number;
  /** 错误码（可选） */
  code?: string;
  /** 错误描述 */
  message: string;
  /** 是否可恢复（Rust 端必填 bool：true 可恢复继续轮询，false 不可恢复进入 Error 态） */
  recoverable: boolean;
  /** 事件时间戳（毫秒，Rust 端必填） */
  timestamp: number;
}

/** 事件解注册函数 */
export type UnlistenFn = () => void;
