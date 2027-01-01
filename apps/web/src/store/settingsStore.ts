import { create } from 'zustand';
import { loadSetting, saveSetting, getActivePlatformContext, platformSettingKey } from './persist';
import type {
  GroupedSettings,
  UIConfig,
  ApiKeyConfig,
} from '@steam/shared';

/** 检测策略类型 */
export type CurrencyDetectionStrategy = 'latest_record' | 'most_frequent' | 'highest_amount';

/** 图片 CDN 来源 */
export type ImageCdnSource = 'akamai' | 'fastly';

/** 扩展的设置类型（包含同步配置、多货币、游戏库配置） */
export type Settings = GroupedSettings & {
  /** 同步配置 */
  sync?: {
    mergeStrategy: 'max' | 'sum' | 'replace' | 'keep-old';
    defaultSyncRegions: string[];
  };
  /** 多货币配置 */
  currency?: {
    /** 主货币代码 (ISO 4217) */
    primaryCurrency: string;
    /** 主货币自动检测策略 */
    detectionStrategy: CurrencyDetectionStrategy;
  };
    /** 游戏库配置 */
  library?: {
    /** 是否合并家庭组共享游戏到游戏库 */
    mergeFamilyGames: boolean;
    /** 游戏封面 CDN 来源 */
    imageCdnSource: ImageCdnSource;
  };
  /** 数据库维护配置 */
  dbMaintenance?: DbMaintenanceConfig;
}

/** 数据库维护配置 */
export interface DbMaintenanceConfig {
  /** 是否启用自动维护 */
  enabled: boolean;
  /** 维护执行时间（小时，0-23） */
  hour: number;
  /** 是否执行 VACUUM（每月） */
  vacuum: boolean;
  /** 是否执行 ANALYZE（每周） */
  analyze: boolean;
  /** 是否执行完整性检查（每周） */
  integrityCheck: boolean;
}

/** 旧版平铺式 Settings 类型（用于数据迁移） */
interface LegacySettings {
  steamApiKey?: string;
  steamId?: string;
  openaiApiKey?: string;
  geminiApiKey?: string;
  itadApiKey?: string;
  aiProvider?: 'openai' | 'gemini';
  baseCurrency?: string;
  viewMode?: string;
  defaultViewMode?: string;
  language?: string;
  theme?: string;
  lowPriceAlert?: boolean;
  corsProxyUrl?: string;
}

const defaultSettings: Settings = {
  steam: { apiKey: '', steamId: '' },
  ai: { openaiApiKey: '', geminiApiKey: '', provider: 'openai', apiEndpoint: 'https://api.openai.com/v1', modelName: 'gpt-4o-mini' },
  integration: { itadApiKey: '', baseCurrency: 'CNY', exchangeRateApiKey: '' },
  ui: { defaultViewMode: 'card', language: 'zh-CN', theme: 'dark', lowPriceAlert: true },
  sync: { mergeStrategy: 'max', defaultSyncRegions: ['CN', 'KZ', 'UA', 'TR', 'AR', 'IN', 'BR', 'RU'] },
  currency: { primaryCurrency: 'CNY', detectionStrategy: 'latest_record' },
  library: { mergeFamilyGames: true, imageCdnSource: 'akamai' },
  dbMaintenance: { enabled: false, hour: 3, vacuum: true, analyze: true, integrityCheck: true },
};

/** 浅合并嵌套对象（仅合并顶层 key，子对象用 spread 递归） */
function mergeSettings(base: Settings, partial: Partial<Settings>): Settings {
  return {
    steam: { ...base.steam, ...(partial.steam ?? {}) } as Settings['steam'],
    ai: { ...base.ai, ...(partial.ai ?? {}) } as Settings['ai'],
    integration: { ...base.integration, ...(partial.integration ?? {}) } as Settings['integration'],
    ui: { ...base.ui, ...(partial.ui ?? {}) } as Settings['ui'],
    sync: { ...base.sync, ...(partial.sync ?? {}) } as Settings['sync'],
    currency: { ...base.currency, ...(partial.currency ?? {}) } as Settings['currency'],
    library: { ...base.library, ...(partial.library ?? {}) } as Settings['library'],
    dbMaintenance: { ...base.dbMaintenance, ...(partial.dbMaintenance ?? {}) } as Settings['dbMaintenance'],
  };
}

