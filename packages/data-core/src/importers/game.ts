/**
 * 统一游戏库导入器
 * 支持 CSV、JSON、extracted_games.json 等多种格式
 */

import type { UnifiedGame, RegionPrice, SteamGameJSONItem, ExtractedGameItem, GameLibraryItem } from '../types/game.js';
import type { ParseResult, ParseOptions } from '../types/common.js';
// 修正：isExtractedGamesFormat/isStandardGameJSON 实际定义在 detector.js，
// 原 import 自 json.js 会导致编译失败；后续新版 data-core 将内置此修正。
import { parseCSV, isSteamGameCSV, isGameLibraryCSV } from '../parsers/csv.js';
import { safeParseJSON } from '../parsers/json.js';
import { isExtractedGamesFormat, isStandardGameJSON, isGameLibraryJSON } from '../parsers/detector.js';
import { detectDataFormatAndType } from '../parsers/detector.js';

/** 游戏导入器选项 */
export interface GameImportOptions extends ParseOptions {
  /** 是否包含区域价格 */
  includeRegionPrices?: boolean;
  /** 是否包含扩展数据 */
  includeExtensions?: boolean;
}

/**
 * 从 Steam JSON 格式转换为统一游戏类型
 */
function convertSteamJSONItem(item: SteamGameJSONItem): UnifiedGame {
  if (!item.appid || item.appid <= 0) throw new Error('无效的 AppID');

  const regionPrices: Record<string, RegionPrice> = {};

  if (item.region_prices) {
    for (const [code, price] of Object.entries(item.region_prices)) {
      regionPrices[code] = {
        code: price.code || code,
        price_cny: price.price_cny,
        original: price.original || '',
      };
    }
  }

  return {
    appId: item.appid,
    name: {
      cn: item.name_cn,
      en: item.name_en,
    },
    pricing: {
      cnPrice: item.cn_price ?? null,
      lowestPrice: item.lowest_price ?? null,
      lowestRegion: item.lowest_region || '',
      priceDiff: item.price_diff ?? 0,
      discount: item.discount || '',
      regionPrices,
    },
    metadata: {
      rating: item.rating ?? 0,
      reviewCount: item.review_count ?? 0,
      coverUrl: item.cover_image || '',
      storeUrl: item.steam_url || `https://store.steampowered.com/app/${item.appid}`,
    },
  };
}

/**
 * 从 extracted_games.json 精简格式转换为统一游戏类型
 */
function convertExtractedGameItem(item: ExtractedGameItem): UnifiedGame {
  if (!item.id || item.id <= 0) throw new Error('无效的 AppID');

  const regionPrices: Record<string, RegionPrice> = {};

  if (item.ap) {
    for (const price of item.ap) {
      regionPrices[price.code] = {
        code: price.code,
        price_cny: price.price_cny,
        original: price.original || '',
      };
    }
  }

  // 从索引推断最低区域
  const lowestRegion = item.li === -1 ? 'CN' : (item.li !== undefined ? `Region_${item.li}` : '');

  return {
    appId: item.id,
    name: {
      cn: item.n,
      en: item.ne,
    },
    pricing: {
      cnPrice: item.cp ?? null,
      lowestPrice: item.lp ?? null,
      lowestRegion,
      priceDiff: item.df ?? 0,
      discount: item.d || '',
      regionPrices,
    },
    metadata: {
      rating: item.r ?? 0,
      reviewCount: item.rc ?? 0,
      coverUrl: item.c || '',
      storeUrl: `https://store.steampowered.com/app/${item.id}`,
    },
  };
}

/**
 * 从 CSV 行转换为统一游戏类型
 */
