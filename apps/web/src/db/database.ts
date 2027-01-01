/**
 * Dexie 数据库定义
 *
 * 表结构（v1）：
 * - games: 游戏库（主键 appId，索引 name.cn / name.en / isFavorite）
 * - transactions: 消费记录（自增 id，索引 uid / date / category / relatedAppId）
 * - playtime: 游玩时长（主键 appId）
 * - wishlist: 愿望单（主键 appId，索引 priority / isInLibrary）
 * - prices: 价格追踪（主键 appId）
 * - settings: 设置项（主键 key）
 * - licenses: 许可证（自增 id，索引 uid / date / category）
 * - collections: 收藏分组（主键 id）
 *
 * 版本迁移路径：
 * - v1: 初始 schema（当前版本）
 * - 未来 v2+: 通过 db.version(N).upgrade() 增量迁移
 */

import Dexie, { type Table, type Transaction } from 'dexie';
import { DB_NAME, DB_VERSION } from '@steam/shared';
import type {
  GameRecord,
  TransactionRecord,
  PlaytimeRecord,
  WishlistRecord,
  PriceRecord,
  SettingRecord,
  LicenseRecord,
  CollectionRecord,
  BadgeRecord,
  FriendRecord,
  AchievementRecord,
  LocalGameRecord,
  PlaytimeSessionRecord,
  ReviewRecord,
  DLCRecord,
  FamilyRecord,
  CareerCacheRecord,
  PlatformUserRecord,
  PlatformAccountRecord,
  PlayerRecord,
  CardPriceRecord,
  DelistedGameRecord,
  UserSettingsRecord,
  EncryptedField,
} from './types';


export class SteamGameHubDB extends Dexie {
  games!: Table<GameRecord, number>;
  transactions!: Table<TransactionRecord, number>;
  playtime!: Table<PlaytimeRecord, number>;
  wishlist!: Table<WishlistRecord, number>;
  prices!: Table<PriceRecord, number>;
  settings!: Table<SettingRecord, string>;
  licenses!: Table<LicenseRecord, number>;
  collections!: Table<CollectionRecord, string>;
  badges!: Table<BadgeRecord, number>;
  friends!: Table<FriendRecord, string>;
  achievements!: Table<AchievementRecord, number>;
  local_games!: Table<LocalGameRecord, number>;
  playtime_sessions!: Table<PlaytimeSessionRecord, number>;
  reviews!: Table<ReviewRecord, number>;
  dlcs!: Table<DLCRecord, number>;
  family!: Table<FamilyRecord, string>;
  career_cache!: Table<CareerCacheRecord, string>;
  platform_users!: Table<PlatformUserRecord, string>;
  platform_accounts!: Table<PlatformAccountRecord, string>;
  // ═══ v12 新增表 ═══
  game_aliases!: Table<import('./types').GameAliasRecord, number>;
  review_filters!: Table<import('./types').ReviewFilterRecord, number>;
  ai_translation_cache!: Table<import('./types').AITranslationCacheRecord, string>;
  price_alerts!: Table<import('./types').PriceAlertRecord, number>;
  // ═══ v13 新增表：卡牌市场价格 ═══
  card_prices!: Table<CardPriceRecord, number>;
  // ═══ v14 新增表：绝版游戏数据（后台异步同步） ═══
  delisted_games!: Table<DelistedGameRecord, number>;
  // ═══ v15 新增表：按用户的加密配置（user_settings） ═══
  user_settings!: Table<UserSettingsRecord, string>;
  // ═══ v16 新增表：Epic 免费赠送游戏 ═══
  epic_free_games!: Table<import('../services/epic-free-service').EpicFreeRecord, number>;
  // ═══ v16 新增表：年度大作游戏 ═══
  goty_games!: Table<import('../services/goty-service').GotyRecord, number>;
  // ═══ v16 新增表：锁区游戏 ═══
  blocked_games!: Table<import('../services/blocked-games-service').BlockedGameRecord, number>;


