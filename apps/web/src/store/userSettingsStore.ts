/**
 * UserSettingsStore — 按平台+用户的加密配置 Store
 *
 * 设计目标：
 * 1. 每个平台用户拥有独立的配置（SteamID、API Key、统计策略等）
 * 2. 敏感字段（API Key、Token）在 IndexedDB 中加密存储
 * 3. 切换用户后自动从 user_settings 表精准加载（按主键 `${platform}:${platformUserId}`）
 * 4. 切换时不会丢失任何已注册用户的配置和统计数据
 *
 * 与旧 settingsStore 的关系：
 * - 旧 settingsStore 维护的是"全局"app-settings（迁移后标记为 deprecated）
 * - 新 userSettingsStore 维护的是"用户级"user_settings
 * - 业务代码（页面层、Service 层）应优先使用本 store
 */

import { create } from 'zustand';
import { getDB } from '../db/database';
import { getActivePlatformContext } from './persist';
import { decryptString, encryptString, isWebCryptoSupported, type EncryptedField } from '../lib/user-settings-crypto';
import type { UserSettingsRecord } from '../db/types';
import type { PlatformType } from '../db/types';

// ─── 内存态（明文） ───

/** 用户级配置的内存态（明文，便于 UI 直接读取） */
export interface UserSettingsMemory {
  /** 平台 */
  platform: PlatformType;
  /** 用户 ID */
  userId: string;
  /** Steam Web API Key（明文，仅内存中） */
  steamApiKey: string;
  /** OpenAI API Key */
  openaiApiKey: string;
  /** Gemini API Key */
  geminiApiKey: string;
  /** IsThereAnyDeal API Key */
  itadApiKey: string;
  /** PSN NPSSO Token */
  psnNpssoToken: string;
  /** PSN Refresh Token */
  psnRefreshToken: string;
  /** PSN Access Token */
  psnAccessToken: string;
  /** PSN Token 过期时间 */
  psnTokenExpiresAt: number | null;
  /** 主货币代码 */
  primaryCurrency: string;
  /** 默认视图模式 */
  defaultViewMode: 'card' | 'list';
  /** 界面语言 */
  language: 'zh-CN' | 'en-US';
  /** 主题 */
  theme: 'dark' | 'light' | 'system';
  /** 低价提醒 */
  lowPriceAlert: boolean;
  /** AI 提供商 */
  aiProvider: 'openai' | 'gemini';
  /** AI 端点 */
  aiEndpoint: string;
  /** AI 模型 */
  aiModel: string;
  /** 默认同步区域 */
  defaultRegion: string;
  /** 代理 URL */
  proxyUrl: string;
  /** 合并策略 */
  mergeStrategy: 'max' | 'sum' | 'replace' | 'keep-old';
  /** 默认同步区域列表 */
  defaultSyncRegions: string[];
  /** 货币检测策略 */
  currencyStrategy: 'latest_record' | 'most_frequent' | 'highest_amount';
  /** 合并家庭组共享 */
  mergeFamilyGames: boolean;
  /** 图片 CDN */
  imageCdnSource: 'akamai' | 'fastly';
  /** DB 维护：是否启用 */
  dbMaintenanceEnabled: boolean;
  /** DB 维护：小时 */
  dbMaintenanceHour: number;
  /** DB 维护：VACUUM */
  dbMaintenanceVacuum: boolean;
  /** DB 维护：ANALYZE */
  dbMaintenanceAnalyze: boolean;
  /** DB 维护：完整性检查 */
  dbMaintenanceIntegrity: boolean;
  /** 报表缓存版本 */
  reportCacheVersion: string;
}

/** 默认内存态（空值 + 平台默认） */
export function getDefaultUserSettings(platform: PlatformType, userId: string): UserSettingsMemory {
  return {
    platform,
    userId,
    steamApiKey: '',
    openaiApiKey: '',
    geminiApiKey: '',
    itadApiKey: '',
    psnNpssoToken: '',
    psnRefreshToken: '',
    psnAccessToken: '',
    psnTokenExpiresAt: null,
    primaryCurrency: 'CNY',
    defaultViewMode: 'card',
    language: 'zh-CN',
    theme: 'dark',
    lowPriceAlert: true,
    aiProvider: 'openai',
    aiEndpoint: 'https://api.openai.com/v1',
    aiModel: 'gpt-4o-mini',
    defaultRegion: 'CN',
    proxyUrl: '',
    mergeStrategy: 'max',
    defaultSyncRegions: ['CN', 'KZ', 'UA', 'TR', 'AR', 'IN', 'BR', 'RU'],
    currencyStrategy: 'latest_record',
    mergeFamilyGames: true,
    imageCdnSource: 'akamai',
    dbMaintenanceEnabled: false,
    dbMaintenanceHour: 3,
    dbMaintenanceVacuum: true,
    dbMaintenanceAnalyze: true,
    dbMaintenanceIntegrity: true,
    reportCacheVersion: '1',
  };
}

