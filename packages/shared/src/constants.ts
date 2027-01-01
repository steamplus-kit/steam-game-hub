/**
 * 共享常量
 */

/** 应用名称 */
export const APP_NAME = 'Steam Game Hub';

/** 应用版本 */
export const APP_VERSION = '2.0.0';

/** localStorage key 前缀 */
export const STORAGE_PREFIX = 'steam-hub-2.0';

/** Dexie 数据库名称 */
export const DB_NAME = 'SteamGameHubDB';

/** 当前 Dexie schema 版本 */
export const DB_VERSION = 1;

/** 汇率缓存 TTL（1 小时，单位毫秒） */
export const EXCHANGE_RATE_TTL = 60 * 60 * 1000;

/** 汇率检查间隔（5 分钟，单位毫秒） */
export const EXCHANGE_RATE_CHECK_INTERVAL = 5 * 60 * 1000;

/** Steam API 超时（30 秒，单位毫秒） */
export const STEAM_API_TIMEOUT = 30_000;

/** Steam API 重试次数 */
export const STEAM_API_MAX_RETRIES = 3;

/** Steam API 限流延迟（800 毫秒） */
export const STEAM_API_RATE_LIMIT_DELAY = 800;

/** 默认基础货币 */
export const DEFAULT_BASE_CURRENCY = 'CNY';

/** 迁移数据 schema 版本号 */
export const MIGRATION_SCHEMA_VERSION = 1;

/** 虚拟滚动每屏渲染数量 */
export const VIRTUAL_SCROLL_OVERSCAN = 5;

/** 默认分页大小 */
export const DEFAULT_PAGE_SIZE = 50;
