/**
 * Steam 数据解析服务
 *
 * 提供统一的数据格式检测、CSV/JSON 解析、以及各类 Steam 数据的
 * 标准化转换功能。底层解析委托 @steam/data-core，本模块负责：
 * - 格式检测到 DataFormat 的精确映射
 * - raw array -> *Record 的标准化转换
 * - uid / updatedAt / source 等持久化字段的注入
 */

import {
  parseCSV as coreParseCSV,
  safeParseJSON,
  isSteamReportFormat,
  parseGameData as coreParseGameData,
  parseTransactionData as coreParseTransactionData,
  parseLicenseData as coreParseLicenseData,
  parsePlaytimeData as coreParsePlaytimeData,
  parseWishlistData as coreParseWishlistData,
  parseBadgeData as coreParseBadgeData,
  parseSteamReport,
  type UnifiedGame,
  type UnifiedTransaction,
  type UnifiedLicense,
  type UnifiedPlaytime,
  type UnifiedWishlist,
  type UnifiedBadge,
} from '@steam/data-core';

import type {
  GameRecord,
  TransactionRecord,
  LicenseRecord,
  BadgeRecord,
  CollectionRecord,
  PlaytimeRecord,
  WishlistRecord,
} from '../db/types';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

/** 数据格式标识（格式 + 数据类型的组合） */
export type DataFormat =
  | 'game-csv'
  | 'game-json'
  | 'transaction-csv'
  | 'transaction-json'
  | 'license-json'
  | 'license-csv'
  | 'player-json'
  | 'badge-json'
  | 'badge-csv'
  | 'collection-json'
  | 'wishlist-json'
  | 'playtime-json'
  | 'playtime-csv'
  | 'steam-report-json'
  | 'unknown';

/** 导入结果 */
export interface ImportResult {
  success: boolean;
  format: DataFormat;
  count: number;
  errors: string[];
  warnings: string[];
  data: unknown;
}

/** 玩家数据 */
export interface PlayerData {
  /** Steam ID */
  steamId: string;
  /** 昵称 */
  nickname: string;
  /** 头像 URL */
  avatarUrl?: string;
  /** 个人主页 URL */
  profileUrl?: string;
  /** 拥有游戏数量 */
  gameCount?: number;
  /** 好友数量 */
  friendCount?: number;
  /** 账号创建时间 */
  memberSince?: string;
  /** 国家/地区 */
  country?: string;
  /** 等级 */
  level?: number;
  /** 原始数据 */
  raw?: unknown;
}

/** Steam 云存档 - 收藏分组原始条目 */
interface CloudStorageEntry {
  key?: string;
  value?: string;
}

/** Steam 云存档 - 收藏分组解析后的值 */
interface CloudCollectionValue {
  name?: string;
  added?: number[];
  [key: string]: unknown;
}

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/** 安全提取字符串字段 */
function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v.trim();
  if (v == null) return fallback;
  return String(v).trim();
}

/** 安全提取数值字段 */
function num(v: unknown, fallback = 0): number {
  if (typeof v === 'number') return isNaN(v) ? fallback : v;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[¥$€£₩,，\s]/g, '');
    const n = parseFloat(cleaned);
    return isNaN(n) ? fallback : n;
  }
  return fallback;
}

/** 生成 uid（date + item + total hash） */
let transactionUidCounter = 0;
function makeTransactionUid(t: { date: string; item: string; total: string }): string {
  transactionUidCounter++;
  return `${t.date}|${t.item}|${t.total}|${transactionUidCounter}`;
}

/** 生成 uid（date + name） */
function makeLicenseUid(l: { date: string; name: string }): string {
  return `${l.date}|${l.name}`;
}

/** 生成 uid（gameName + badgeName + level） */
function makeBadgeUid(b: { gameName: string; badgeName: string; level: number }): string {
  return `${b.gameName}|${b.badgeName}|${b.level}`;
}

/** 当前时间戳 */
function now(): number {
  return Date.now();
}

/** 许可分类映射 */
const LICENSE_CATEGORY_MAP: Record<string, string> = {
  store: 'store',
  retail: 'retail',
  gift: 'gift',
  free: 'free',
  other: 'other',
  商店: 'store',
  零售: 'retail',
  礼物: 'gift',
  免费: 'free',
  免费赠送: 'free',
  其他: 'other',
  'Steam 商店': 'store',
  'Steam Store': 'store',
  Retail: 'retail',
  Free: 'free',
  Gift: 'gift',
};

const LICENSE_CATEGORY_LABEL_MAP: Record<string, string> = {
  store: '商店',
  retail: '零售',
  gift: '礼物',
  free: '免费',
  other: '其他',
};

/** 交易操作 -> 分类映射 */
const ACTION_TO_CATEGORY: Record<string, string> = {
  购买: 'store',
  礼物购买: 'store',
  退款: 'store',
  游戏内购买: 'in_game',
  市场交易: 'market',
  钱包充值: 'wallet',
};

// ═══════════════════════════════════════════════════════
// 1. 数据格式检测
// ═══════════════════════════════════════════════════════

/**
 * 检测输入数据的格式标识
 *
 * 分析原始字符串内容，返回精确的 DataFormat。
 * 同时支持文件名辅助检测（当 data 包含文件名提示时）。
 */