function convertCSVRow(row: Record<string, string>): UnifiedGame | null {
  const appidStr = row['appid'] || row['AppID'] || row['id'];
  if (!appidStr) return null;

  const appId = parseInt(appidStr, 10);
  if (isNaN(appId) || appId <= 0) return null;

  // 提取区域价格
  const regionPrices: Record<string, RegionPrice> = {};
  for (const [key, value] of Object.entries(row)) {
    const match = key.match(/^(.+?)_价格\(CNY\)$/);
    if (match && value) {
      const regionName = match[1];
      const price = parseFloat(value);
      if (!isNaN(price)) {
        regionPrices[regionName] = {
          code: regionName,
          price_cny: price,
          original: value,
        };
      }
    }
  }

  // 解析数值字段
  const parseNum = (val: string | undefined): number | null => {
    if (!val) return null;
    const num = parseFloat(val.replace(/[¥$,]/g, ''));
    return isNaN(num) ? null : num;
  };

  return {
    appId,
    name: {
      cn: row['名称'] || row['游戏名'] || row['name_cn'] || row['name'],
      en: row['name_en'] || row['英文名'],
    },
    pricing: {
      cnPrice: parseNum(row['国区价格'] || row['中国(CNY)'] || row['cn_price']),
      lowestPrice: parseNum(row['史低价'] || row['最低价'] || row['lowest_price']),
      lowestRegion: row['最低区域'] || row['最低价区'] || row['lowest_region'] || '',
      priceDiff: parseNum(row['价差'] || row['国区差价'] || row['price_diff']) ?? 0,
      discount: row['折扣'] || row['discount'] || '',
      regionPrices,
    },
    metadata: {
      rating: parseNum(row['好评率'] || row['rating']) ?? 0,
      reviewCount: parseNum(row['评论数'] || row['review_count']) ?? 0,
      coverUrl: row['封面图'] || row['cover_image'] || row['header_image_url'] || '',
      storeUrl: row['steam_url'] || row['STEAM商品页'] || `https://store.steampowered.com/app/${appId}`,
    },
  };
}

/**
 * 从新游戏库数据库 JSON 格式转换为统一游戏类型
 */
function convertGameLibraryItem(item: GameLibraryItem): UnifiedGame {
  if (!item.appid || item.appid <= 0) throw new Error('无效的 AppID');

  return {
    appId: item.appid,
    name: {
      cn: item.name,
      en: item.name,
    },
    pricing: {
      cnPrice: null,
      lowestPrice: null,
      lowestRegion: '',
      priceDiff: 0,
      discount: '',
      regionPrices: {},
    },
    metadata: {
      rating: 0,
      reviewCount: 0,
      coverUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.appid}/header.jpg`,
      storeUrl: `https://store.steampowered.com/app/${item.appid}`,
    },
    extensions: {
      playtime: {
        foreverMinutes: Math.round((item.playtime_hours || 0) * 60),
        twoWeeksMinutes: 0,
        lastPlayedTimestamp: null,
      },
      ownership: {
        isOwned: item.is_owned ?? false,
        owners: item.owners ?? [],
        ownerNames: item.owner_names ?? '',
        ownerCount: item.owner_count ?? 0,
        acquiredTime: item.acquired_time,
        publisher: item.publisher ?? undefined,
        series: item.series ?? undefined,
      },
    },
  };
}

/**
 * 从新游戏库数据库 CSV 行转换为统一游戏类型
 */
function convertGameLibraryCSVRow(row: Record<string, string>): UnifiedGame | null {
  const appidStr = row['AppID'];
  if (!appidStr) return null;

  const appId = parseInt(appidStr, 10);
  if (isNaN(appId) || appId <= 0) return null;

  const parseNum = (val: string | undefined): number => {
    if (!val) return 0;
    const num = parseFloat(val);
    return isNaN(num) ? 0 : num;
  };

  const parseBool = (val: string | undefined): boolean => {
    return val?.toLowerCase() === 'yes' || val === 'true' || val === '1';
  };

  const name = row['GameName']?.trim() || '';

  return {
    appId,
    name: { cn: name, en: name },
    pricing: {
      cnPrice: null,
      lowestPrice: null,
      lowestRegion: '',
      priceDiff: 0,
      discount: '',
      regionPrices: {},
    },
    metadata: {
      rating: 0,
      reviewCount: 0,
      coverUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
      storeUrl: `https://store.steampowered.com/app/${appId}`,
    },
    extensions: {
      playtime: {
        foreverMinutes: Math.round(parseNum(row['PlaytimeHours']) * 60),
        twoWeeksMinutes: 0,
        lastPlayedTimestamp: null,
      },
      ownership: {
        isOwned: parseBool(row['IsOwned']),
        owners: row['Owners'] ? row['Owners'].split(',').map(s => s.trim()) : [],
        ownerNames: row['Owners'] ?? '',
        ownerCount: parseNum(row['OwnerCount']),
        acquiredTime: row['AcquiredTime'] || undefined,
        publisher: row['Publisher'] || undefined,
        series: row['Series'] || undefined,
      },
    },
  };
}