  constructor() {
    super(DB_NAME);

    // ═══ v2: 添加 friends 表 ═══
    this.version(DB_VERSION + 1).stores({
      // 主键 appId，索引中文名/英文名/收藏/更新时间
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      // 自增 id，索引 uid/日期/分类/关联AppId
      transactions: '++id, uid, date, category, relatedAppId, source',
      // 主键 appId
      playtime: 'appId, updatedAt',
      // 主键 appId，索引优先级/是否已拥有
      wishlist: 'appId, priority, isInLibrary',
      // 主键 appId
      prices: 'appId, updatedAt',
      // 主键 key（key-value 结构）
      settings: 'key, updatedAt',
      // 自增 id，索引 uid/日期/分类
      licenses: '++id, uid, date, category, source',
      // 主键 id
      collections: 'id, name',
      // 自增 id，索引 uid/游戏名/是否完成/AppId
      badges: '++id, uid, gameName, isCompleted, appId, source',
      // 主键 steamid，索引在线状态/更新时间
      friends: 'steamid, personaState, updatedAt',
    });

    // ═══ v3: 添加 achievements 表 ═══
    this.version(DB_VERSION + 2).stores({
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, uid, date, category, relatedAppId, source',
      playtime: 'appId, updatedAt',
      wishlist: 'appId, priority, isInLibrary',
      prices: 'appId, updatedAt',
      settings: 'key, updatedAt',
      licenses: '++id, uid, date, category, source',
      collections: 'id, name',
      badges: '++id, uid, gameName, isCompleted, appId, source',
      friends: 'steamid, personaState, updatedAt',
      // 主键 appId，索引游戏名/来源/更新时间
      achievements: 'appId, gameName, source, updatedAt',
    });

    // ═══ v4: 添加 local_games 和 playtime_sessions 表 ═══
    this.version(DB_VERSION + 3).stores({
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, uid, date, category, relatedAppId, source',
      playtime: 'appId, updatedAt',
      wishlist: 'appId, priority, isInLibrary',
      prices: 'appId, updatedAt',
      settings: 'key, updatedAt',
      licenses: '++id, uid, date, category, source',
      collections: 'id, name',
      badges: '++id, uid, gameName, isCompleted, appId, source',
      friends: 'steamid, personaState, updatedAt',
      achievements: 'appId, gameName, source, updatedAt',
      // 新增表
      local_games: 'appId, name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, appId, steamId, startTime, endTime, duration',
    });

    // ═══ v5: 添加 reviews 表 ═══
    this.version(DB_VERSION + 4).stores({
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, uid, date, category, relatedAppId, source',
      playtime: 'appId, updatedAt',
      wishlist: 'appId, priority, isInLibrary',
      prices: 'appId, updatedAt',
      settings: 'key, updatedAt',
      licenses: '++id, uid, date, category, source',
      collections: 'id, name',
      badges: '++id, uid, gameName, isCompleted, appId, source',
      friends: 'steamid, personaState, updatedAt',
      achievements: 'appId, gameName, source, updatedAt',
      local_games: 'appId, name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, appId, steamId, startTime, endTime, duration',
      // 新增表
      reviews: 'appId, updatedAt',
    });

    // ═══ v6: 添加 dlcs 表 ═══
    this.version(DB_VERSION + 5).stores({
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, uid, date, category, relatedAppId, source',
      playtime: 'appId, updatedAt',
      wishlist: 'appId, priority, isInLibrary',
      prices: 'appId, updatedAt',
      settings: 'key, updatedAt',
      licenses: '++id, uid, date, category, source',
      collections: 'id, name',
      badges: '++id, uid, gameName, isCompleted, appId, source',
      friends: 'steamid, personaState, updatedAt',
      achievements: 'appId, gameName, source, updatedAt',
      local_games: 'appId, name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, appId, steamId, startTime, endTime, duration',
      reviews: 'appId, updatedAt',
      // 新增表
      dlcs: 'appId, baseGameAppId, type, updatedAt',
    });

    // ═══ v7: 添加 family 表 ═══
    this.version(DB_VERSION + 6).stores({
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, uid, date, category, relatedAppId, source',
      playtime: 'appId, updatedAt',
      wishlist: 'appId, priority, isInLibrary',
      prices: 'appId, updatedAt',
      settings: 'key, updatedAt',
      licenses: '++id, uid, date, category, source',
      collections: 'id, name',
      badges: '++id, uid, gameName, isCompleted, appId, source',
      friends: 'steamid, personaState, updatedAt',
      achievements: 'appId, gameName, source, updatedAt',
      local_games: 'appId, name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, appId, steamId, startTime, endTime, duration',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      // 新增表
      family: 'familyGroupId, updatedAt',
      // 新增表：报表计算结果缓存
      // 主键 = `${reportId}:${version}`
      reportCache: 'key, reportId, version, expiresAt',
    });

    // v8: 中间版本（空升级，补齐版本号连续性）
    this.version(DB_VERSION + 7).stores({
      transactions: 'uid, date, source',
      licenses: 'uid, date, source',
      localGames: 'appid',
      cache_meta: 'key',
      career_cache: '++id, eventType, eventDate, yearMonth, appId, eventTimestamp',
    });

    // ═══ v9: 添加 career_cache 表 ═══
    this.version(DB_VERSION + 8).stores({
      games: 'appId, name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, uid, date, category, relatedAppId, source',
      playtime: 'appId, updatedAt',
      wishlist: 'appId, priority, isInLibrary',
      prices: 'appId, updatedAt',
      settings: 'key, updatedAt',
      licenses: '++id, uid, date, category, source',
      collections: 'id, name',
      badges: '++id, uid, gameName, isCompleted, appId, source',
      friends: 'steamid, personaState, updatedAt',
      achievements: 'appId, gameName, source, updatedAt',
      local_games: 'appId, name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, appId, steamId, startTime, endTime, duration',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      family: 'familyGroupId, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
      career_cache: 'uid, eventType, yearMonth, eventDate, computedAt',
    });

    // ═══ v10: 多平台多用户架构 ═══
    this.version(DB_VERSION + 9).stores({
      // 新表
      platform_users: 'id, platform, platformUserId, [platform+platformUserId], status, lastActiveAt',
      platform_accounts: 'id, platform, platformUserId, [platform+platformUserId], userId, isDefault',

      // 业务表添加复合索引（主键必须放在最前面；autoIncrement 只能用于主键）
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, updatedAt',
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',

      // 保持不变的表
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
    }).upgrade(async (tx) => {
      await migrateV9toV10(tx);
    });

    // ═══ v11: 添加绝版游戏索引 ═══
    this.version(DB_VERSION + 10).stores({
      // games 表新增 isDelisted 索引，用于快速筛选绝版游戏
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, isDelisted, delistType, updatedAt',
      // 其余表保持不变
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
    });

    // ═══ v12: 添加中文搜索、评论过滤、AI翻译缓存、价格提醒 ═══
    this.version(DB_VERSION + 11).stores({
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, isDelisted, delistType, updatedAt',
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
      // 新增表：中文搜索别名
      game_aliases: 'appId, pinyin, pinyinInitials, updatedAt',
      // 新增表：评论过滤配置
      review_filters: '++id, name, enabled, updatedAt',
      // 新增表：AI 翻译缓存
      ai_translation_cache: 'id, targetLang, expiresAt',
      // 新增表：价格提醒
      price_alerts: '++id, appId, enabled, triggered, updatedAt',
    });

    // ═══ v13: 添加卡牌市场价格表 ═══
    this.version(DB_VERSION + 12).stores({
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, isDelisted, delistType, updatedAt',
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
      game_aliases: 'appId, pinyin, pinyinInitials, updatedAt',
      review_filters: '++id, name, enabled, updatedAt',
      ai_translation_cache: 'id, targetLang, expiresAt',
      price_alerts: '++id, appId, enabled, triggered, updatedAt',
      // 新增表：卡牌市场价格（按 appId + 平台+用户 索引）
      card_prices: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
    });

    // ═══ v14: 添加绝版游戏数据表（后台异步同步，避免前端每次网络获取） ═══
    this.version(DB_VERSION + 13).stores({
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, isDelisted, delistType, updatedAt',
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
      game_aliases: 'appId, pinyin, pinyinInitials, updatedAt',
      review_filters: '++id, name, enabled, updatedAt',
      ai_translation_cache: 'id, targetLang, expiresAt',
      price_alerts: '++id, appId, enabled, triggered, updatedAt',
      card_prices: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      // 新增表：绝版游戏数据（主键 appId，索引 delistType/ownerPercentage/delistedAt 用于筛选排序）
      delisted_games: 'appId, delistType, ownerPercentage, delistedAt, updatedAt',
    });

    // ═══ v15: 按用户的加密配置（user_settings） ═══
    // 主键 = `${platform}:${platformUserId}`，与 platform_users.id 对齐
    // 切换用户时按主键精准加载，避免跨用户配置污染；敏感字段独立加密
    this.version(DB_VERSION + 14).stores({
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, isDelisted, delistType, updatedAt',
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
      game_aliases: 'appId, pinyin, pinyinInitials, updatedAt',
      review_filters: '++id, name, enabled, updatedAt',
      ai_translation_cache: 'id, targetLang, expiresAt',
      price_alerts: '++id, appId, enabled, triggered, updatedAt',
      card_prices: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      delisted_games: 'appId, delistType, ownerPercentage, delistedAt, updatedAt',
      // 新增表：用户配置（主键 = `${platform}:${platformUserId}`）
      user_settings: 'id, platform, userId, [platform+userId], lastActiveAt, updatedAt',
    }).upgrade(async (tx) => {
      await migrateV14toV15(tx);
    });

    // ═══ v16: Epic 免费赠送 + 年度大作 + 锁区游戏 ═══
    this.version(DB_VERSION + 15).stores({
      games: 'appId, [platform+userId], [platform+userId+appId], name.cn, name.en, isFavorite, isDelisted, delistType, updatedAt',
      transactions: '++id, [platform+userId], uid, date, category, relatedAppId, source',
      playtime: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      wishlist: 'appId, [platform+userId], [platform+userId+appId], priority, isInLibrary',
      licenses: '++id, [platform+userId], uid, date, category, source',
      collections: 'id, [platform+userId], name',
      badges: '++id, [platform+userId], uid, gameName, isCompleted, appId, source',
      friends: 'steamid, [platform+userId], personaState, updatedAt',
      achievements: 'appId, [platform+userId], gameName, source, updatedAt',
      local_games: 'appId, [platform+userId], name, libraryPath, isInstalled, scannedAt',
      playtime_sessions: '++id, [platform+userId], appId, startTime, endTime, duration',
      family: 'familyGroupId, [platform+userId], updatedAt',
      career_cache: 'uid, [platform+userId], eventType, yearMonth, eventDate, computedAt',
      prices: 'appId, updatedAt',
      reviews: 'appId, updatedAt',
      dlcs: 'appId, baseGameAppId, type, updatedAt',
      settings: 'key, updatedAt',
      reportCache: 'key, reportId, version, expiresAt',
      game_aliases: 'appId, pinyin, pinyinInitials, updatedAt',
      review_filters: '++id, name, enabled, updatedAt',
      ai_translation_cache: 'id, targetLang, expiresAt',
      price_alerts: '++id, appId, enabled, triggered, updatedAt',
      card_prices: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      delisted_games: 'appId, delistType, ownerPercentage, delistedAt, updatedAt',
      user_settings: 'id, platform, userId, [platform+userId], lastActiveAt, updatedAt',
      // 新增表：Epic 免费赠送游戏（主键 offerId，索引 status/source）
      epic_free_games: 'offerId, status, source, updatedAt',
      // 新增表：年度大作游戏（主键 appId，索引 year）
      goty_games: 'appId, year, updatedAt',
      // 新增表：锁区游戏（主键 appId，索引 blockType）
      blocked_games: 'appId, blockType, updatedAt',
    });

    // ═══ v17: 补齐 prices / reviews / dlcs 的 [platform+userId] 复合索引 ═══
    // 这三个 store 的 hydrate 走 loadFromDexieByPlatform([platform+userId])，
    // 旧 schema 缺少该索引会导致 Dexie SchemaError，读取永远为空。
    this.version(DB_VERSION + 16).stores({
      prices: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      reviews: 'appId, [platform+userId], [platform+userId+appId], updatedAt',
      dlcs: 'appId, baseGameAppId, type, [platform+userId], updatedAt',
    });
  }
}