export function detectFormat(data: string, fileName?: string): DataFormat {
  const trimmed = data.trim();
  if (!trimmed) return 'unknown';

  // ─── 文件名辅助检测 ───────────────────────────────
  if (fileName) {
    const lower = fileName.toLowerCase();
    if (lower.includes('wishlist') || lower.includes('愿望单')) {
      return 'wishlist-json';
    }
    if (lower.includes('badge') || lower.includes('徽章')) {
      return trimmed.startsWith('{') || trimmed.startsWith('[') ? 'badge-json' : 'badge-csv';
    }
    if (lower.includes('license') || lower.includes('许可')) {
      return trimmed.startsWith('{') || trimmed.startsWith('[') ? 'license-json' : 'license-csv';
    }
    if (lower.includes('history') || lower.includes('消费') || lower.includes('steam_report')) {
      return trimmed.startsWith('{') || trimmed.startsWith('[') ? 'transaction-json' : 'transaction-csv';
    }
    if (lower.includes('playtime') || lower.includes('游玩时长')) {
      return trimmed.startsWith('{') || trimmed.startsWith('[') ? 'playtime-json' : 'playtime-csv';
    }
    if (lower.includes('steam_games') || lower.includes('extracted_games')) {
      return trimmed.startsWith('{') || trimmed.startsWith('[') ? 'game-json' : 'game-csv';
    }
  }

  // ─── JSON 格式检测 ────────────────────────────────
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const jsonResult = safeParseJSON(trimmed);
    if (jsonResult.success && jsonResult.data) {
      return detectJsonSubFormat(jsonResult.data);
    }
  }

  // ─── CSV 格式检测 ────────────────────────────────
  const firstLine = trimmed.replace(/^\uFEFF/, '').split('\n')[0].trim();

  // 游戏库 CSV
  if (/^\s*(appid|name_cn|name_en)/i.test(firstLine)) return 'game-csv';
  // 消费历史 CSV
  if (/日期/.test(firstLine) && /物品|操作类型/.test(firstLine)) return 'transaction-csv';
  // 许可 CSV
  if (/Date/i.test(firstLine) && /Name/i.test(firstLine)) return 'license-csv';
  if (/日期/.test(firstLine) && /名称/.test(firstLine)) return 'license-csv';
  // 游玩时长 CSV
  if (/AppID/i.test(firstLine) && /游玩时长|成就/i.test(firstLine)) return 'playtime-csv';
  // 徽章 CSV
  if (/游戏名称|badgeName|徽章名称/i.test(firstLine)) return 'badge-csv';

  // 通用 CSV fallback
  if (trimmed.includes(',') || trimmed.includes('\t')) {
    // 尝试 CSV 解析并基于列头判断
    const csvResult = coreParseCSV(trimmed, { skipEmptyLines: true });
    if (csvResult.rows.length > 0) {
      return detectCsvSubFormat(csvResult.headers);
    }
  }

  return 'unknown';
}

/** 基于 JSON 数据内容检测子格式 */
function detectJsonSubFormat(data: unknown): DataFormat {
  if (!data || typeof data !== 'object') return 'unknown';

  // Steam_Report 格式：{ account, history[], licenses[] }
  if (isSteamReportFormat(data)) return 'steam-report-json';

  // 对象格式：{ version, data[] } → 愿望单
  if (!Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if ('version' in obj && 'data' in obj && Array.isArray(obj.data)) {
      const first = obj.data[0];
      if (first && typeof first === 'object' && 'gameid' in (first as Record<string, unknown>)) {
        return 'wishlist-json';
      }
    }
    // { exportTime, totalBadges, badges[] } → 徽章
    if ('badges' in obj && Array.isArray(obj.badges)) {
      const first = obj.badges[0];
      if (first && typeof first === 'object' && 'badgeName' in (first as Record<string, unknown>)) {
        return 'badge-json';
      }
    }
    // { records: [] } → 游玩时长
    if ('records' in obj && Array.isArray(obj.records)) {
      const first = obj.records[0];
      if (first && typeof first === 'object' && 'appid' in (first as Record<string, unknown>)) {
        return 'playtime-json';
      }
    }
    // 玩家数据
    if ('steamId' in obj || 'steamid' in obj || 'response' in obj || 'player' in obj) {
      return 'player-json';
    }
    return 'unknown';
  }

  // 数组格式
  if (data.length === 0) return 'unknown';
  const first = data[0] as Record<string, unknown>;
  if (!first || typeof first !== 'object') return 'unknown';

  // Steam 云存档 → 收藏分组
  if (Array.isArray(data[0]) && data[0].length === 2) {
    const entry = data[0] as unknown[];
    if (
      typeof entry[0] === 'string' &&
      typeof entry[1] === 'object' &&
      entry[1] !== null &&
      'key' in (entry[1] as Record<string, unknown>) &&
      'value' in (entry[1] as Record<string, unknown>)
    ) {
      return 'collection-json';
    }
  }

  // 游玩时长
  if ('playtime_forever_minutes' in first || 'playtime_forever_hours' in first) return 'playtime-json';

  // 消费历史
  if ('item' in first && 'total' in first && ('action' in first || 'category' in first)) return 'transaction-json';

  // 许可记录
  if ('name' in first && 'category' in first && ('details' in first || 'date' in first)) return 'license-json';

  // 徽章
  if ('badgeName' in first && 'gameName' in first) return 'badge-json';

  // 游戏库 JSON
  if ('appid' in first && ('name_cn' in first || 'name_en' in first || 'rating' in first)) return 'game-json';
  if ('id' in first && ('n' in first || 'ne' in first)) return 'game-json';

  // 收藏分组（直接数组）
  if ('id' in first && 'name' in first && 'added' in first) return 'collection-json';

  return 'unknown';
}

/** 基于 CSV 列头检测子格式 */
function detectCsvSubFormat(headers: string[]): DataFormat {
  const set = new Set(headers.map((h) => h.trim()));
  // 游戏库 CSV
  if (set.has('appid') && (set.has('名称') || set.has('name_cn') || set.has('好评率'))) return 'game-csv';
  // 消费历史 CSV
  if ((set.has('日期') || set.has('Date')) && (set.has('物品') || set.has('Item'))) return 'transaction-csv';
  // 许可 CSV
  if (set.has('Date') && set.has('Name')) return 'license-csv';
  // 游玩时长 CSV
  if (set.has('AppID') && (set.has('名称') || set.has('总游玩时长(分钟)'))) return 'playtime-csv';
  // 徽章 CSV
  if (set.has('徽章名称') || set.has('badgeName') || (set.has('游戏名称') && set.has('等级'))) return 'badge-csv';
  return 'unknown';
}

