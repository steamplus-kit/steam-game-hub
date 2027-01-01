/**
 * 统一游玩时长类型定义
 */

/** 统一游玩时长记录 */
export interface UnifiedPlaytime {
  /** App ID */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 总游玩时长（分钟） */
  foreverMinutes: number;
  /** 总游玩时长（小时） */
  foreverHours: number;
  /** 最近两周游玩时长（分钟） */
  twoWeeksMinutes: number;
  /** 最近两周游玩时长（小时） */
  twoWeeksHours: number;
  /** 最后游玩时间戳（秒） */
  lastPlayedTimestamp: number | null;
  /** 最后游玩日期（ISO 格式） */
  lastPlayedDate: string | null;
  /** 记录日期 */
  recordDate: string;
  /** 平台细分时长 */
  platforms?: {
    windows?: number;
    mac?: number;
    linux?: number;
    deck?: number;
  };
}

/** 游玩时长 JSON 原始格式 */
export interface PlaytimeJSONRaw {
  appid: number;
  name: string;
  playtime_forever_minutes: number;
  playtime_forever_hours?: number | null;
  playtime_2weeks_minutes?: number;
  playtime_2weeks_hours?: number;
  last_played_timestamp?: number;
  store_url?: string;
  header_image_url?: string;
}

/** 游玩时长 CSV 原始格式 */
export interface PlaytimeCSVRow {
  AppID: string;
  名称: string;
  '总游玩时长(分钟)': string;
  '总游玩时长(小时)': string;
  '最近两周(分钟)': string;
  '最近两周(小时)': string;
  '最后游玩': string;
  成就总数?: string;
  已解锁成就?: string;
  '成就完成率(%)'?: string;
  有DLC?: string;
  有工坊?: string;
  有市场?: string;
  有排行榜?: string;
  [key: string]: string | undefined;
}