/**
 * v14 -> v15 迁移：从旧 settings/platform_accounts 表抽取每个用户配置
 * 写入新的 user_settings 表（首次迁移，加密现有明文 API Key）
 */
async function migrateV14toV15(tx: Transaction): Promise<void> {
  const settingsTable = tx.table('settings');
  const accountsTable = tx.table('platform_accounts');
  const usersTable = tx.table('platform_users');
  const userSettingsTable = tx.table('user_settings');

  const allAccounts = await accountsTable.toArray() as PlatformAccountRecord[];
  const allUsers = await usersTable.toArray() as PlatformUserRecord[];

  // 读取旧版分组式 app-settings（来自 settingsStore）
  const oldAppSettings = ((await settingsTable.get('app-settings')) as SettingRecord | undefined)?.value as
    | Record<string, unknown>
    | undefined;

  for (const account of allAccounts) {
    const user = allUsers.find(u => u.id === account.id);
    if (!user) continue;

    // 抽取非敏感字段（来自旧 app-settings 或默认值）
    const legacy = (oldAppSettings ?? {}) as {
      steam?: { apiKey?: string; steamId?: string };
      ai?: { openaiApiKey?: string; geminiApiKey?: string; provider?: string; apiEndpoint?: string; modelName?: string };
      integration?: { itadApiKey?: string; baseCurrency?: string };
      ui?: { defaultViewMode?: string; language?: string; theme?: string; lowPriceAlert?: boolean };
    };

    // 平台账户的明文凭证（来自 platform_accounts）将被加密迁移
    const steamApiKey = account.apiKey || legacy.steam?.apiKey || '';
    const openaiApiKey = legacy.ai?.openaiApiKey || '';
    const geminiApiKey = legacy.ai?.geminiApiKey || '';
    const itadApiKey = legacy.integration?.itadApiKey || '';
    const npssoToken = account.npssoToken || '';
    const refreshToken = account.refreshToken || '';
    const accessToken = account.accessToken || '';

    // 动态导入避免静态循环依赖
    const { encryptString, isWebCryptoSupported } = await import('../lib/user-settings-crypto');
    const fallback = !isWebCryptoSupported;
    const encryptSafely = async (plain: string): Promise<import('../lib/user-settings-crypto').EncryptedField | undefined> => {
      if (!plain) return undefined;
      if (fallback) {
        const enc: import('../lib/user-settings-crypto').EncryptedField = {
          ciphertext: btoa(unescape(encodeURIComponent(plain))),
          meta: { alg: 'PLAINTEXT-FALLBACK', iv: '', version: 1, lastRotatedAt: Date.now() },
        };
        return enc;
      }
      return await encryptString(plain);
    };

    const record: UserSettingsRecord = {
      id: account.id,
      platform: account.platform,
      userId: account.id,
      steamApiKeyEnc: await encryptSafely(steamApiKey),
      openaiApiKeyEnc: await encryptSafely(openaiApiKey),
      geminiApiKeyEnc: await encryptSafely(geminiApiKey),
      itadApiKeyEnc: await encryptSafely(itadApiKey),
      psnNpssoTokenEnc: account.platform === 'playstation' ? await encryptSafely(npssoToken) : undefined,
      psnRefreshTokenEnc: account.platform === 'playstation' ? await encryptSafely(refreshToken) : undefined,
      psnAccessTokenEnc: account.platform === 'playstation' ? await encryptSafely(accessToken) : undefined,
      psnTokenExpiresAt: account.tokenExpiresAt,
      primaryCurrency: legacy.integration?.baseCurrency || 'CNY',
      defaultViewMode: ((legacy.ui?.defaultViewMode as 'card' | 'list') || 'card'),
      language: ((legacy.ui?.language as 'zh-CN' | 'en-US') || 'zh-CN'),
      theme: ((legacy.ui?.theme as 'dark' | 'light' | 'system') || 'dark'),
      lowPriceAlert: legacy.ui?.lowPriceAlert ?? true,
      aiProvider: ((legacy.ai?.provider as 'openai' | 'gemini') || 'openai'),
      aiEndpoint: legacy.ai?.apiEndpoint || 'https://api.openai.com/v1',
      aiModel: legacy.ai?.modelName || 'gpt-4o-mini',
      defaultRegion: account.defaultRegion || 'CN',
      proxyUrl: account.proxyUrl || '',
      mergeStrategy: 'max',
      defaultSyncRegions: JSON.stringify(['CN', 'KZ', 'UA', 'TR', 'AR', 'IN', 'BR', 'RU']),
      currencyStrategy: 'latest_record',
      mergeFamilyGames: true,
      imageCdnSource: 'akamai',
      dbMaintenanceEnabled: false,
      dbMaintenanceHour: 3,
      dbMaintenanceVacuum: true,
      dbMaintenanceAnalyze: true,
      dbMaintenanceIntegrity: true,
      reportCacheVersion: '1',
      createdAt: account.createdAt || Date.now(),
      updatedAt: Date.now(),
      lastActiveAt: Date.now(),
    };

    await userSettingsTable.put(record);

    // 迁移完成后，清理 platform_accounts 上的明文凭证
    const cleanedAccount: PlatformAccountRecord = {
      ...account,
      apiKey: undefined,
      npssoToken: undefined,
      refreshToken: undefined,
      accessToken: undefined,
      updatedAt: Date.now(),
    };
    await accountsTable.put(cleanedAccount);
  }
}