// ═══════════════════════════════════════════════════════
// 2. CSV 解析器
// ═══════════════════════════════════════════════════════

/**
 * 解析 CSV 内容为对象数组
 *
 * 特性：
 * - 自动跳过 BOM 头（\uFEFF）
 * - 自动检测分隔符（逗号 / 制表符）
 * - 支持引号包裹、转义引号
 * - 跳过空行和注释行（# 开头）
 * - 自动补齐或截断列数不匹配的行
 */
export function parseCSV(content: string): Record<string, string>[] {
  const result = coreParseCSV(content, {
    skipBOM: true,
    skipEmptyLines: true,
    skipComments: true,
  });
  return result.rows;
}

// ═══════════════════════════════════════════════════════
// 3. 游戏数据解析
// ═══════════════════════════════════════════════════════

/**
 * 解析游戏数据为 GameRecord[]
 *
 * 支持的数据格式：
 * - Steam 游戏库 JSON（含 name_cn/name_en/region_prices）
 * - extracted_games.json 精简格式（含 id/n/ne/cp/lp）
 * - 游玩时长 JSON（含 playtime_forever_minutes）
 * - 游玩时长 CSV / 游戏库 CSV（parseCSV 的结果）
 *
 * @param data 已解析的原始数组（来自 JSON.parse 或 parseCSV）
 */
export function parseGameData(data: unknown[]): GameRecord[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const ts = now();
  const records: GameRecord[] = [];

  // 判断子格式
  const first = data[0] as Record<string, unknown>;
  if (!first || typeof first !== 'object') return [];

  // extracted_games.json 精简格式
  if ('id' in first && ('n' in first || 'ne' in first)) {
    for (const item of data) {
      const r = item as Record<string, unknown>;
      const appId = num(r.id);
      if (appId <= 0) continue;
      records.push({
        appId,
        name: { cn: str(r.n), en: str(r.ne || r.n) },
        pricing: {
          cnPrice: r.cp != null ? num(r.cp) : null,
          lowestPrice: r.lp != null ? num(r.lp) : null,
          lowestRegion: str(r.li),
          priceDiff: num(r.df),
          discount: str(r.d),
          regionPrices: buildRegionPrices(r.ap),
        },
        metadata: {
          rating: num(r.r),
          reviewCount: num(r.rc),
          coverUrl: str(r.c),
          storeUrl: `https://store.steampowered.com/app/${appId}`,
        },
        updatedAt: ts,
        source: 'import',
        playtime: r.playtime_forever_minutes != null ? num(r.playtime_forever_minutes) : undefined,
      });
    }
    return records;
  }

  // 标准游戏库 JSON
  if ('appid' in first && ('name_cn' in first || 'name_en' in first)) {
    for (const item of data) {
      const r = item as Record<string, unknown>;
      const appId = num(r.appid);
      if (appId <= 0) continue;
      records.push({
        appId,
        name: { cn: str(r.name_cn), en: str(r.name_en) },
        pricing: {
          cnPrice: r.cn_price != null ? num(r.cn_price) : null,
          lowestPrice: r.lowest_price != null ? num(r.lowest_price) : null,
          lowestRegion: str(r.lowest_region),
          priceDiff: num(r.price_diff),
          discount: str(r.discount),
          regionPrices: buildRegionPrices(r.region_prices),
        },
        metadata: {
          rating: num(r.rating),
          reviewCount: num(r.review_count),
          coverUrl: str(r.cover_image),
          storeUrl: str(r.steam_url) || `https://store.steampowered.com/app/${appId}`,
        },
        updatedAt: ts,
        source: 'import',
        playtime: r.playtime_forever_minutes != null ? num(r.playtime_forever_minutes) : undefined,
      });
    }
    return records;
  }

  // 游玩时长 JSON
  if ('playtime_forever_minutes' in first || 'playtime_forever_hours' in first || ('appid' in first && 'name' in first)) {
    for (const item of data) {
      const r = item as Record<string, unknown>;
      const appId = num(r.appid);
      if (appId <= 0) continue;
      const foreverMinutes = num(r.playtime_forever_minutes);
      records.push({
        appId,
        name: { cn: str(r.name), en: str(r.name) },
        pricing: { cnPrice: null, lowestPrice: null, lowestRegion: '', priceDiff: 0, discount: '', regionPrices: {} },
        metadata: {
          rating: 0,
          reviewCount: 0,
          coverUrl: str(r.header_image_url) || `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
          storeUrl: str(r.store_url) || `https://store.steampowered.com/app/${appId}`,
        },
        updatedAt: ts,
        source: 'import',
        playtime: foreverMinutes,
        achievements: num(r.achievement_total) > 0
          ? { total: num(r.achievement_total), unlocked: num(r.achievement_unlocked), percentage: num(r.achievement_percent) }
          : undefined,
      });
    }
    return records;
  }

  // 游戏库 CSV（parseCSV 的结果，所有值为字符串）
  if ('appid' in first) {
    for (const item of data) {
      const r = item as Record<string, string>;
      const appId = num(r.appid || r.AppID || r.id);
      if (appId <= 0) continue;

      // 提取区域价格
      const regionPrices: Record<string, { code: string; price_cny: number | null; original: string }> = {};
      for (const [key, value] of Object.entries(r)) {
        const match = key.match(/^(.+?)_价格\(CNY\)$/);
        if (match && value) {
          const price = parseFloat(value);
          regionPrices[match[1]] = { code: match[1], price_cny: isNaN(price) ? null : price, original: value };
        }
      }

      records.push({
        appId,
        name: { cn: str(r['名称'] || r.name_cn || r.name), en: str(r.name_en || r['英文名']) },
        pricing: {
          cnPrice: r['国区价格'] || r.cn_price ? num(r['国区价格'] || r.cn_price) : null,
          lowestPrice: r['史低价'] || r.lowest_price ? num(r['史低价'] || r.lowest_price) : null,
          lowestRegion: str(r['最低区域'] || r.lowest_region),
          priceDiff: num(r['价差'] || r.price_diff),
          discount: str(r['折扣'] || r.discount),
          regionPrices,
        },
        metadata: {
          rating: num(r['好评率'] || r.rating),
          reviewCount: num(r['评论数'] || r.review_count),
          coverUrl: str(r['封面图'] || r.cover_image || r.header_image_url),
          storeUrl: str(r.steam_url || r['STEAM商品页']) || `https://store.steampowered.com/app/${appId}`,
        },
        updatedAt: ts,
        source: 'import',
      });
    }
    return records;
  }

  return records;
}

