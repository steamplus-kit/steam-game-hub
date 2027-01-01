/**
 * 统一徽章导入器
 * 支持 JSON（{ exportTime, totalBadges, badges: [] } 或直接数组）和 CSV 格式
 * 对应 steam-game-data/steam-badges-data/ 导出的数据
 */

import type { UnifiedBadge, BadgeJSONRaw, BadgeJSONItem, BadgeCSVRow } from '../types/badge.js';
import type { ParseResult } from '../types/common.js';
import { parseCSV } from '../parsers/csv.js';
import { safeParseJSON } from '../parsers/json.js';

/**
 * 从 Steam 徽章页 URL 提取 App ID
 * URL 格式: https://steamcommunity.com/id/xxx/gamecards/3558940/
 */
function extractAppIdFromUrl(url: string): number | null {
  if (!url) return null;
  const match = url.match(/gamecards\/(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

/**
 * 从 JSON 记录转换为统一徽章类型
 */
function convertJSONItem(item: BadgeJSONItem): UnifiedBadge {
  return {
    gameName: item.gameName || '',
    badgeName: item.badgeName || '',
    level: item.level || 1,
    xp: item.xp || 0,
    progress: item.progress || 0,
    collected: item.collected || 0,
    total: item.total || 0,
    drops: item.drops || 0,
    playtime: item.playtime || '',
    unlockTime: item.unlockTime || '',
    url: item.url || '',
    isCompleted: !!item.isCompleted,
    appId: extractAppIdFromUrl(item.url || ''),
  };
}

/**
 * 解析数字字段（容错）
 */
function parseNum(val: string | undefined, defaultValue = 0): number {
  if (!val) return defaultValue;
  const num = parseFloat(val.replace(/,/g, ''));
  return isNaN(num) ? defaultValue : num;
}

/**
 * 从 CSV 行转换为统一徽章类型
 */
function convertCSVRow(row: BadgeCSVRow): UnifiedBadge | null {
  const gameName = row['游戏名称'] || row['gameName'] || '';
  const badgeName = row['徽章名称'] || row['badgeName'] || '';
  if (!gameName && !badgeName) return null;

  const url = row['链接'] || row['url'] || '';
  const isCompletedStr = row['已完成'] || row['isCompleted'] || '否';

  return {
    gameName,
    badgeName,
    level: parseNum(row['等级'] || row['level'], 1),
    xp: parseNum(row['经验值'] || row['xp']),
    progress: parseNum(row['进度(%)'] || row['progress']),
    collected: parseNum(row['已收集卡牌'] || row['collected']),
    total: parseNum(row['总卡牌'] || row['total']),
    drops: parseNum(row['剩余掉落'] || row['drops']),
    playtime: row['游玩时间'] || row['playtime'] || '',
    unlockTime: row['解锁时间'] || row['unlockTime'] || '',
    url,
    isCompleted: isCompletedStr === '是' || isCompletedStr === 'true' || isCompletedStr === '1',
    appId: extractAppIdFromUrl(url),
  };
}

/**
 * 解析徽章 JSON 数据
 * 支持 { exportTime, totalBadges, badges: [] } 或直接数组格式
 */
export function parseBadgeJSON(content: string): ParseResult<UnifiedBadge> {
  const result: ParseResult<UnifiedBadge> = {
    success: false,
    data: [],
    format: 'json',
    type: 'badge',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const jsonResult = safeParseJSON<unknown>(content);
  if (!jsonResult.success || !jsonResult.data) {
    result.errors.push(`JSON 解析失败: ${jsonResult.error}`);
    return result;
  }

  // 支持 { badges: [] } 或直接数组
  let items: unknown[];
  if (Array.isArray(jsonResult.data)) {
    items = jsonResult.data;
  } else if (typeof jsonResult.data === 'object' && jsonResult.data !== null && 'badges' in jsonResult.data) {
    items = (jsonResult.data as BadgeJSONRaw).badges;
  } else {
    result.errors.push('JSON 数据格式不正确，应为 { badges: [] } 或数组');
    return result;
  }

  if (!Array.isArray(items)) {
    result.errors.push('badges 字段不是数组');
    return result;
  }

  result.stats.total = items.length;

  for (const item of items) {
    try {
      const record = item as BadgeJSONItem;
      if (!record.gameName && !record.badgeName) {
        result.warnings.push('跳过缺少游戏名称和徽章名称的记录');
        result.stats.skipped++;
        continue;
      }
      result.data.push(convertJSONItem(record));
      result.stats.parsed++;
    } catch (err) {
      result.warnings.push(`跳过无效记录: ${err instanceof Error ? err.message : String(err)}`);
      result.stats.skipped++;
    }
  }

  result.success = result.stats.parsed > 0;
  return result;
}

/**
 * 解析徽章 CSV 数据
 */
export function parseBadgeCSV(content: string): ParseResult<UnifiedBadge> {
  const result: ParseResult<UnifiedBadge> = {
    success: false,
    data: [],
    format: 'csv',
    type: 'badge',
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

  // 检查是否为徽章格式（必须包含徽章名称或游戏名称列）
  const headers = csvResult.headers;
  const isBadgeFormat =
    headers.includes('徽章名称') || headers.includes('badgeName') ||
    (headers.includes('游戏名称') && headers.includes('等级'));
  if (!isBadgeFormat) {
    result.errors.push('CSV 不是徽章格式（缺少徽章名称或游戏名称列）');
    return result;
  }

  result.stats.total = csvResult.rows.length;

  for (const row of csvResult.rows) {
    try {
      const badge = convertCSVRow(row as BadgeCSVRow);
      if (badge) {
        result.data.push(badge);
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
 * 自动检测并解析徽章数据
 */
export function parseBadgeData(content: string, _fileName?: string): ParseResult<UnifiedBadge> {
  // 先尝试 JSON
  if (content.trim().startsWith('{') || content.trim().startsWith('[')) {
    const jsonResult = parseBadgeJSON(content);
    if (jsonResult.success) return jsonResult;
  }

  // 再尝试 CSV
  const csvResult = parseBadgeCSV(content);
  if (csvResult.success) return csvResult;

  return {
    success: false,
    data: [],
    format: 'unknown',
    type: 'badge',
    errors: ['无法识别的数据格式'],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };
}
