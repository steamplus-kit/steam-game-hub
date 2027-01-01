/**
 * 格式自动检测与路由
 * 统一两个项目中的格式检测逻辑
 */

import type { DataFormat, DataType } from '../types/common.js';
import { safeParseJSON, detectJSONType } from './json.js';
import { parseCSV, isSteamGameCSV, isPlaytimeCSV, isLicenseCSV, isHistoryCSV, isFamilyCSV, isGameLibraryCSV } from './csv.js';

/** 检测结果 */
export interface DetectionResult {
  format: DataFormat;
  type: DataType;
  confidence: number;
  details?: string;
}

/**
 * 检测文件格式（基于文件名）
 */
export function detectFormatByFileName(fileName: string): DataFormat {
  const ext = fileName.toLowerCase().split('.').pop();

  if (ext === 'csv' || ext === 'tsv') return 'csv';
  if (ext === 'json') return 'json';
  if (ext === 'html' || ext === 'htm') return 'html';

  return 'unknown';
}

/**
 * 检测数据类型（基于文件名）
 */
export function detectTypeByFileName(fileName: string): DataType {
  const lower = fileName.toLowerCase();

  if (lower.includes('wishlist') || lower.includes('愿望单')) return 'wishlist';
  if (lower.includes('badge') || lower.includes('徽章')) return 'badge';
  if (lower.includes('playtime') || lower.includes('游玩时长')) return 'playtime';
  if (lower.includes('license') || lower.includes('许可')) return 'license';
  if (lower.includes('history') || lower.includes('消费') || lower.includes('steam_report')) return 'history';
  if (lower.includes('family') || lower.includes('家庭')) return 'collection';
  if (lower.includes('steam_games') || lower.includes('extracted_games')) return 'game';

  return 'unknown';
}

/**
 * 综合检测数据格式和类型
 */
export function detectDataFormatAndType(content: string, fileName?: string): DetectionResult {
  // 1. 先尝试基于文件名检测
  if (fileName) {
    const formatByName = detectFormatByFileName(fileName);
    const typeByName = detectTypeByFileName(fileName);

    if (formatByName !== 'unknown' && typeByName !== 'unknown') {
      return {
        format: formatByName,
        type: typeByName,
        confidence: 0.9,
        details: `基于文件名 "${fileName}" 检测`,
      };
    }
  }

  // 2. 基于内容检测格式
  const trimmed = content.trim();

  // 尝试 JSON 解析
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const jsonResult = safeParseJSON(content);
    if (jsonResult.success && jsonResult.data) {
      const type = detectJSONType(jsonResult.data);
      return {
        format: 'json',
        type,
        confidence: type !== 'unknown' ? 0.85 : 0.5,
        details: `JSON 格式，检测到类型: ${type}`,
      };
    }
  }

  // 尝试 CSV 解析
  if (trimmed.includes(',') || trimmed.includes('\t')) {
    const csvResult = parseCSV(content, { skipEmptyLines: true, skipComments: true });
    if (csvResult.headers.length > 0) {
      // 检测具体 CSV 类型
      let type: DataType = 'unknown';

      if (isSteamGameCSV(csvResult.headers)) {
        type = 'game';
      } else if (isGameLibraryCSV(csvResult.headers)) {
        type = 'game';
      } else if (isPlaytimeCSV(csvResult.headers)) {
        type = 'playtime';
      } else if (isLicenseCSV(csvResult.headers)) {
        type = 'license';
      } else if (isHistoryCSV(csvResult.headers)) {
        type = 'history';
      } else if (isFamilyCSV(content)) {
        type = 'collection';
      }

      return {
        format: 'csv',
        type,
        confidence: type !== 'unknown' ? 0.85 : 0.4,
        details: `CSV 格式，${csvResult.headers.length} 列，检测到类型: ${type}`,
      };
    }
  }

  // 尝试 HTML 检测
  if (trimmed.includes('<!DOCTYPE') || trimmed.includes('<html') || trimmed.includes('rgOwnedApps')) {
    return {
      format: 'html',
      type: 'game', // HTML 通常是 Steam 库页面
      confidence: 0.7,
      details: 'HTML 格式（Steam 库页面）',
    };
  }

  return {
    format: 'unknown',
    type: 'unknown',
    confidence: 0,
    details: '无法识别的数据格式',
  };
}

/**
 * 检测是否为 Steam_Report 格式
 * 支持两种格式：
 * - 旧格式: { account, history: [...], licenses: [...] }
 * - 新格式: { export_time, account, records: [...] }（分类器脚本 2.1.23+ 导出）
 */
export function isSteamReportFormat(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;

  const obj = data as Record<string, unknown>;

  // 新格式: { records: [...] } (分类器脚本导出)
  if ('records' in obj && Array.isArray(obj.records)) {
    if (obj.records.length > 0) {
      const first = obj.records[0] as Record<string, unknown>;
      if ('date' in first && 'item' in first) return true;
    }
    return true; // 空 records 数组也视为有效
  }

  // 旧格式: { history: [...], licenses: [...] }
  if (!('history' in obj) || !('licenses' in obj)) return false;
  if (!Array.isArray(obj.history)) return false;
  if (!Array.isArray(obj.licenses)) return false;
  if (obj.history.length > 0) {
    const first = obj.history[0] as Record<string, unknown>;
    if (!('date' in first) || !('item' in first)) return false;
  }

  return true;
}

/**
 * 检测是否为 extracted_games.json 精简格式
 */
export function isExtractedGamesFormat(data: unknown): boolean {
  if (!Array.isArray(data) || data.length === 0) return false;

  const first = data[0] as Record<string, unknown>;

  // 必须有 id 和 (n 或 ne)
  return 'id' in first && ('n' in first || 'ne' in first);
}

/**
 * 检测是否为标准游戏库 JSON 格式
 */
export function isStandardGameJSON(data: unknown): boolean {
  if (!Array.isArray(data) || data.length === 0) return false;

  const first = data[0] as Record<string, unknown>;

  // 必须有 appid 和 name_cn 或 name_en
  return 'appid' in first && ('name_cn' in first || 'name_en' in first);
}

/**
 * 检测是否为新游戏库数据库 JSON 格式
 * 特征：有 appid + name（非 name_cn） + is_owned/owners/acquired_time
 */
export function isGameLibraryJSON(data: unknown): boolean {
  if (!Array.isArray(data) || data.length === 0) return false;

  const first = data[0] as Record<string, unknown>;

  return 'appid' in first && 'name' in first && !('name_cn' in first)
    && ('is_owned' in first || 'owners' in first || 'acquired_time' in first);
}