// ─── 加密字段工具 ───

async function readEncryptedField(field: EncryptedField | undefined): Promise<string> {
  if (!field) return '';
  return await decryptString(field);
}

async function writeEncryptedField(plain: string, prev?: EncryptedField): Promise<EncryptedField | undefined> {
  if (!plain) return undefined;
  // 简单去重：明文未变时复用旧密文，避免重新分配 IV
  if (prev && prev.meta.alg !== 'PLAINTEXT-FALLBACK') {
    // 解密旧值比较（仅在 Web Crypto 可用时）
    if (isWebCryptoSupported) {
      const prevPlain = await decryptString(prev);
      if (prevPlain === plain) return prev;
    }
  }
  return await encryptString(plain);
}

// ─── 持久化记录 → 内存态 ───

async function recordToMemory(record: UserSettingsRecord | undefined, platform: PlatformType, userId: string): Promise<UserSettingsMemory> {
  const defaults = getDefaultUserSettings(platform, userId);
  if (!record) return defaults;

  const [
    steamApiKey, openaiApiKey, geminiApiKey, itadApiKey,
    npssoToken, refreshToken, accessToken,
  ] = await Promise.all([
    readEncryptedField(record.steamApiKeyEnc),
    readEncryptedField(record.openaiApiKeyEnc),
    readEncryptedField(record.geminiApiKeyEnc),
    readEncryptedField(record.itadApiKeyEnc),
    readEncryptedField(record.psnNpssoTokenEnc),
    readEncryptedField(record.psnRefreshTokenEnc),
    readEncryptedField(record.psnAccessTokenEnc),
  ]);

  let defaultSyncRegions: string[] = defaults.defaultSyncRegions;
  try {
    const parsed = JSON.parse(record.defaultSyncRegions);
    if (Array.isArray(parsed)) defaultSyncRegions = parsed;
  } catch {
    /* ignore */
  }

  return {
    platform,
    userId,
    steamApiKey,
    openaiApiKey,
    geminiApiKey,
    itadApiKey,
    psnNpssoToken: npssoToken,
    psnRefreshToken: refreshToken,
    psnAccessToken: accessToken,
    psnTokenExpiresAt: record.psnTokenExpiresAt ?? null,
    primaryCurrency: record.primaryCurrency || defaults.primaryCurrency,
    defaultViewMode: record.defaultViewMode || defaults.defaultViewMode,
    language: record.language || defaults.language,
    theme: record.theme || defaults.theme,
    lowPriceAlert: record.lowPriceAlert ?? defaults.lowPriceAlert,
    aiProvider: record.aiProvider || defaults.aiProvider,
    aiEndpoint: record.aiEndpoint || defaults.aiEndpoint,
    aiModel: record.aiModel || defaults.aiModel,
    defaultRegion: record.defaultRegion || defaults.defaultRegion,
    proxyUrl: record.proxyUrl || defaults.proxyUrl,
    mergeStrategy: record.mergeStrategy || defaults.mergeStrategy,
    defaultSyncRegions,
    currencyStrategy: record.currencyStrategy || defaults.currencyStrategy,
    mergeFamilyGames: record.mergeFamilyGames ?? defaults.mergeFamilyGames,
    imageCdnSource: record.imageCdnSource || defaults.imageCdnSource,
    dbMaintenanceEnabled: record.dbMaintenanceEnabled ?? defaults.dbMaintenanceEnabled,
    dbMaintenanceHour: record.dbMaintenanceHour ?? defaults.dbMaintenanceHour,
    dbMaintenanceVacuum: record.dbMaintenanceVacuum ?? defaults.dbMaintenanceVacuum,
    dbMaintenanceAnalyze: record.dbMaintenanceAnalyze ?? defaults.dbMaintenanceAnalyze,
    dbMaintenanceIntegrity: record.dbMaintenanceIntegrity ?? defaults.dbMaintenanceIntegrity,
    reportCacheVersion: record.reportCacheVersion || defaults.reportCacheVersion,
  };
}