/** 构建区域价格对象（处理多种输入格式） */
function buildRegionPrices(raw: unknown): Record<string, { code: string; price_cny: number | null; original: string }> {
  const result: Record<string, { code: string; price_cny: number | null; original: string }> = {};
  if (!raw || typeof raw !== 'object') return result;

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (entry && typeof entry === 'object') {
        const e = entry as Record<string, unknown>;
        const code = str(e.code);
        if (code) {
          result[code] = { code, price_cny: e.price_cny != null ? num(e.price_cny) : null, original: str(e.original) };
        }
      }
    }
  } else {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (value && typeof value === 'object') {
        const v = value as Record<string, unknown>;
        result[key] = { code: str(v.code) || key, price_cny: v.price_cny != null ? num(v.price_cny) : null, original: str(v.original) };
      }
    }
  }

  return result;
}

// ═══════════════════════════════════════════════════════
// 4. 消费记录解析
// ═══════════════════════════════════════════════════════

/**
 * 解析消费记录为 TransactionRecord[]
 *
 * 支持：
 * - Steam 消费历史 JSON（数组格式）
 * - Steam_Report 格式（{ history[], licenses[] }）
 * - 消费历史 CSV（parseCSV 的结果）
 *
 * 分类识别：商店购买 / 游戏内 / 市场 / 钱包 / 退款
 * 金额和货币自动解析
 *
 * @param data 已解析的原始数组
 */
export function parseTransactionData(data: unknown[]): TransactionRecord[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const ts = now();
  const records: TransactionRecord[] = [];

  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;

    const date = str(r.date || r['日期'] || r.Date);
    const itemName = str(r.item || r['物品'] || r.Item);
    if (!date || !itemName) continue;

    const rawAction = str(r.action || r['操作类型'] || r.Action || r.type || r.Type);
    const action = normalizeAction(rawAction);
    const category = normalizeTransactionCategory(action) || str(r.category || r['分类'] || r.Category);

    const total = str(r.total || r['总金额'] || r.Total);
    const walletChange = str(r.wallet_change || r.walletChange || r.WalletChange || r['钱包变更'] || r['钱包变动']);
    const currency = extractCurrency(total) || extractCurrency(walletChange);

    const payments = extractPayments(r);

    const uid = makeTransactionUid({ date, item: itemName, total });

    records.push({
      date,
      item: itemName,
      action,
      category,
      total,
      walletChange,
      payments,
      currency: currency || undefined,
      splitInfo: r.split_info && typeof r.split_info === 'object'
        ? r.split_info as TransactionRecord['splitInfo']
        : undefined,
      uid,
      updatedAt: ts,
      source: 'import',
    });
  }

  return records;
}

/** 归一化交易操作类型 */
function normalizeAction(action: string): string {
  if (!action) return '其他';
  // 移除数量前缀，如 "3 市场交易"
  const cleaned = action.replace(/^\d+\s+/, '').trim();
  const map: Record<string, string> = {
    购买: '购买',
    礼物购买: '礼物购买',
    退款: '退款',
    游戏内购买: '游戏内购买',
    市场交易: '市场交易',
    钱包充值: '钱包充值',
    卖出: '市场交易',
    买入: '购买',
    送礼: '礼物购买',
    转换: '其他',
  };
  return map[cleaned] || cleaned;
}

/** 归一化交易分类 */
function normalizeTransactionCategory(action: string): string {
  return ACTION_TO_CATEGORY[action] || 'other';
}

/** 提取支付方式 */
function extractPayments(r: Record<string, unknown>): Array<{ method: string; amount: string }> {
  // 优先使用结构化 payments 数组
  if (Array.isArray(r.payments)) {
    return (r.payments as Array<Record<string, unknown>>)
      .map((p) => ({ method: str(p.method), amount: str(p.amount) }))
      .filter((p) => p.method || p.amount);
  }

  // 尝试编号格式：支付方式1, 支付金额1, ...
  const payments: Array<{ method: string; amount: string }> = [];
  for (let i = 1; i <= 5; i++) {
    const method = str(r[`支付方式${i}`] || r[`Payment Method ${i}`]);
    const amount = str(r[`支付金额${i}`] || r[`Payment Amount ${i}`]);
    if (method || amount) payments.push({ method, amount });
  }
  if (payments.length > 0) return payments;

  // 单字段支付方式
  const paymentStr = str(r.payment || r['支付方式'] || r.Payment);
  if (!paymentStr) return [];

  return parsePaymentString(paymentStr);
}

/** 解析支付方式字符串 */
function parsePaymentString(text: string): Array<{ method: string; amount: string }> {
  const payments: Array<{ method: string; amount: string }> = [];
  const parts = text.split('+').map((s) => s.trim());
  for (const part of parts) {
    const match = part.match(/^(.+?)\s+([¥$€£₩₽₴₸₺₹R$₫₪]?\s*[\d,.]+[A-Z]?)$/);
    if (match) {
      payments.push({ method: match[1].trim(), amount: match[2].trim() });
    } else {
      payments.push({ method: part, amount: '' });
    }
  }
  return payments;
}

/** 从金额字符串提取货币代码 */
function extractCurrency(text: string): string | null {
  if (!text) return null;
  const isoMatch = text.match(/^([A-Z]{3})\s/);
  if (isoMatch) return isoMatch[1];

  const symbolMap: Record<string, string> = {
    '¥': 'CNY', '$': 'USD', '€': 'EUR', '£': 'GBP', '₩': 'KRW',
    '₽': 'RUB', '₴': 'UAH', '₸': 'KZT', '₺': 'TRY', '₹': 'INR',
    'R$': 'BRL', '₫': 'VND', '₪': 'ILS',
  };
  for (const [symbol, code] of Object.entries(symbolMap)) {
    if (text.includes(symbol)) return code;
  }
  return null;
}

