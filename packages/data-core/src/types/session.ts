/**
 * 统一游戏会话类型定义（本地监控产生的游戏启停记录）
 */

/** 统一游戏会话记录 */
export interface UnifiedPlaytimeSession {
  /** Steam App ID */
  appId: number;
  /** 游戏名称 */
  appName: string;
  /** 用户 SteamID64 */
  steamId: string;
  /** 会话开始时间（Unix 毫秒） */
  startTime: number;
  /** 会话结束时间（Unix 毫秒），进行中为 null */
  endTime: number | null;
  /** 会话时长（秒） */
  duration: number;
  /** 数据来源 */
  source: 'local-monitor' | 'steam-api';
}
