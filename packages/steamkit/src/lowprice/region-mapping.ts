/**
 * Steam 多区域/货币映射配置
 *
 * 统一的区域、货币、国旗映射数据，供低价分析模块和消费方共同使用。
 * 与 steam-game-hub/apps/web/src/lib/regionMapping.ts 保持对齐。
 *
 * @module lowprice/region-mapping
 */

import type { RegionInfo } from './types.js';

// ── 区域配置 ──

/**
 * Steam 常用低价区域列表（16 个，与 ALL.csv 对齐）
 *
 * 包含: CN, RU, KZ, UA, SA, TR, AR, AZ, BR, IN, ID, VN, PH, HK, JP, CL
 */
export const STEAM_REGIONS: RegionInfo[] = [
  { code: 'CN', name: '中国',       flag: '🇨🇳', currency: 'CNY', cc: 'cn' },
  { code: 'RU', name: '俄罗斯',     flag: '🇷🇺', currency: 'RUB', cc: 'ru' },
  { code: 'KZ', name: '哈萨克斯坦', flag: '🇰🇿', currency: 'KZT', cc: 'kz' },
  { code: 'UA', name: '乌克兰',     flag: '🇺🇦', currency: 'UAH', cc: 'ua' },
  { code: 'SA', name: '南亚',       flag: '🌏', currency: 'USD', cc: 'sa' },
  { code: 'TR', name: '土耳其',     flag: '🇹🇷', currency: 'TRY', cc: 'tr' },
  { code: 'AR', name: '阿根廷',     flag: '🇦🇷', currency: 'ARS', cc: 'ar' },
  { code: 'AZ', name: '阿塞拜疆',   flag: '🇦🇿', currency: 'USD', cc: 'az' },
  { code: 'BR', name: '巴西',       flag: '🇧🇷', currency: 'BRL', cc: 'br' },
  { code: 'IN', name: '印度',       flag: '🇮🇳', currency: 'INR', cc: 'in' },
  { code: 'ID', name: '印尼',       flag: '🇮🇩', currency: 'IDR', cc: 'id' },
  { code: 'VN', name: '越南',       flag: '🇻🇳', currency: 'VND', cc: 'vn' },
  { code: 'PH', name: '菲律宾',     flag: '🇵🇭', currency: 'PHP', cc: 'ph' },
  { code: 'HK', name: '中国香港',   flag: '🇭🇰', currency: 'HKD', cc: 'hk' },
  { code: 'JP', name: '日本',       flag: '🇯🇵', currency: 'JPY', cc: 'jp' },
  { code: 'CL', name: '智利',       flag: '🇨🇱', currency: 'CLP', cc: 'cl' },
];

// ── 快速查找映射 ──

/** 区域代码 → 中文名称 */
export const REGION_CODE_NAME: Record<string, string> = Object.fromEntries(
  STEAM_REGIONS.map((r) => [r.code, r.name]),
);

/** 区域代码 → 国旗 Emoji */
export const REGION_FLAGS: Record<string, string> = Object.fromEntries(
  STEAM_REGIONS.map((r) => [r.code, r.flag]),
);

/** 区域代码 → 货币代码 */
export const REGION_CURRENCY_MAP: Record<string, string> = Object.fromEntries(
  STEAM_REGIONS.map((r) => [r.code, r.currency]),
);

/** 默认多区域同步列表（按低价优先级排序） */
export const DEFAULT_SYNC_REGIONS = ['CN', 'KZ', 'UA', 'TR', 'AR', 'IN', 'BR', 'RU'];

// ── CSV 区域关键词映射 ──