/** 检测是否为旧版平铺式格式 */
function isLegacyFormat(stored: unknown): stored is LegacySettings {
  if (!stored || typeof stored !== 'object') return false;
  const obj = stored as Record<string, unknown>;
  return 'steamApiKey' in obj && !('steam' in obj);
}

/** 将旧版平铺式格式迁移为分组式 */
function migrateFlatToGrouped(old: LegacySettings): Settings {
  return {
    steam: {
      apiKey: old.steamApiKey ?? '',
      steamId: old.steamId ?? '',
    },
    ai: {
      openaiApiKey: old.openaiApiKey ?? '',
      geminiApiKey: old.geminiApiKey ?? '',
      provider: old.aiProvider ?? 'openai',
      apiEndpoint: '',
      modelName: '',
    },
    integration: {
      itadApiKey: old.itadApiKey ?? '',
      baseCurrency: old.baseCurrency ?? 'CNY',
      exchangeRateApiKey: '',
    },
    ui: {
      defaultViewMode: (old.defaultViewMode as UIConfig['defaultViewMode']) ?? 'card',
      language: (old.language as UIConfig['language']) ?? 'zh-CN',
      theme: (old.theme as UIConfig['theme']) ?? 'dark',
      lowPriceAlert: old.lowPriceAlert ?? true,
    },
  };
}

export interface SettingsStoreState {
  settings: Settings;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  updateSettings: (partial: Partial<Settings>) => Promise<void>;
  setApiKey: (config: Partial<ApiKeyConfig>) => Promise<void>;
  reset: () => Promise<void>;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  settings: defaultSettings,
  hydrated: false,

  hydrate: async () => {
    try {
      const ctx = getActivePlatformContext();
      // 支持未登录用户：使用全局设置 key
      const settingKey = ctx ? platformSettingKey('app-settings', ctx.platform, ctx.userId) : 'app-settings:global';
      const stored = await loadSetting(settingKey);
      if (!stored || typeof stored !== 'object') {
        set({ hydrated: true });
        return;
      }

      let merged: Settings;

      if (isLegacyFormat(stored)) {
        // 旧版平铺式 → 自动迁移为分组式
        merged = migrateFlatToGrouped(stored as LegacySettings);
        // 回写新格式，后续不再触发迁移
        await saveSetting(settingKey, merged);
      } else {
        // 新格式：与默认值合并（防止新增字段缺失）
        merged = mergeSettings(defaultSettings, stored as Partial<Settings>);
      }

      set({ settings: merged, hydrated: true });
    } catch (err) {
      console.warn('[SettingsStore] 从 Dexie 加载设置数据失败:', err);
      set({ hydrated: true });
    }
  },

  updateSettings: async (partial) => {
    const ctx = getActivePlatformContext();
    // 支持未登录用户：使用全局设置 key
    const settingKey = ctx ? platformSettingKey('app-settings', ctx.platform, ctx.userId) : 'app-settings:global';
    const next = mergeSettings(get().settings, partial);
    set({ settings: next });
    await saveSetting(settingKey, next);
  },

  setApiKey: async (config) => {
    const ctx = getActivePlatformContext();
    // 支持未登录用户：使用全局设置 key
    const settingKey = ctx ? platformSettingKey('app-settings', ctx.platform, ctx.userId) : 'app-settings:global';
    const current = get().settings;
    const next = mergeSettings(current, {
      steam: {
        ...current.steam,
        ...(config.steamApiKey !== undefined ? { apiKey: config.steamApiKey } : {}),
      },
      ai: {
        ...current.ai,
        ...(config.openaiApiKey !== undefined ? { openaiApiKey: config.openaiApiKey } : {}),
        ...(config.geminiApiKey !== undefined ? { geminiApiKey: config.geminiApiKey } : {}),
      },
      integration: {
        ...current.integration,
        ...(config.itadApiKey !== undefined ? { itadApiKey: config.itadApiKey } : {}),
      },
    });
    set({ settings: next });
    await saveSetting(settingKey, next);
  },

  reset: async () => {
    const ctx = getActivePlatformContext();
    // 支持未登录用户：使用全局设置 key
    const settingKey = ctx ? platformSettingKey('app-settings', ctx.platform, ctx.userId) : 'app-settings:global';
    set({ settings: defaultSettings });
    await saveSetting(settingKey, defaultSettings);
  },
}));
