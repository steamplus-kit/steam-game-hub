/**
 * 可挂卡游戏数据库类型定义
 * 字段名使用 snake_case 以匹配 Rust 端 serde 序列化/反序列化
 */

/** 可挂卡游戏缓存记录 */
export interface FarmableGameRecord {
  /** 数据库主键 ID */
  id: number;
  /** Steam App ID */
  app_id: number;
  /** 游戏名称 */
  name: string;
  /** 总游玩时长（分钟） */
  playtime_forever: number;
  /** 剩余掉落卡牌数 */
  card_drop_remaining: number;
  /** 总掉落卡牌数 */
  card_drop_total: number;
  /** 徽章等级 */
  badge_level: number;
  /** 徽章进度（0.0-1.0） */
  badge_progress: number;
  /** 是否可挂卡 */
  is_farmable: boolean;
  /** 最后游玩时间（Unix 时间戳） */
  last_played?: number;
  /** 数据更新时间（Unix 时间戳） */
  last_updated: number;
  /** 用户 Steam ID */
  steam_id: string;
}