/** v9 -> v10 迁移：将现有 Steam 数据迁移到多平台多用户架构 */
async function migrateV9toV10(tx: Transaction): Promise<void> {
  // 读取现有用户信息
  const settingsTable = tx.table('settings');
  const playerSetting = await settingsTable.get('sync-cached-player');
  const appSettings = await settingsTable.get('app-settings');

  const playerData = playerSetting?.value as PlayerRecord | null;
  const settings = appSettings?.value as any;

  const steamId = settings?.steam?.steamId || playerData?.steamid || 'unknown';
  const userId = `steam:${steamId}`;

  // 创建 platform_users 记录
  const platformUser: PlatformUserRecord = {
    id: userId,
    platform: 'steam',
    platformUserId: steamId,
    displayName: playerData?.name || `Steam User ${steamId}`,
    avatarUrl: playerData?.avatar || null,
    avatarFullUrl: playerData?.avatarFull || null,
    profileUrl: playerData?.profileUrl || null,
    status: 'active',
    steamLevel: playerData?.level,
    steamCommunityVisibility: playerData?.communityVisibilityState,
    createdAt: playerData?.updatedAt || Date.now(),
    updatedAt: Date.now(),
    lastActiveAt: playerData?.updatedAt || Date.now(),
    source: 'steam-api',
  };

  await tx.table('platform_users').put(platformUser);

  // 创建 platform_accounts 记录
  const platformAccount: PlatformAccountRecord = {
    id: userId,
    platform: 'steam',
    platformUserId: steamId,
    userId: userId,
    authMethod: 'api-key',
    apiKey: settings?.steam?.apiKey || '',
    isDefault: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastSyncedAt: playerData?.updatedAt || Date.now(),
  };

  await tx.table('platform_accounts').put(platformAccount);

  // 迁移业务数据表
  const tablesToMigrate = [
    'games', 'transactions', 'playtime', 'wishlist', 'licenses',
    'collections', 'badges', 'friends', 'achievements',
    'local_games', 'playtime_sessions', 'family', 'career_cache',
  ];

  for (const tableName of tablesToMigrate) {
    const table = tx.table(tableName);
    const allRecords = await table.toArray();
    const migratedRecords = allRecords.map((record: any) => ({
      ...record,
      platform: 'steam',
      userId: userId,
    }));
    if (migratedRecords.length > 0) {
      await table.bulkPut(migratedRecords);
    }
  }

  // 标记迁移完成
  await settingsTable.put({
    key: 'platform-migration-v10',
    value: {
      completed: true,
      completedAt: Date.now(),
      defaultUserId: userId,
      migratedTables: tablesToMigrate,
    },
    updatedAt: Date.now(),
  });
}

/** 单例数据库实例 */
let dbInstance: SteamGameHubDB | null = null;

/**
 * 获取数据库单例
 * 在测试环境中可通过 resetDB() 重置
 */
export function getDB(): SteamGameHubDB {
  if (!dbInstance) {
    dbInstance = new SteamGameHubDB();
  }
  return dbInstance;
}

/**
 * 重置数据库单例（仅测试用）
 */
export function resetDB(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export type {
  GameRecord,
  TransactionRecord,
  PlaytimeRecord,
  WishlistRecord,
  PriceRecord,
  SettingRecord,
  LicenseRecord,
  CollectionRecord,
  BadgeRecord,
  AchievementRecord,
  LocalGameRecord,
  PlaytimeSessionRecord,
  ReviewRecord,
  DLCRecord,
  FamilyRecord,
  PlatformUserRecord,
  PlatformAccountRecord,
  CardPriceRecord,
  DelistedGameRecord,
  UserSettingsRecord,
  EncryptedField,
};