/**
 * 解析游戏库 JSON 数据
 */
export function parseGameJSON(content: string): ParseResult<UnifiedGame> {
  const result: ParseResult<UnifiedGame> = {
    success: false,
    data: [],
    format: 'json',
    type: 'game',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const jsonResult = safeParseJSON<unknown[]>(content);
  if (!jsonResult.success || !jsonResult.data) {
    result.errors.push(`JSON 解析失败: ${jsonResult.error}`);
    return result;
  }

  const data = jsonResult.data;
  if (!Array.isArray(data)) {
    result.errors.push('JSON 数据不是数组格式');
    return result;
  }

  result.stats.total = data.length;

  // 检测具体格式
  if (isExtractedGamesFormat(data)) {
    // extracted_games.json 精简格式
    for (const item of data) {
      try {
        const game = convertExtractedGameItem(item as ExtractedGameItem);
        result.data.push(game);
        result.stats.parsed++;
      } catch (err) {
        result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
        result.stats.skipped++;
      }
    }
  } else if (isGameLibraryJSON(data)) {
    // 新游戏库数据库 JSON 格式
    for (const item of data) {
      try {
        const game = convertGameLibraryItem(item as GameLibraryItem);
        result.data.push(game);
        result.stats.parsed++;
      } catch (err) {
        result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
        result.stats.skipped++;
      }
    }
  } else if (isStandardGameJSON(data)) {
    // 标准游戏库 JSON 格式
    for (const item of data) {
      try {
        const game = convertSteamJSONItem(item as SteamGameJSONItem);
        result.data.push(game);
        result.stats.parsed++;
      } catch (err) {
        result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
        result.stats.skipped++;
      }
    }
  } else {
    result.errors.push('无法识别的 JSON 游戏数据格式');
    return result;
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 解析游戏库 CSV 数据
 */
export function parseGameCSV(content: string): ParseResult<UnifiedGame> {
  const result: ParseResult<UnifiedGame> = {
    success: false,
    data: [],
    format: 'csv',
    type: 'game',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const csvResult = parseCSV(content);

  if (csvResult.errors.length > 0) {
    result.errors.push(...csvResult.errors);
  }

  if (csvResult.rows.length === 0) {
    result.errors.push('CSV 文件为空或无有效数据行');
    return result;
  }

  // 检查是否为游戏数据格式
  if (!isSteamGameCSV(csvResult.headers) && !isGameLibraryCSV(csvResult.headers)) {
    result.errors.push('CSV 不是游戏数据格式（缺少 appid 或其他关键列）');
    return result;
  }

  result.stats.total = csvResult.rows.length;

  for (const row of csvResult.rows) {
    try {
      let game: UnifiedGame | null = null;
      if (isGameLibraryCSV(csvResult.headers)) {
        game = convertGameLibraryCSVRow(row);
      } else {
        game = convertCSVRow(row);
      }
      if (game) {
        result.data.push(game);
        result.stats.parsed++;
      } else {
        result.stats.skipped++;
      }
    } catch (err) {
      result.warnings.push(`跳过无效行: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 自动检测并解析游戏库数据
 */
export function parseGameData(content: string, fileName?: string): ParseResult<UnifiedGame> {
  const detection = detectDataFormatAndType(content, fileName);

  if (detection.format === 'json') {
    return parseGameJSON(content);
  }

  if (detection.format === 'csv') {
    return parseGameCSV(content);
  }

  // 尝试两种格式
  const jsonResult = parseGameJSON(content);
  if (jsonResult.success) return jsonResult;

  const csvResult = parseGameCSV(content);
  if (csvResult.success) return csvResult;

  return {
    success: false,
    data: [],
    format: detection.format,
    type: 'game',
    errors: ['无法识别的数据格式，请提供有效的游戏库 JSON 或 CSV 文件'],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };
}
