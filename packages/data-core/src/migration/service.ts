/**
 * 一键迁移导入服务
 *
 * 核心编排逻辑：
 * 1. 接收原始 JSON 文件内容
 * 2. 自动检测数据来源（steam-analytics / steam-game-library）
 * 3. 通过对应适配器转换为 2.0 统一类型
 * 4. 返回转换结果（供 UI 确认后写入 Dexie）
 *
 * 本模块不直接操作 IndexedDB/Dexie，保持纯函数/转换层的职责，
 * 由调用方（web app）负责写入存储。
 */

import type { UnifiedGame } from '../types/game.js';
import type { UnifiedTransaction, UnifiedLicense } from '../types/transaction.js';
import type { UnifiedPlaytime } from '../types/playtime.js';
import type { UnifiedWishlist } from '../types/wishlist.js';
import type {
  LegacyAnalyticsPayload,
  LegacyLibraryPayload,
  DetectedSource,
} from './types.js';
import { convertAllAnalyticsData } from './adapter-analytics.js';
import { convertAllLibraryData } from './adapter-library.js';

// ============================================================
// 来源检测
// ============================================================

/**
 * 通过 JSON 结构特征自动检测导出来源。
 *
 * 检测规则：
 * - source === 'steam-analytics' → analytics
 * - source === 'steam-game-library' → library
 * - 含 gameCollections / gameStatus → analytics
 * - 含 cover_image / steam_url → library
 * - 以上均不匹配 → unknown
 */
export function detectSource(json: Record<string, unknown>): DetectedSource {
  // 最直接的标识字段
  if (json.source === 'steam-analytics') return 'steam-analytics';
  if (json.source === 'steam-game-library') return 'steam-game-library';

  // analytics 特有结构：gameCollections / gameStatus
  if ('gameCollections' in json || 'gameStatus' in json) {
    return 'steam-analytics';
  }

  // library 特有结构：cover_image / steam_url
  if ('cover_image' in json || 'steam_url' in json) {
    return 'steam-game-library';
  }

  // games 数组中的字段特征
  const games = json.games;
  if (Array.isArray(games) && games.length > 0) {
    const first = games[0] as Record<string, unknown>;
    if ('appid' in first || 'name_cn' in first || 'cover_image' in first) {
      return 'steam-game-library';
    }
    if ('gameCollections' in json || 'gameStatus' in json) {
      return 'steam-analytics';
    }
  }

  return 'unknown';
}

// ============================================================
// 迁移预览
// ============================================================

/** 迁移预览结果（供 UI 展示确认） */
export interface MigrationPreview {
  source: 'steam-analytics' | 'steam-game-library';
  exportedAt?: string;
  tables: {
    games: { count: number; sample: string[] };
    transactions: { count: number; sample: string[] };
    playtime: { count: number; sample: string[] };
    wishlist: { count: number; sample: string[] };
    licenses: { count: number; sample: string[] };
    collections?: { count: number; sample: string[] };
    settings?: { keys: string[] };
  };
  hasErrors: boolean;
  errors: string[];
}

/** 迁移转换结果（供 UI 确认后写入） */
export interface MigrationData {
  games: UnifiedGame[];
  transactions: UnifiedTransaction[];
  playtime: UnifiedPlaytime[];
  wishlist: UnifiedWishlist[];
  licenses: UnifiedLicense[];
  settings?: Record<string, unknown>;
}

// ============================================================
// 核心函数
// ============================================================

/**
 * 解析导入文件内容并生成预览。
 * 纯转换，不写入任何存储。
 */
export function parseMigrationFile(content: string): {
  preview: MigrationPreview;
  data: MigrationData | null;
  errors: string[];
} {
  const errors: string[] = [];
  let json: Record<string, unknown>;

  try {
    json = JSON.parse(content);
  } catch {
    errors.push('无法解析 JSON 文件，请确认文件格式正确');
    return { preview: makeEmptyPreview('unknown'), data: null, errors };
  }

  const source = detectSource(json);
  if (source === 'unknown') {
    errors.push('无法识别数据来源，请确认导出自 Steam Analytics 或 Steam Game Library');
    return { preview: makeEmptyPreview('unknown'), data: null, errors };
  }

  let games: UnifiedGame[] = [];
  let transactions: UnifiedTransaction[] = [];
  let playtime: UnifiedPlaytime[] = [];
  let wishlist: UnifiedWishlist[] = [];
  let licenses: UnifiedLicense[] = [];
  let settings: Record<string, unknown> | undefined;
  let collections: { count: number; sample: string[] } | undefined;

  if (source === 'steam-analytics') {
    const payload = json as unknown as LegacyAnalyticsPayload;
    const result = convertAllAnalyticsData(payload);
    games = result.games;
    transactions = result.transactions;
    playtime = result.playtime;
    wishlist = result.wishlist;
    licenses = result.licenses;
    settings = result.settings;

    if (result.collections.length > 0) {
      collections = {
        count: result.collections.length,
        sample: result.collections.slice(0, 3).map(c => c.name),
      };
    }
  } else {
    const payload = json as unknown as LegacyLibraryPayload;
    const result = convertAllLibraryData(payload);
    games = result.games;
    transactions = result.transactions;
    playtime = result.playtime;
    wishlist = result.wishlist;
    licenses = result.licenses;
    settings = result.settings as Record<string, unknown> | undefined;
  }

  const preview: MigrationPreview = {
    source,
    exportedAt: (json.exportedAt as string) ?? undefined,
    tables: {
      games: {
        count: games.length,
        sample: games.slice(0, 3).map(g => g.name.cn ?? g.name.en ?? `AppID ${g.appId}`),
      },
      transactions: {
        count: transactions.length,
        sample: transactions.slice(0, 3).map(t => `${t.date} ${t.item}`),
      },
      playtime: {
        count: playtime.length,
        sample: playtime.slice(0, 3).map(p => `${p.name} (${p.foreverHours}h)`),
      },
      wishlist: {
        count: wishlist.length,
        sample: wishlist.slice(0, 3).map(w => w.name),
      },
      licenses: {
        count: licenses.length,
        sample: licenses.slice(0, 3).map(l => l.name),
      },
      collections,
      settings: settings ? { keys: Object.keys(settings) } : undefined,
    },
    hasErrors: errors.length > 0,
    errors,
  };

  return {
    preview,
    data: { games, transactions, playtime, wishlist, licenses, settings },
    errors,
  };
}

// ============================================================
// 辅助
// ============================================================

function makeEmptyPreview(source: DetectedSource): MigrationPreview {
  return {
    source: source === 'unknown' ? 'steam-analytics' : source,
    tables: {
      games: { count: 0, sample: [] },
      transactions: { count: 0, sample: [] },
      playtime: { count: 0, sample: [] },
      wishlist: { count: 0, sample: [] },
      licenses: { count: 0, sample: [] },
    },
    hasErrors: false,
    errors: [],
  };
}