// ═══════════════════════════════════════════════════════
// 5. 许可证数据解析
// ═══════════════════════════════════════════════════════

/**
 * 解析许可证数据为 LicenseRecord[]
 *
 * 支持：
 * - Steam 许可证 JSON（数组格式）
 * - Steam_Report 格式（{ licenses[] }）
 * - CSV 格式（parseCSV 的结果）
 *
 * @param data 已解析的原始数组
 */
export function parseLicenseData(data: unknown[]): LicenseRecord[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const ts = now();
  const records: LicenseRecord[] = [];

  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;

    const date = str(r.date || r['日期'] || r.Date);
    const name = str(r.name || r.Name || r['物品'] || r.item || r['名称']);
    if (!date || !name) continue;

    const rawCategory = str(r.category || r.Category || r['分类'] || r.categoryLabel || r.CategoryLabel || r.method);
    const category = LICENSE_CATEGORY_MAP[rawCategory] || rawCategory || 'other';
    const categoryLabel = LICENSE_CATEGORY_LABEL_MAP[category] || rawCategory || '其他';
    const details = str(r.details || r.Details || r['详情']);

    const uid = makeLicenseUid({ date, name });

    records.push({
      uid,
      date,
      name,
      category,
      categoryLabel,
      details,
      updatedAt: ts,
      source: 'import',
    });
  }

  return records;
}

// ═══════════════════════════════════════════════════════
// 6. 玩家数据解析
// ═══════════════════════════════════════════════════════

/**
 * 解析玩家数据
 *
 * 支持：
 * - Steam API 导出格式（{ response: { players: [...] } }）
 * - 缓存数据格式（直接 player 对象）
 * - 简化格式（{ steamId, nickname, ... }）
 */
export function parsePlayerData(data: unknown): PlayerData {
  if (!data || typeof data !== 'object') {
    return { steamId: '', nickname: '' };
  }

  const obj = data as Record<string, unknown>;

  // Steam Web API 格式：{ response: { players: [...] } }
  if (obj.response && typeof obj.response === 'object') {
    const response = obj.response as Record<string, unknown>;
    const players = response.players;
    if (Array.isArray(players) && players.length > 0) {
      return extractPlayerFromSteamApi(players[0] as Record<string, unknown>);
    }
  }

  // SteamAPI.io / 缓存格式：{ player: { ... } }
  if (obj.player && typeof obj.player === 'object') {
    return extractPlayerFromSteamApi(obj.player as Record<string, unknown>);
  }

  // 直接 Steam API player 对象
  if ('steamid' in obj || 'steamId' in obj) {
    return extractPlayerFromSteamApi(obj);
  }

  // 简化格式
  return {
    steamId: str(obj.steamId || obj.steamid || obj.id),
    nickname: str(obj.nickname || obj.personaName || obj.personaname || obj.name),
    avatarUrl: str(obj.avatarUrl || obj.avatar || obj.avatarfull || obj.avatarmedium),
    profileUrl: str(obj.profileUrl || obj.profileurl),
    gameCount: obj.gameCount != null ? num(obj.gameCount) : undefined,
    friendCount: obj.friendCount != null ? num(obj.friendCount) : undefined,
    country: str(obj.country || obj.loccountrycode) || undefined,
    level: obj.level != null ? num(obj.level) : undefined,
    raw: data,
  };
}

/** 从 Steam Web API player 对象提取玩家数据 */
function extractPlayerFromSteamApi(player: Record<string, unknown>): PlayerData {
  return {
    steamId: str(player.steamid || player.steamId),
    nickname: str(player.personaname || player.nickname),
    avatarUrl: str(player.avatarfull || player.avatarmedium || player.avatar),
    profileUrl: str(player.profileurl || player.profileUrl),
    country: str(player.loccountrycode || player.country) || undefined,
    raw: player,
  };
}

// ═══════════════════════════════════════════════════════
// 7. 勋章数据解析
// ═══════════════════════════════════════════════════════

/**
 * 解析勋章数据为 BadgeRecord[]
 *
 * 支持：
 * - JSON 格式（{ badges: [] } 或直接数组）
 * - CSV 格式（parseCSV 的结果）
 *
 * 勋章等级、经验值、卡牌进度、剩余掉落自动解析
 *
 * @param data 已解析的原始数组
 */
export function parseBadgeData(data: unknown[]): BadgeRecord[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const ts = now();
  const records: BadgeRecord[] = [];

  // 判断是 JSON 还是 CSV 来源
  const first = data[0] as Record<string, unknown>;
  const isCsvStyle = first && typeof first === 'object' && Object.values(first).every((v) => typeof v === 'string');

  if (isCsvStyle) {
    // CSV 来源：值全为字符串
    for (const item of data) {
      const r = item as Record<string, string>;
      const gameName = str(r['游戏名称'] || r.gameName);
      const badgeName = str(r['徽章名称'] || r.badgeName);
      if (!gameName && !badgeName) continue;

      const url = str(r['链接'] || r.url);
      const level = num(r['等级'] || r.level, 1);
      const uid = makeBadgeUid({ gameName, badgeName, level });

      records.push({
        uid,
        gameName,
        badgeName,
        level,
        xp: num(r['经验值'] || r.xp),
        progress: num(r['进度(%)'] || r.progress),
        collected: num(r['已收集卡牌'] || r.collected),
        total: num(r['总卡牌'] || r.total),
        drops: num(r['剩余掉落'] || r.drops),
        playtime: str(r['游玩时间'] || r.playtime),
        unlockTime: str(r['解锁时间'] || r.unlockTime),
        url,
        isCompleted: str(r['已完成'] || r.isCompleted) === '是' || str(r['已完成'] || r.isCompleted) === 'true' || str(r['已完成'] || r.isCompleted) === '1',
        appId: extractAppIdFromBadgeUrl(url),
        updatedAt: ts,
        source: 'import',
      });
    }
  } else {
    // JSON 来源
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const gameName = str(r.gameName);
      const badgeName = str(r.badgeName);
      if (!gameName && !badgeName) continue;

      const url = str(r.url);
      const level = num(r.level, 1);
      const uid = makeBadgeUid({ gameName, badgeName, level });

      records.push({
        uid,
        gameName,
        badgeName,
        level,
        xp: num(r.xp),
        progress: num(r.progress),
        collected: num(r.collected),
        total: num(r.total),
        drops: num(r.drops),
        playtime: str(r.playtime),
        unlockTime: str(r.unlockTime),
        url,
        isCompleted: !!r.isCompleted,
        appId: extractAppIdFromBadgeUrl(url),
        updatedAt: ts,
        source: 'import',
      });
    }
  }

  return records;
}