/** CSV 列名关键词 → 区域代码映射（用于解析 CSV 时自动识别地区列） */
export const REGION_KEYWORD_MAP: Record<string, string> = {
  '中国': 'CN', 'CNY': 'CN', '中国（CNY）': 'CN', '中国 (CNY)': 'CN',
  '俄罗斯': 'RU', 'RUB': 'RU', '俄罗斯（RUB）': 'RU', '俄罗斯 (RUB)': 'RU',
  '哈萨克斯坦': 'KZ', 'KZT': 'KZ', '哈萨克斯坦（KZT）': 'KZ', '哈萨克斯坦 (KZT)': 'KZ',
  '乌克兰': 'UA', 'UAH': 'UA', '乌克兰（UAH）': 'UA', '乌克兰 (UAH)': 'UA',
  '南亚': 'SA', 'South Asia': 'SA', '南亚（South Asia - USD）': 'SA', '南亚 (South Asia - USD)': 'SA',
  '土耳其': 'TR', 'TRY': 'TR', '土耳其（USD）': 'TR', '土耳其 (USD)': 'TR',
  '阿根廷': 'AR', 'ARS': 'AR', '阿根廷（USD）': 'AR', '阿根廷 (USD)': 'AR',
  '阿塞拜疆': 'AZ', 'Azerbaijan': 'AZ', '阿塞拜疆（USD）': 'AZ', '阿塞拜疆 (USD)': 'AZ',
  '巴西': 'BR', 'BRL': 'BR', '巴西（BRL）': 'BR', '巴西 (BRL)': 'BR',
  '印度': 'IN', 'INR': 'IN', '印度（INR）': 'IN', '印度 (INR)': 'IN',
  '印尼': 'ID', 'IDR': 'ID', '印尼（IDR）': 'ID', '印尼 (IDR)': 'ID',
  '越南': 'VN', 'VND': 'VN', '越南（VND）': 'VN', '越南 (VND)': 'VN',
  '菲律宾': 'PH', 'PHP': 'PH', '菲律宾（PHP）': 'PH', '菲律宾 (PHP)': 'PH',
  '中国香港': 'HK', 'HKD': 'HK', '中国香港（HKD）': 'HK', '中国香港 (HKD)': 'HK',
  '日本': 'JP', 'JPY': 'JP', '日本（JPY）': 'JP', '日本 (JPY)': 'JP',
  '智利': 'CL', 'CLP': 'CL', '智利（CLP）': 'CL', '智利 (CLP)': 'CL',
};

// ── 货币配置 ──

/** 货币详细信息 */
export interface CurrencyConfig {
  /** 货币代码 (大写)，如 CNY、USD */
  code: string;
  /** 货币符号 */
  symbol: string;
  /** 英文名称 */
  name: string;
  /** 中文名称 */
  nameCn: string;
  /** 小数位数 */
  decimals: number;
}

