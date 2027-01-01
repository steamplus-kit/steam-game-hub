/**
 * 工具函数模块统一导出
 */

// CDN URL 工具
export {
  getAvatarURL,
  getDefaultAvatarURL,
  getAppIconURL,
  getAppHeaderURL,
  getLegacyHeaderURL,
  getCapsuleURL,
  getScreenshotURL,
  getMovieURL,
  getGameIconURL,
  getStoreURL,
  getCommunityURL,
  getAppCommunityURL,
} from './cdn.js';

// 格式化工具
export {
  formatPlaytime,
  steamTimeToDate,
  dateToSteamTime,
  formatSteamTime,
  formatTimestamp,
  formatFileSize,
  getPersonaStateText,
} from './format.js';

// 验证工具
export {
  isValidApiKey,
  isValidSteamId64,
  isValidAppId,
  extractSteamIdFromURL,
  extractCustomUrlFromURL,
  extractAppIdFromStoreURL,
} from './validate.js';

// 通用工具
export {
  decodeHexString,
  encodeHexString,
  bytesToBase64,
  base64ToBytes,
  generateRandomBytes,
  crc32,
  adler32,
  debounce,
  throttle,
  deepClone,
  safeJSONParse,
  getSteamPath,
} from './common.js';

// 卡牌挂卡推断
export {
  // 常量
  APP_CATEGORY_CARDS,
  CARD_DROP_INTERVAL_MINUTES,
  FAST_DROP_PLAYTIME_THRESHOLD,
  MAX_BADGE_LEVEL,
  DEFAULT_TOTAL_CARDS,
  CARDS_PER_BADGE_LEVEL,
  STALL_DETECTION_POLLS,
  // 纯函数
  isGameBadge,
  isBadgeFarmable,
  estimateTotalCards,
  estimateCardsDropped,
  calculateEstimatedTime,
  inferCardDropProgress,
  detectStall,
  buildFarmableGame,
  buildBadgeMap,
  type ExactCardDropStatus,
} from './card-drop.js';

// 徽章解析与分类
export {
  STEAM_COMMUNITY_BADGE_NAMES,
  STEAM_EVENT_APPID_MAP,
  STEAM_ACTIVITY_BADGES,
  ACTIVITY_TYPE_LABELS,
  isSteamGameBadge,
  findSteamActivityBadge,
  isSteamCommunityBadge,
  getSteamCommunityBadgeName,
  classifySteamBadge,
  resolveSteamBadgeName,
  getSteamBadgeIconUrl,
  getSteamActivityIconUrl,
  getSteamBadgeMaxLevel,
  isSteamBadgeCompleted,
  type SteamBadgeType,
  type SteamActivityBadgeDef,
  type ActivityBadgeType,
} from './badges.js';