// ─── 内存态 → 持久化记录（只持久化非默认值的字段） ───

async function memoryToRecord(
  current: UserSettingsMemory,
  existing?: UserSettingsRecord,
): Promise<UserSettingsRecord> {
  const now = Date.now();
  const id = current.userId;
  const base: UserSettingsRecord = existing ?? {
    id,
    platform: current.platform,
    userId: id,
    primaryCurrency: 'CNY',
    defaultViewMode: 'card',
    language: 'zh-CN',
    theme: 'dark',
    lowPriceAlert: true,
    aiProvider: 'openai',
    aiEndpoint: '',
    aiModel: '',
    defaultRegion: 'CN',
    proxyUrl: '',
    mergeStrategy: 'max',
    defaultSyncRegions: '[]',
    currencyStrategy: 'latest_record',
    mergeFamilyGames: true,
    imageCdnSource: 'akamai',
    dbMaintenanceEnabled: false,
    dbMaintenanceHour: 3,
    dbMaintenanceVacuum: true,
    dbMaintenanceAnalyze: true,
    dbMaintenanceIntegrity: true,
    reportCacheVersion: '1',
    createdAt: now,
    updatedAt: now,
    lastActiveAt: now,
  };

  return {
    ...base,
    id,
    platform: current.platform,
    userId: id,
    primaryCurrency: current.primaryCurrency,
    defaultViewMode: current.defaultViewMode,
    language: current.language,
    theme: current.theme,
    lowPriceAlert: current.lowPriceAlert,
    aiProvider: current.aiProvider,
    aiEndpoint: current.aiEndpoint,
    aiModel: current.aiModel,
    defaultRegion: current.defaultRegion,
    proxyUrl: current.proxyUrl,
    mergeStrategy: current.mergeStrategy,
    defaultSyncRegions: JSON.stringify(current.defaultSyncRegions),
    currencyStrategy: current.currencyStrategy,
    mergeFamilyGames: current.mergeFamilyGames,
    imageCdnSource: current.imageCdnSource,
    dbMaintenanceEnabled: current.dbMaintenanceEnabled,
    dbMaintenanceHour: current.dbMaintenanceHour,
    dbMaintenanceVacuum: current.dbMaintenanceVacuum,
    dbMaintenanceAnalyze: current.dbMaintenanceAnalyze,
    dbMaintenanceIntegrity: current.dbMaintenanceIntegrity,
    reportCacheVersion: current.reportCacheVersion,
    // 加密字段：去重后写入
    steamApiKeyEnc: await writeEncryptedField(current.steamApiKey, existing?.steamApiKeyEnc),
    openaiApiKeyEnc: await writeEncryptedField(current.openaiApiKey, existing?.openaiApiKeyEnc),
    geminiApiKeyEnc: await writeEncryptedField(current.geminiApiKey, existing?.geminiApiKeyEnc),
    itadApiKeyEnc: await writeEncryptedField(current.itadApiKey, existing?.itadApiKeyEnc),
    psnNpssoTokenEnc: current.platform === 'playstation'
      ? await writeEncryptedField(current.psnNpssoToken, existing?.psnNpssoTokenEnc)
      : undefined,
    psnRefreshTokenEnc: current.platform === 'playstation'
      ? await writeEncryptedField(current.psnRefreshToken, existing?.psnRefreshTokenEnc)
      : undefined,
    psnAccessTokenEnc: current.platform === 'playstation'
      ? await writeEncryptedField(current.psnAccessToken, existing?.psnAccessTokenEnc)
      : undefined,
    psnTokenExpiresAt: current.psnTokenExpiresAt ?? undefined,
    updatedAt: now,
    lastActiveAt: now,
    // 保留 createdAt
    createdAt: existing?.createdAt ?? now,
  };
}

// ─── Store State ───

export interface UserSettingsStoreState {
  /** 当前活跃用户的配置（明文，内存中） */
  current: UserSettingsMemory | null;
  /** 是否已加载 */
  hydrated: boolean;
  /** 加载时的错误信息（UI 可读） */
  loadError: string | null;

