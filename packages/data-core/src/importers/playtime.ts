/**
 * 统一游玩时长导入器
 * 支持 JSON 和 CSV 格式
 */

import type { UnifiedPlaytime, PlaytimeJSONRaw, PlaytimeCSVRow } from '../types/playtime.js';
import type { ParseResult } from '../types/common.js';
import { parseCSV, isPlaytimeCSV } from '../parsers/csv.js';
import { safeParseJSON } from '../parsers/json.js';

/**
 * 转换 Unix 时间戳为 ISO 日期字符串
 */
function timestampToISO(timestamp: number | null | undefined): string | null {
  if (!timestamp || timestamp <= 0) return null;
  try {
    return new Date(timestamp * 1000).toISOString().split('T')[0];
  } catch {
    return null;
  }
}

/**
 * 从 JSON 记录转换为统一游玩时长类型
 */
function convertJSONRecord(record: PlaytimeJSONRaw): UnifiedPlaytime {
  return {
    appId: record.appid,
    name: record.name || '',
    foreverMinutes: record.playtime_forever_minutes || 0,
    foreverHours: record.playtime_forever_hours ?? (record.playtime_forever_minutes || 0) / 60,
    twoWeeksMinutes: record.playtime_2weeks_minutes || 0,
    twoWeeksHours: record.playtime_2weeks_hours ?? (record.playtime_2weeks_minutes || 0) / 60,
    lastPlayedTimestamp: record.last_played_timestamp ?? null,
    lastPlayedDate: timestampToISO(record.last_played_timestamp),
    recordDate: new Date().toISOString().split('T')[0],
  };
}

/**
 * 从 CSV 行转换为统一游玩时长类型
 */
function convertCSVRow(row: PlaytimeCSVRow): UnifiedPlaytime | null {
  const appidStr = row['AppID'] || row['appid'];
  if (!appidStr) return null;

  const appId = parseInt(appidStr, 10);
  if (isNaN(appId)) return null;

  const parseNum = (val: string | undefined): number => {
    if (!val) return 0;
    const num = parseFloat(val.replace(/,/g, ''));
    return isNaN(num) ? 0 : num;
  };

  const foreverMinutes = parseNum(row['总游玩时长(分钟)'] || row['playtime_forever_minutes']);
  const foreverHours = parseNum(row['总游玩时长(小时)'] || row['playtime_forever_hours']) || foreverMinutes / 60;
  const twoWeeksMinutes = parseNum(row['最近两周(分钟)'] || row['playtime_2weeks_minutes']);
  const twoWeeksHours = parseNum(row['最近两周(小时)'] || row['playtime_2weeks_hours']) || twoWeeksMinutes / 60;

  // 解析最后游玩时间
  const lastPlayedStr = row['最后游玩'] || row['last_played'] || '';
  let lastPlayedTimestamp: number | null = null;
  let lastPlayedDate: string | null = null;

  if (lastPlayedStr) {
    // 尝试解析为 Unix 时间戳（纯数字且 ≥ 1000000000 即 ~2001 年）
    const ts = parseInt(lastPlayedStr, 10);
    if (!isNaN(ts) && ts >= 1000000000 && /^\d+$/.test(lastPlayedStr.trim())) {
      lastPlayedTimestamp = ts;
      lastPlayedDate = timestampToISO(ts);
    } else {
      // 尝试解析为日期字符串
      try {
        const date = new Date(lastPlayedStr);
        if (!isNaN(date.getTime())) {
          lastPlayedDate = date.toISOString().split('T')[0];
          lastPlayedTimestamp = Math.floor(date.getTime() / 1000);
        }
      } catch {
        // 无法解析
      }
    }
  }

  return {
    appId,
    name: row['名称'] || row['name'] || '',
    foreverMinutes,
    foreverHours,
    twoWeeksMinutes,
    twoWeeksHours,
    lastPlayedTimestamp,
    lastPlayedDate,
    recordDate: new Date().toISOString().split('T')[0],
  };
}

/**
 * 解析游玩时长 JSON 数据
 */
export function parsePlaytimeJSON(content: string): ParseResult<UnifiedPlaytime> {
  const result: ParseResult<UnifiedPlaytime> = {
    success: false,
    data: [],
    format: 'json',
    type: 'playtime',
    errors: [],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };

  const jsonResult = safeParseJSON<unknown>(content);
  if (!jsonResult.success || !jsonResult.data) {
    result.errors.push(`JSON 解析失败: ${jsonResult.error}`);
    return result;
  }

  // 支持数组或 { records: [] } 格式
  let data: unknown[];
  if (Array.isArray(jsonResult.data)) {
    data = jsonResult.data;
  } else if (typeof jsonResult.data === 'object' && jsonResult.data !== null && 'records' in jsonResult.data) {
    data = (jsonResult.data as { records: unknown[] }).records;
  } else {
    result.errors.push('JSON 数据格式不正确，应为数组或 { records: [] }');
    return result;
  }

  result.stats.total = data.length;

  for (const item of data) {
    try {
      const record = item as PlaytimeJSONRaw;
      if (!record.appid) {
        result.warnings.push('跳过缺少 appid 的记录');
        result.stats.skipped++;
        continue;
      }

      result.data.push(convertJSONRecord(record));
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
 * 解析游玩时长 CSV 数据
 */
export function parsePlaytimeCSV(content: string): ParseResult<UnifiedPlaytime> {
  const result: ParseResult<UnifiedPlaytime> = {
    success: false,
    data: [],
    format: 'csv',
    type: 'playtime',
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

  // 检查是否为游玩时长格式
  if (!isPlaytimeCSV(csvResult.headers)) {
    result.errors.push('CSV 不是游玩时长格式（缺少 AppID 或其他关键列）');
    return result;
  }

  result.stats.total = csvResult.rows.length;

  for (const row of csvResult.rows) {
    try {
      const playtime = convertCSVRow(row as PlaytimeCSVRow);
      if (playtime) {
        result.data.push(playtime);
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
 * 自动检测并解析游玩时长数据
 */
export function parsePlaytimeData(content: string, _fileName?: string): ParseResult<UnifiedPlaytime> {
  // 先尝试 JSON
  if (content.trim().startsWith('{') || content.trim().startsWith('[')) {
    const jsonResult = parsePlaytimeJSON(content);
    if (jsonResult.success) return jsonResult;
  }

  // 再尝试 CSV
  const csvResult = parsePlaytimeCSV(content);
  if (csvResult.success) return csvResult;

  return {
    success: false,
    data: [],
    format: 'unknown',
    type: 'playtime',
    errors: ['无法识别的数据格式'],
    warnings: [],
    stats: { total: 0, parsed: 0, skipped: 0 },
  };
}
