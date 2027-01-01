/**
 * Nintendo 状态契约类型
 *
 * 职责：描述主应用消费 nintendo-kit sidecar 时用到的只读数据契约，
 * 以及 sidecar 连接参数（地址、轮询间隔）。
 *
 * 关键约束：
 * - 主应用**永不接触任天堂凭据**。凭据（NA session_token 等）全部保存在
 *   sidecar 的本机目录里，主应用只是一个 HTTP 消费者。
 * - 本文件只描述「读到的数据长什么样」，不包含任何鉴权/取号逻辑。
 */

/** 任天堂主机平台 */
export type NintendoPlatform = 'switch' | 'switch2';

/**
 * NSO presence 状态
 * - OFFLINE  离线
 * - INACTIVE 主机已开机，但用户未选中任何游戏（待机）
 * - ONLINE   在线
 * - PLAYING  在线且处于游戏内状态
 */
export type NintendoPresenceState = 'OFFLINE' | 'INACTIVE' | 'ONLINE' | 'PLAYING';

/** 一次 presence 采样结果 */
export interface NintendoPresence {
  online: boolean;
  playing: boolean;
  state: NintendoPresenceState;
  /** 原始游戏名（任天堂按账号区服返回，可能是繁体或英文） */
  title: string;
  /** 展示名：命中译名词表后的结果；未命中时等于 title */
  displayTitle: string;
  /** titleId：eShop shopUri 中的 16 位十六进制，无则为 '' */
  titleId: string;
  platform: NintendoPlatform;
  /** 任天堂返回的累计总游玩时长（分钟） */
  totalPlayMinutes: number;
  /** 本次开始游玩的 Unix 秒；接口无该字段时为 0 */
  firstPlayedAt: number;
  /** 命中的好友名（小号视角下的主号昵称） */
  friendName: string;
  /** 最近一次成功取数的时间（epoch ms） */
  lastSeenAt: number;
}

/** sidecar 健康状态 */
export interface NintendoKitHealth {
  ok: boolean;
  loggedIn: boolean;
  lastPollAt: number;
  lastError: string | null;
  pollIntervalSeconds: number;
  version: string;
  /** 当前使用的 f 生成 / 加密服务，如 nxapi / imink / flapg */
  keyBroker: string;
  /** 实际生效的 NSO 客户端版本；auto 探测完成前不存在 */
  zncaVersion?: string;
}

/** sidecar 默认地址（本地回环，仅监听本机） */
export const NINTENDO_KIT_BASE_URL = 'http://127.0.0.1:4871';

/** 主应用轮询 sidecar 的间隔（毫秒） */
export const NINTENDO_KIT_POLL_INTERVAL_MS = 30_000;

/**
 * 解析实际使用的 sidecar 地址
 *
 * 优先读取构建期环境变量 VITE_NINTENDO_KIT_URL（便于换端口/换主机调试），
 * 读不到或为空时回退到默认常量 NINTENDO_KIT_BASE_URL。
 */
export function resolveNintendoKitBaseUrl(): string {
  const raw: unknown = import.meta.env.VITE_NINTENDO_KIT_URL;
  if (typeof raw === 'string' && raw.trim().length > 0) {
    // 去掉尾部多余的斜杠，避免拼出 `//presence`
    return raw.trim().replace(/\/+$/, '');
  }
  return NINTENDO_KIT_BASE_URL;
}
