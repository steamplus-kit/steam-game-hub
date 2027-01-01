/**
 * Steam 多区域价格映射配置
 * 与主应用保持一致的区域配置
 */

export interface RegionInfo {
  code: string;
  name: string;
  flag: string;
  currency: string;
  /** Steam Store API 的 cc 参数 */
  cc: string;
}

/** Steam 常用低价区域列表（16个，与 ALL.csv 对齐） */
export const STEAM_REGIONS: RegionInfo[] = [
  { code: 'CN', name: '中国', flag: '🇨🇳', currency: 'CNY', cc: 'cn' },
  { code: 'RU', name: '俄罗斯', flag: '🇷🇺', currency: 'RUB', cc: 'ru' },
  { code: 'KZ', name: '哈萨克斯坦', flag: '🇰🇿', currency: 'KZT', cc: 'kz' },
  { code: 'UA', name: '乌克兰', flag: '🇺🇦', currency: 'UAH', cc: 'ua' },
  { code: 'SA', name: '南亚', flag: '🌏', currency: 'USD', cc: 'sa' },
  { code: 'TR', name: '土耳其', flag: '🇹🇷', currency: 'TRY', cc: 'tr' },
  { code: 'AR', name: '阿根廷', flag: '🇦🇷', currency: 'ARS', cc: 'ar' },
  { code: 'AZ', name: '阿塞拜疆', flag: '🇦🇿', currency: 'USD', cc: 'az' },
  { code: 'BR', name: '巴西', flag: '🇧🇷', currency: 'BRL', cc: 'br' },
  { code: 'IN', name: '印度', flag: '🇮🇳', currency: 'INR', cc: 'in' },
  { code: 'ID', name: '印尼', flag: '🇮🇩', currency: 'IDR', cc: 'id' },
  { code: 'VN', name: '越南', flag: '🇻🇳', currency: 'VND', cc: 'vn' },
  { code: 'PH', name: '菲律宾', flag: '🇵🇭', currency: 'PHP', cc: 'ph' },
  { code: 'HK', name: '中国香港', flag: '🇭🇰', currency: 'HKD', cc: 'hk' },
  { code: 'JP', name: '日本', flag: '🇯🇵', currency: 'JPY', cc: 'jp' },
  { code: 'CL', name: '智利', flag: '🇨🇱', currency: 'CLP', cc: 'cl' },
];

/** 区域代码 -> 中文名称 */
export const REGION_CODE_NAME: Record<string, string> = Object.fromEntries(
  STEAM_REGIONS.map((r) => [r.code, r.name]),
);

/** 区域代码 -> 国旗 Emoji */
export const REGION_FLAGS: Record<string, string> = Object.fromEntries(
  STEAM_REGIONS.map((r) => [r.code, r.flag]),
);

/** 区域代码 -> 货币代码 */
export const REGION_CURRENCY_MAP: Record<string, string> = Object.fromEntries(
  STEAM_REGIONS.map((r) => [r.code, r.currency]),
);

/** 默认多区域同步列表（按低价优先级排序） */
export const DEFAULT_SYNC_REGIONS = ['CN', 'KZ', 'UA', 'TR', 'AR', 'IN', 'BR', 'RU'];

/** CSV 列名关键词 -> 区域代码映射 */
export const REGION_KEYWORD_MAP: Record<string, string> = {
  '中国': 'CN', 'CNY': 'CN',
  '俄罗斯': 'RU', 'RUB': 'RU',
  '哈萨克斯坦': 'KZ', 'KZT': 'KZ',
  '乌克兰': 'UA', 'UAH': 'UA',
  '南亚': 'SA', 'South Asia': 'SA',
  '土耳其': 'TR', 'TRY': 'TR',
  '阿根廷': 'AR', 'ARS': 'AR',
  '阿塞拜疆': 'AZ', 'Azerbaijan': 'AZ',
  '巴西': 'BR', 'BRL': 'BR',
  '印度': 'IN', 'INR': 'IN',
  '印尼': 'ID', 'IDR': 'ID',
  '越南': 'VN', 'VND': 'VN',
  '菲律宾': 'PH', 'PHP': 'PH',
  '中国香港': 'HK', 'HKD': 'HK',
  '日本': 'JP', 'JPY': 'JP',
  '智利': 'CL', 'CLP': 'CL',
};

/** 获取区域信息 */
export function getRegionInfo(code: string): RegionInfo | undefined {
  return STEAM_REGIONS.find((r) => r.code === code);
}

/** 获取区域显示名称（含国旗） */
export function getRegionDisplayName(code: string): string {
  const region = getRegionInfo(code);
  return region ? `${region.flag} ${region.name}` : code;
}