  /** 从 DB 加载当前活跃用户的配置 */
  hydrate: () => Promise<void>;
  /** 按主键加载指定用户的配置（不修改 current，仅查询） */
  loadForUser: (platform: PlatformType, userId: string) => Promise<UserSettingsMemory>;
  /** 局部更新（自动加密落库） */
  update: (partial: Partial<UserSettingsMemory>) => Promise<void>;
  /** 仅更新 API Key（不触发其他字段持久化） */
  setApiKey: (keys: { steamApiKey?: string; openaiApiKey?: string; geminiApiKey?: string; itadApiKey?: string }) => Promise<void>;
  /** 仅更新 PSN Token */
  setPsnTokens: (tokens: { npssoToken?: string; refreshToken?: string; accessToken?: string; expiresAt?: number }) => Promise<void>;
  /** 重置当前用户的配置（清空所有字段） */
  resetCurrent: () => Promise<void>;
  /** 切换到默认（清空 current） */
  clear: () => void;
}

export const useUserSettingsStore = create<UserSettingsStoreState>((set, get) => ({
  current: null,
  hydrated: false,
  loadError: null,

  hydrate: async () => {
    const ctx = getActivePlatformContext();
    if (!ctx) {
      set({ current: null, hydrated: true, loadError: null });
      return;
    }
    try {
      const mem = await get().loadForUser(ctx.platform, ctx.userId);
      set({ current: mem, hydrated: true, loadError: null });
    } catch (err) {
      console.warn('[UserSettingsStore] 加载失败:', err);
      set({
        current: getDefaultUserSettings(ctx.platform, ctx.userId),
        hydrated: true,
        loadError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  loadForUser: async (platform, userId) => {
    const db = getDB();
    const record = await db.table('user_settings').get(userId) as UserSettingsRecord | undefined;
    return await recordToMemory(record, platform, userId);
  },

  update: async (partial) => {
    const current = get().current;
    if (!current) {
      console.warn('[UserSettingsStore] update: 没有活跃用户配置');
      return;
    }
    const next: UserSettingsMemory = { ...current, ...partial };
    set({ current: next });

    // 加密持久化
    const db = getDB();
    const existing = await db.table('user_settings').get(current.userId) as UserSettingsRecord | undefined;
    const record = await memoryToRecord(next, existing);
    await db.table('user_settings').put(record);
  },

  setApiKey: async (keys) => {
    await get().update({
      steamApiKey: keys.steamApiKey ?? get().current?.steamApiKey ?? '',
      openaiApiKey: keys.openaiApiKey ?? get().current?.openaiApiKey ?? '',
      geminiApiKey: keys.geminiApiKey ?? get().current?.geminiApiKey ?? '',
      itadApiKey: keys.itadApiKey ?? get().current?.itadApiKey ?? '',
    });
  },

  setPsnTokens: async (tokens) => {
    if (get().current?.platform !== 'playstation') return;
    await get().update({
      psnNpssoToken: tokens.npssoToken ?? get().current?.psnNpssoToken ?? '',
      psnRefreshToken: tokens.refreshToken ?? get().current?.psnRefreshToken ?? '',
      psnAccessToken: tokens.accessToken ?? get().current?.psnAccessToken ?? '',
      psnTokenExpiresAt: tokens.expiresAt ?? get().current?.psnTokenExpiresAt ?? null,
    });
  },

  resetCurrent: async () => {
    const current = get().current;
    if (!current) return;
    const defaults = getDefaultUserSettings(current.platform, current.userId);
    set({ current: defaults });
    const db = getDB();
    const record = await memoryToRecord(defaults, undefined);
    await db.table('user_settings').put(record);
  },

  clear: () => {
    set({ current: null, hydrated: false, loadError: null });
  },
}));

// ─── 内部工具导出（供 platformStore 复用） ───

export { recordToMemory, memoryToRecord };

// ─── 便捷选择器 ───

/** 获取 Steam API Key（当前活跃用户） */
export function useSteamApiKey(): string {
  return useUserSettingsStore((s) => s.current?.steamApiKey ?? '');
}

/** 获取 OpenAI API Key */
export function useOpenAIApiKey(): string {
  return useUserSettingsStore((s) => s.current?.openaiApiKey ?? '');
}
