/**
 * 统一 JSON 解析器
 * 支持多种 Steam 数据格式的自动检测和解析
 */

import type { DataFormat, DataType } from '../types/common.js';

/** JSON 解析结果 */
export interface JSONParseResult {
  success: boolean;
  data: unknown;
  format: DataFormat;
  type: DataType;
  errors: string[];
  warnings: string[];
}

/**
 * 安全解析 JSON
 */
export function safeParseJSON<T = unknown>(content: string): { success: boolean; data?: T; error?: string } {
  try {
    // 移除 BOM 头
    const text = content.charCodeAt(0) === 0xFEFF ? content.slice(1) : content;
    const data = JSON.parse(text) as T;
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * 检测 JSON 数据类型
 */
export function detectJSONType(data: unknown): DataType {
  if (!data) return 'unknown';

  // Steam_Report 格式：{ account, history[], licenses[] }
  if (typeof data === 'object' && data !== null) {
    const obj = data as Record<string, unknown>;

    // Steam_Report 格式
    if ('history' in obj && 'licenses' in obj && Array.isArray(obj.history) && Array.isArray(obj.licenses)) {
      return 'steam-report';
    }

    // 愿望单格式：{ version, data[] }
    if ('version' in obj && 'data' in obj && Array.isArray(obj.data)) {
      const firstItem = obj.data[0];
      if (firstItem && typeof firstItem === 'object' && 'gameid' in firstItem) {
        return 'wishlist';
      }
    }

    // 徽章格式：{ exportTime, totalBadges, badges[] }
    if ('badges' in obj && Array.isArray(obj.badges)) {
      const firstBadge = obj.badges[0];
      if (firstBadge && typeof firstBadge === 'object' && 'badgeName' in firstBadge) {
        return 'badge';
      }
    }

    // 数组类型
    if (Array.isArray(data)) {
      const firstItem = data[0];
      if (!firstItem || typeof firstItem !== 'object') return 'unknown';

      const first = firstItem as Record<string, unknown>;

      // 游玩时长格式
      if ('playtime_forever_minutes' in first || 'playtime_forever_hours' in first) {
        return 'playtime';
      }

      // 新游戏库数据库 JSON 格式：appid + name(非name_cn) + is_owned/owners/acquired_time
      if ('appid' in first && 'name' in first && !('name_cn' in first)
          && ('is_owned' in first || 'owners' in first || 'acquired_time' in first)) {
        return 'game';
      }

      // 游戏库 JSON 格式
      if ('appid' in first && ('name_cn' in first || 'name_en' in first || 'rating' in first)) {
        return 'game';
      }

      // extracted_games.json 精简格式
      if ('id' in first && ('n' in first || 'ne' in first)) {
        return 'game';
      }

      // 许可记录格式
      if ('name' in first && 'category' in first && 'details' in first) {
        return 'license';
      }

      // 徽章格式（直接数组）
      if ('badgeName' in first && 'gameName' in first && ('level' in first || 'xp' in first)) {
        return 'badge';
      }

      // 消费历史格式
      if ('item' in first && 'total' in first && ('action' in first || 'category' in first)) {
        return 'history';
      }

      // 收藏分组格式
      if ('id' in first && 'name' in first && 'added' in first) {
        return 'collection';
      }
    }
  }

  return 'unknown';
}

/**
 * 从 gameid 数组提取 App ID
 * 格式：["steam", "app/6020"] -> 6020
 */
export function extractAppIdFromGameId(gameid: string[]): number | null {
  if (!Array.isArray(gameid) || gameid.length < 2) return null;

  const appStr = gameid[1];
  if (!appStr) return null;

  const match = appStr.match(/app\/(\d+)/);
  if (match) {
    return parseInt(match[1], 10);
  }

  // 尝试直接解析数字
  const num = parseInt(appStr, 10);
  return isNaN(num) ? null : num;
}

/**
 * 解析价格字符串为数字
 * "¥ 42.00" -> 42.00
 * "$19.99" -> 19.99
 */
export function parsePriceString(price: string): number | null {
  if (!price || typeof price !== 'string') return null;

  // 移除货币符号和空格
  const cleaned = price.replace(/[¥$€£₩₽₴₸₺₹R$₫₪₴]/g, '').trim();

  // 处理千位分隔符
  const normalized = cleaned.replace(/,/g, '');

  const num = parseFloat(normalized);
  return isNaN(num) ? null : num;
}

/**
 * 从价格字符串提取货币代码
 */
export function extractCurrencyFromPrice(price: string): string | null {
  if (!price || typeof price !== 'string') return null;

  // ISO 4217 货币代码检测
  const isoMatch = price.match(/^([A-Z]{3})\s/);
  if (isoMatch) return isoMatch[1];

  // 货币符号映射
  const symbolMap: Record<string, string> = {
    '¥': 'CNY',
    '$': 'USD',
    '€': 'EUR',
    '£': 'GBP',
    '₩': 'KRW',
    '₽': 'RUB',
    '₴': 'UAH',
    '₸': 'KZT',
    '₺': 'TRY',
    '₹': 'INR',
    'R$': 'BRL',
    '₫': 'VND',
    '₪': 'ILS',
  };

  for (const [symbol, code] of Object.entries(symbolMap)) {
    if (price.includes(symbol)) return code;
  }

  return null;
}