/** 全量货币配置 (33 种) */
export const CURRENCY_CONFIGS: Record<string, CurrencyConfig> = {
  CNY: { code: 'CNY', symbol: '¥',   name: 'Chinese Yuan',         nameCn: '人民币',           decimals: 2 },
  USD: { code: 'USD', symbol: '$',   name: 'US Dollar',            nameCn: '美元',             decimals: 2 },
  EUR: { code: 'EUR', symbol: '€',   name: 'Euro',                 nameCn: '欧元',             decimals: 2 },
  GBP: { code: 'GBP', symbol: '£',   name: 'British Pound',        nameCn: '英镑',             decimals: 2 },
  JPY: { code: 'JPY', symbol: '¥',   name: 'Japanese Yen',         nameCn: '日元',             decimals: 0 },
  KRW: { code: 'KRW', symbol: '₩',   name: 'Korean Won',           nameCn: '韩元',             decimals: 0 },
  RUB: { code: 'RUB', symbol: '₽',   name: 'Russian Ruble',        nameCn: '俄罗斯卢布',       decimals: 2 },
  UAH: { code: 'UAH', symbol: '₴',   name: 'Ukrainian Hryvnia',    nameCn: '乌克兰格里夫纳',   decimals: 2 },
  KZT: { code: 'KZT', symbol: '₸',   name: 'Kazakhstani Tenge',    nameCn: '哈萨克斯坦坚戈',   decimals: 2 },
  TRY: { code: 'TRY', symbol: '₺',   name: 'Turkish Lira',         nameCn: '土耳其里拉',       decimals: 2 },
  INR: { code: 'INR', symbol: '₹',   name: 'Indian Rupee',         nameCn: '印度卢比',         decimals: 2 },
  BRL: { code: 'BRL', symbol: 'R$',  name: 'Brazilian Real',       nameCn: '巴西雷亚尔',       decimals: 2 },
  VND: { code: 'VND', symbol: '₫',   name: 'Vietnamese Dong',      nameCn: '越南盾',           decimals: 0 },
  TWD: { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar',    nameCn: '新台币',           decimals: 2 },
  ARS: { code: 'ARS', symbol: 'ARS$',name: 'Argentine Peso',       nameCn: '阿根廷比索',       decimals: 2 },
  CLP: { code: 'CLP', symbol: 'CLP$',name: 'Chilean Peso',         nameCn: '智利比索',         decimals: 0 },
  PEN: { code: 'PEN', symbol: 'S/.', name: 'Peruvian Sol',         nameCn: '秘鲁索尔',         decimals: 2 },
  COP: { code: 'COP', symbol: 'COL$',name: 'Colombian Peso',       nameCn: '哥伦比亚比索',     decimals: 2 },
  AUD: { code: 'AUD', symbol: 'A$',  name: 'Australian Dollar',    nameCn: '澳元',             decimals: 2 },
  CAD: { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar',      nameCn: '加元',             decimals: 2 },
  HKD: { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar',     nameCn: '港币',             decimals: 2 },
  SGD: { code: 'SGD', symbol: 'S$',  name: 'Singapore Dollar',     nameCn: '新加坡元',         decimals: 2 },
  NZD: { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar',   nameCn: '新西兰元',         decimals: 2 },
  PLN: { code: 'PLN', symbol: 'zł',  name: 'Polish Zloty',         nameCn: '波兰兹罗提',       decimals: 2 },
  THB: { code: 'THB', symbol: '฿',   name: 'Thai Baht',            nameCn: '泰铢',             decimals: 2 },
  PHP: { code: 'PHP', symbol: '₱',   name: 'Philippine Peso',      nameCn: '菲律宾比索',       decimals: 2 },
  MYR: { code: 'MYR', symbol: 'RM',  name: 'Malaysian Ringgit',    nameCn: '马来西亚林吉特',   decimals: 2 },
  IDR: { code: 'IDR', symbol: 'Rp',  name: 'Indonesian Rupiah',    nameCn: '印尼盾',           decimals: 0 },
  ZAR: { code: 'ZAR', symbol: 'R',   name: 'South African Rand',   nameCn: '南非兰特',         decimals: 2 },
  AED: { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham',           nameCn: '阿联酋迪拉姆',     decimals: 2 },
  SAR: { code: 'SAR', symbol: '﷼',   name: 'Saudi Riyal',          nameCn: '沙特里亚尔',       decimals: 2 },
  ILS: { code: 'ILS', symbol: '₪',   name: 'Israeli Shekel',       nameCn: '以色列新谢克尔',   decimals: 2 },
  AZN: { code: 'AZN', symbol: '₼',   name: 'Azerbaijani Manat',    nameCn: '阿塞拜疆马纳特',   decimals: 2 },
};

/** 货币代码 → CurrencyConfig 快速查找 */
export const CURRENCY_CONFIG_MAP: Record<string, CurrencyConfig> = CURRENCY_CONFIGS;

/** 货币符号 → 货币代码映射 */
export const SYMBOL_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.values(CURRENCY_CONFIGS).map((c) => [c.symbol, c.code]),
);

// ── 工具函数 ──

/** 获取区域信息 */
export function getRegionInfo(code: string): RegionInfo | undefined {
  return STEAM_REGIONS.find((r) => r.code === code);
}

/** 获取区域显示名称（含国旗） */
export function getRegionDisplayName(code: string): string {
  const region = getRegionInfo(code);
  return region ? `${region.flag} ${region.name}` : code;
}

/** 获取货币信息 */
export function getCurrencyInfo(code: string): CurrencyConfig | undefined {
  return CURRENCY_CONFIGS[code];
}

/** 获取货币符号 */
export function getCurrencySymbol(code: string): string {
  return CURRENCY_CONFIGS[code]?.symbol ?? code;
}

/** 获取货币中文名称 */
export function getCurrencyNameCn(code: string): string {
  return CURRENCY_CONFIGS[code]?.nameCn ?? code;
}