/** 从 Steam 徽章页 URL 提取 App ID */
function extractAppIdFromBadgeUrl(url: string): number | null {
  if (!url) return null;
  const match = url.match(/gamecards\/(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

// ═══════════════════════════════════════════════════════
// 8. 收藏分组解析
// ═══════════════════════════════════════════════════════

/**
 * 解析收藏分组数据为 CollectionRecord[]
 *
 * 支持：
 * - Steam 云存档格式（二维数组 [[key, { key, value }], ...]）
 * - 简化格式（{ id, name, gameIds / added }）
 *
 * @param data 已解析的原始数组
 */
export function parseCollectionData(data: unknown[]): CollectionRecord[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const ts = now();
  const records: CollectionRecord[] = [];

  // 检测是否为云存档格式
  const first = data[0];
  if (
    Array.isArray(first) &&
    first.length === 2 &&
    typeof first[0] === 'string' &&
    typeof first[1] === 'object' &&
    first[1] !== null &&
    'key' in (first[1] as Record<string, unknown>)
  ) {
    // 云存档格式
    return parseCloudStorageCollections(data as unknown[][], ts);
  }

  // 简化格式
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;

    const id = str(r.id);
    const name = str(r.name);
    if (!id || !name) continue;

    let gameIds: number[] = [];
    if (Array.isArray(r.gameIds)) {
      gameIds = r.gameIds.map((g) => num(g)).filter((g) => g > 0);
    } else if (Array.isArray(r.added)) {
      gameIds = r.added.map((g) => num(g)).filter((g) => g > 0);
    }

    records.push({
      id,
      name,
      description: str(r.description) || undefined,
      createdAt: r.createdAt != null ? num(r.createdAt) : ts,
      updatedAt: ts,
      gameIds,
    });
  }

  return records;
}

/** 解析 Steam 云存档格式的收藏分组 */
function parseCloudStorageCollections(data: unknown[][], ts: number): CollectionRecord[] {
  const records: CollectionRecord[] = [];

  for (const entry of data) {
    if (!Array.isArray(entry) || entry.length < 2) continue;

    const key = entry[0] as string;
    const storageItem = entry[1] as CloudStorageEntry;

    // 只处理 user-collections.* 前缀
    if (!key || !key.startsWith('user-collections.')) continue;

    const storageKey = key.replace('user-collections.', '');

    try {
      const rawValue = storageItem.value ?? '{}';
      const parsed: unknown = JSON.parse(rawValue);

      if (typeof parsed === 'object' && parsed !== null) {
        const cv = parsed as CloudCollectionValue;
        const collectionName = cv.name || storageKey;
        const gameIds: number[] = Array.isArray(cv.added)
          ? cv.added.map((g) => num(g)).filter((g) => g > 0)
          : [];

        records.push({
          id: storageKey,
          name: collectionName,
          createdAt: ts,
          updatedAt: ts,
          gameIds,
        });
      }
    } catch {
      // JSON 解析失败，使用 key 作为名称
      records.push({
        id: storageKey,
        name: storageKey,
        createdAt: ts,
        updatedAt: ts,
        gameIds: [],
      });
    }
  }

  return records;
}

// ═══════════════════════════════════════════════════════
// 9. 游玩时长解析
// ═══════════════════════════════════════════════════════

/**
 * 解析游玩时长数据为 PlaytimeRecord[]
 *
 * 支持 JSON 和 CSV 格式
 *
 * @param data 已解析的原始数组
 */
export function parsePlaytimeData(data: unknown[]): PlaytimeRecord[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const ts = now();
  const records: PlaytimeRecord[] = [];

  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;

    const appId = num(r.appid || r.AppID || r.appId);
    if (appId <= 0) continue;

    const foreverMinutes = num(r.playtime_forever_minutes || r['总游玩时长(分钟)']);
    const foreverHours = num(r.playtime_forever_hours || r['总游玩时长(小时)']) || foreverMinutes / 60;
    const twoWeeksMinutes = num(r.playtime_2weeks_minutes || r['最近两周(分钟)']);
    const twoWeeksHours = num(r.playtime_2weeks_hours || r['最近两周(小时)']) || twoWeeksMinutes / 60;

    const lastPlayedRaw = r.last_played_timestamp || r['最后运行时间戳'] || r['最后游玩'] || r.last_played;
    const lastPlayedTs = parseLastPlayed(lastPlayedRaw);
    const lastPlayedDate = lastPlayedTs ? new Date(lastPlayedTs * 1000).toISOString().split('T')[0] : null;

    records.push({
      appId,
      name: str(r.name || r['名称']),
      foreverMinutes,
      foreverHours,
      twoWeeksMinutes,
      twoWeeksHours,
      lastPlayedTimestamp: lastPlayedTs,
      lastPlayedDate,
      recordDate: new Date().toISOString().split('T')[0],
      updatedAt: ts,
      source: 'import',
    });
  }

  return records;
}

/** 解析最后游玩时间 */
function parseLastPlayed(raw: unknown): number | null {
  if (!raw) return null;
  if (typeof raw === 'number' && raw > 0) return raw;
  if (typeof raw === 'string') {
    const n = parseInt(raw, 10);
    if (!isNaN(n) && n >= 1000000000) return n;
    const d = new Date(raw);
    if (!isNaN(d.getTime())) return Math.floor(d.getTime() / 1000);
  }
  return null;
}

// ═══════════════════════════════════════════════════════
// 10. 愿望单解析
// ═══════════════════════════════════════════════════════

/**
 * 解析愿望单数据为 WishlistRecord[]
 *
 * FIX-2026-07-18: 重构为委托 @steam/data-core 的 parseWishlistData。
 * - 自动识别 v2.1 smallfork 导出格式（{ exportTime, totalCount, items[] }）
 *   与旧版格式（{ version, data[] } 或直接数组）
 * - 透传新格式字段：onSale / isFree / isEarlyAccess / isComingSoon /
 *   type / typeName / tags / tagObjects / reviewScore / formattedPrice /
 *   formattedOrigPrice / addedTimestamp / platforms
 *
 * @param data 字符串内容（推荐），或已解析的 JS 对象/数组（向后兼容）
 */
export function parseWishlistData(data: unknown): WishlistRecord[] {
  const ts = now();

  // 调用方可能传入字符串或已 JSON.parse 的对象/数组
  let content: string;
  if (typeof data === 'string') {
    content = data;
  } else if (data == null) {
    return [];
  } else {
    // FIX-2026-07-18: 已解析对象统一序列化后交给 core，避免重复实现格式识别逻辑。
    // core 的 parseWishlistData 内部会自动识别 v2.1 smallfork 与旧版格式。
    try {
      content = JSON.stringify(data);
    } catch {
      return [];
    }
  }

  // 委托给 core：内部自动识别 v2.1 smallfork 与旧版格式
  const coreResult = coreParseWishlistData(content);
  if (!coreResult.success || coreResult.data.length === 0) return [];

  // FIX-2026-07-18: 映射 UnifiedWishlist → WishlistRecord，透传所有新格式字段
  return coreResult.data.map((u) => mapUnifiedToWishlistRecord(u, ts));
}

// ═══════════════════════════════════════════════════════
// 11. 高级导入入口
// ═══════════════════════════════════════════════════════

/**
 * 一站式数据导入
 *
 * 从原始字符串内容自动检测格式、解析、标准化，返回 ImportResult。
 */
export function importData(content: string, fileName?: string): ImportResult {
  const format = detectFormat(content, fileName);
  const errors: string[] = [];
  const warnings: string[] = [];

  if (format === 'unknown') {
    return { success: false, format, count: 0, errors: ['无法识别数据格式'], warnings, data: null };
  }

  try {
    switch (format) {
      case 'game-csv':
      case 'game-json': {
        const coreResult = coreParseGameData(content, fileName);
        const records = convertCoreGamesToRecords(coreResult.data);
        return {
          success: coreResult.success,
          format,
          count: records.length,
          errors: [...errors, ...coreResult.errors],
          warnings: [...warnings, ...coreResult.warnings],
          data: records,
        };
      }

      case 'transaction-csv':
      case 'transaction-json': {
        const coreResult = coreParseTransactionData(content, fileName);
        const records = normalizeTransactions(coreResult.data);
        return {
          success: coreResult.success,
          format,
          count: records.length,
          errors: [...errors, ...coreResult.errors],
          warnings: [...warnings, ...coreResult.warnings],
          data: records,
        };
      }

      case 'license-csv':
      case 'license-json': {
        const coreResult = coreParseLicenseData(content, fileName);
        const records = normalizeLicenses(coreResult.data);
        return {
          success: coreResult.success,
          format,
          count: records.length,
          errors: [...errors, ...coreResult.errors],
          warnings: [...warnings, ...coreResult.warnings],
          data: records,
        };
      }

      case 'playtime-csv':
      case 'playtime-json': {
        const coreResult = coreParsePlaytimeData(content, fileName);
        const records = normalizePlaytimes(coreResult.data);
        return {
          success: coreResult.success,
          format,
          count: records.length,
          errors: [...errors, ...coreResult.errors],
          warnings: [...warnings, ...coreResult.warnings],
          data: records,
        };
      }

      case 'wishlist-json': {
        // FIX-2026-07-18: coreParseWishlistData 已支持 v2.1 smallfork 新格式与旧版格式，
        // normalizeWishlists 通过 spread 透传所有新字段（onSale/isFree/isEarlyAccess/
        // isComingSoon/type/typeName/tags/reviewScore/formattedPrice/formattedOrigPrice 等）。
        const coreResult = coreParseWishlistData(content, fileName);
        const records = normalizeWishlists(coreResult.data);
        return {
          success: coreResult.success,
          format,
          count: records.length,
          errors: [...errors, ...coreResult.errors],
          warnings: [...warnings, ...coreResult.warnings],
          data: records,
        };
      }

      case 'badge-json':
      case 'badge-csv': {
        const coreResult = coreParseBadgeData(content, fileName);
        const records = normalizeBadges(coreResult.data);
        return {
          success: coreResult.success,
          format,
          count: records.length,
          errors: [...errors, ...coreResult.errors],
          warnings: [...warnings, ...coreResult.warnings],
          data: records,
        };
      }

      case 'steam-report-json': {
        const report = parseSteamReport(content);
        const transactions = normalizeTransactions(report.histories);
        const licenses = normalizeLicenses(report.licenses);
        return {
          success: transactions.length > 0 || licenses.length > 0,
          format,
          count: transactions.length + licenses.length,
          errors,
          warnings,
          data: { transactions, licenses },
        };
      }

      case 'collection-json': {
        const jsonResult = safeParseJSON<unknown[]>(content);
        if (!jsonResult.success || !jsonResult.data) {
          return { success: false, format, count: 0, errors: ['JSON 解析失败'], warnings, data: [] };
        }
        const records = parseCollectionData(jsonResult.data);
        return {
          success: records.length > 0,
          format,
          count: records.length,
          errors,
          warnings,
          data: records,
        };
      }

      case 'player-json': {
        const jsonResult = safeParseJSON<unknown>(content);
        if (!jsonResult.success || !jsonResult.data) {
          return { success: false, format, count: 0, errors: ['JSON 解析失败'], warnings, data: null };
        }
        const player = parsePlayerData(jsonResult.data);
        return {
          success: !!player.steamId,
          format,
          count: player.steamId ? 1 : 0,
          errors,
          warnings,
          data: player,
        };
      }

      default:
        return { success: false, format: 'unknown', count: 0, errors: ['未实现的格式'], warnings, data: null };
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return { success: false, format, count: 0, errors, warnings, data: null };
  }
}

// ═══════════════════════════════════════════════════════
// 内部标准化辅助函数
// ═══════════════════════════════════════════════════════

/** 将 data-core UnifiedGame[] 转换为 GameRecord[] */
function convertCoreGamesToRecords(games: UnifiedGame[]): GameRecord[] {
  const ts = now();
  return games.map((g) => {
    const playtime = g.extensions?.playtime;
    const achievements = g.extensions?.achievements;
    return {
      ...g,
      appId: g.appId,
      updatedAt: ts,
      source: 'import' as const,
      playtime: playtime?.foreverMinutes,
      rating: g.metadata.rating,
      type: g.metadata.type,
      genres: g.metadata.genres,
      publisher: g.metadata.publishers?.[0],
      lastPlayed: playtime?.lastPlayedTimestamp
        ? new Date(playtime.lastPlayedTimestamp * 1000).toISOString()
        : undefined,
      achievements: achievements
        ? { total: achievements.total, unlocked: achievements.unlocked, percentage: achievements.percentage }
        : undefined,
    };
  });
}

/** 将 data-core UnifiedTransaction[] 转换为 TransactionRecord[] */
function normalizeTransactions(transactions: UnifiedTransaction[]): TransactionRecord[] {
  const ts = now();
  return transactions.map((t) => ({
    ...t,
    uid: makeTransactionUid(t),
    updatedAt: ts,
    source: 'import' as const,
  }));
}

/** 将 data-core UnifiedLicense[] 转换为 LicenseRecord[] */
function normalizeLicenses(licenses: UnifiedLicense[]): LicenseRecord[] {
  const ts = now();
  return licenses.map((l) => ({
    ...l,
    uid: makeLicenseUid(l),
    updatedAt: ts,
    source: 'import' as const,
  }));
}

/** 将 data-core UnifiedPlaytime[] 转换为 PlaytimeRecord[] */
function normalizePlaytimes(playtimes: UnifiedPlaytime[]): PlaytimeRecord[] {
  const ts = now();
  return playtimes.map((p) => ({
    ...p,
    updatedAt: ts,
    source: 'import' as const,
  }));
}

/**
 * 将 data-core UnifiedWishlist 映射为 WishlistRecord（显式透传 v2.1 新字段）
 *
 * FIX-2026-07-18: WishlistRecord extends UnifiedWishlist，因此所有新字段通过
 * spread 自动继承。此处显式列出 v2.1 新格式字段以便代码审查与未来字段演进追溯：
 * - onSale / isFree / isEarlyAccess / isComingSoon
 * - type / typeName
 * - tags / tagObjects
 * - reviewScore / formattedPrice / formattedOrigPrice
 * - addedTimestamp / platforms
 */
function mapUnifiedToWishlistRecord(u: UnifiedWishlist, ts: number): WishlistRecord {
  return {
    ...u,
    appId: u.appId,
    name: u.name,
    // ── 时间相关 ──
    addedDate: u.addedDate,
    addedTimestamp: u.addedTimestamp,
    releaseDate: u.releaseDate,
    // ── 价格相关 ──
    currentPrice: u.currentPrice,
    currentDiscount: u.currentDiscount,
    originalPrice: u.originalPrice,
    formattedPrice: u.formattedPrice,
    formattedOrigPrice: u.formattedOrigPrice,
    onSale: u.onSale,
    // ── 评测相关 ──
    reviewsCount: u.reviewsCount,
    reviewsPositivePercent: u.reviewsPositivePercent,
    reviewScore: u.reviewScore,
    // ── 分类与状态 ──
    priority: u.priority,
    isInLibrary: u.isInLibrary,
    type: u.type,
    typeName: u.typeName,
    isFree: u.isFree,
    isEarlyAccess: u.isEarlyAccess,
    isComingSoon: u.isComingSoon,
    // ── 标签与链接 ──
    url: u.url,
    note: u.note,
    tags: u.tags,
    tagObjects: u.tagObjects,
    platforms: u.platforms,
    // ── 持久化字段 ──
    updatedAt: ts,
    source: 'import' as const,
  };
}

/**
 * 将 data-core UnifiedWishlist[] 转换为 WishlistRecord[]
 *
 * FIX-2026-07-18: WishlistRecord extends UnifiedWishlist，`...w` spread 会自动透传
 * v2.1 新格式字段（onSale / isFree / isEarlyAccess / isComingSoon / type / typeName /
 * tags / tagObjects / reviewScore / formattedPrice / formattedOrigPrice /
 * addedTimestamp / platforms）。与 mapUnifiedToWishlistRecord 行为一致，此处保留
 * 简洁版用于 importData 批量路径。
 */
function normalizeWishlists(wishlists: UnifiedWishlist[]): WishlistRecord[] {
  const ts = now();
  return wishlists.map((w) => ({
    ...w,
    updatedAt: ts,
    source: 'import' as const,
  }));
}

/** 将 data-core UnifiedBadge[] 转换为 BadgeRecord[] */
function normalizeBadges(badges: UnifiedBadge[]): BadgeRecord[] {
  const ts = now();
  return badges.map((b) => ({
    ...b,
    uid: makeBadgeUid(b),
    updatedAt: ts,
    source: 'import' as const,
  }));
}
