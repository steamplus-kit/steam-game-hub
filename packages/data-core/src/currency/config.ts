/**
 * 货币配置
 * 统一两个项目中的货币配置
 */

/** 货币信息 */
export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  nameCn: string;
  flag: string;
  decimal: number;
}

/** 货币配置表 */
export const CURRENCY_CONFIG: Record<string, CurrencyInfo> = {
  CNY: { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', nameCn: '人民币', flag: '🇨🇳', decimal: 2 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', nameCn: '美元', flag: '🇺🇸', decimal: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', nameCn: '欧元', flag: '🇪🇺', decimal: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', nameCn: '英镑', flag: '🇬🇧', decimal: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', nameCn: '日元', flag: '🇯🇵', decimal: 0 },
  KRW: { code: 'KRW', symbol: '₩', name: 'South Korean Won', nameCn: '韩元', flag: '🇰🇷', decimal: 0 },
  RUB: { code: 'RUB', symbol: '₽', name: 'Russian Ruble', nameCn: '俄罗斯卢布', flag: '🇷🇺', decimal: 2 },
  UAH: { code: 'UAH', symbol: '₴', name: 'Ukrainian Hryvnia', nameCn: '乌克兰格里夫纳', flag: '🇺🇦', decimal: 2 },
  KZT: { code: 'KZT', symbol: '₸', name: 'Kazakhstani Tenge', nameCn: '哈萨克斯坦坚戈', flag: '🇰🇿', decimal: 2 },
  TRY: { code: 'TRY', symbol: '₺', name: 'Turkish Lira', nameCn: '土耳其里拉', flag: '🇹🇷', decimal: 2 },
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', nameCn: '印度卢比', flag: '🇮🇳', decimal: 2 },
  BRL: { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', nameCn: '巴西雷亚尔', flag: '🇧🇷', decimal: 2 },
  VND: { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', nameCn: '越南盾', flag: '🇻🇳', decimal: 0 },
  ILS: { code: 'ILS', symbol: '₪', name: 'Israeli Shekel', nameCn: '以色列新谢克尔', flag: '🇮🇱', decimal: 2 },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', nameCn: '澳大利亚元', flag: '🇦🇺', decimal: 2 },
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', nameCn: '加拿大元', flag: '🇨🇦', decimal: 2 },
  CHF: { code: 'CHF', symbol: 'Fr', name: 'Swiss Franc', nameCn: '瑞士法郎', flag: '🇨🇭', decimal: 2 },
  SEK: { code: 'SEK', symbol: 'kr', name: 'Swedish Krona', nameCn: '瑞典克朗', flag: '🇸🇪', decimal: 2 },
  NOK: { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone', nameCn: '挪威克朗', flag: '🇳🇴', decimal: 2 },
  DKK: { code: 'DKK', symbol: 'kr', name: 'Danish Krone', nameCn: '丹麦克朗', flag: '🇩🇰', decimal: 2 },
  PLN: { code: 'PLN', symbol: 'zł', name: 'Polish Zloty', nameCn: '波兰兹罗提', flag: '🇵🇱', decimal: 2 },
  CZK: { code: 'CZK', symbol: 'Kč', name: 'Czech Koruna', nameCn: '捷克克朗', flag: '🇨🇿', decimal: 2 },
  HUF: { code: 'HUF', symbol: 'Ft', name: 'Hungarian Forint', nameCn: '匈牙利福林', flag: '🇭🇺', decimal: 2 },
  RON: { code: 'RON', symbol: 'lei', name: 'Romanian Leu', nameCn: '罗马尼亚列伊', flag: '🇷🇴', decimal: 2 },
  BGN: { code: 'BGN', symbol: 'лв', name: 'Bulgarian Lev', nameCn: '保加利亚列弗', flag: '🇧🇬', decimal: 2 },
  HRK: { code: 'HRK', symbol: 'kn', name: 'Croatian Kuna', nameCn: '克罗地亚库纳', flag: '🇭🇷', decimal: 2 },
  MXN: { code: 'MXN', symbol: 'Mex$', name: 'Mexican Peso', nameCn: '墨西哥比索', flag: '🇲🇽', decimal: 2 },
  ARS: { code: 'ARS', symbol: 'AR$', name: 'Argentine Peso', nameCn: '阿根廷比索', flag: '🇦🇷', decimal: 2 },
  CLP: { code: 'CLP', symbol: 'CL$', name: 'Chilean Peso', nameCn: '智利比索', flag: '🇨🇱', decimal: 0 },
  COP: { code: 'COP', symbol: 'COL$', name: 'Colombian Peso', nameCn: '哥伦比亚比索', flag: '🇨🇴', decimal: 2 },
  PEN: { code: 'PEN', symbol: 'S/.', name: 'Peruvian Sol', nameCn: '秘鲁索尔', flag: '🇵🇪', decimal: 2 },
  ZAR: { code: 'ZAR', symbol: 'R', name: 'South African Rand', nameCn: '南非兰特', flag: '🇿🇦', decimal: 2 },
  NZD: { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', nameCn: '新西兰元', flag: '🇳🇿', decimal: 2 },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', nameCn: '新加坡元', flag: '🇸🇬', decimal: 2 },
  HKD: { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', nameCn: '港元', flag: '🇭🇰', decimal: 2 },
  TWD: { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar', nameCn: '新台币', flag: '🇹🇼', decimal: 2 },
  THB: { code: 'THB', symbol: '฿', name: 'Thai Baht', nameCn: '泰铢', flag: '🇹🇭', decimal: 2 },
  MYR: { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', nameCn: '马来西亚林吉特', flag: '🇲🇾', decimal: 2 },
  IDR: { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', nameCn: '印尼盾', flag: '🇮🇩', decimal: 0 },
  PHP: { code: 'PHP', symbol: '₱', name: 'Philippine Peso', nameCn: '菲律宾比索', flag: '🇵🇭', decimal: 2 },
  AED: { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', nameCn: '阿联酋迪拉姆', flag: '🇦🇪', decimal: 2 },
  SAR: { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', nameCn: '沙特里亚尔', flag: '🇸🇦', decimal: 2 },
  QAR: { code: 'QAR', symbol: '﷼', name: 'Qatari Riyal', nameCn: '卡塔尔里亚尔', flag: '🇶🇦', decimal: 2 },
  EGP: { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', nameCn: '埃及镑', flag: '🇪🇬', decimal: 2 },
  NGN: { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', nameCn: '尼日利亚奈拉', flag: '🇳🇬', decimal: 2 },
  PKR: { code: 'PKR', symbol: '₨', name: 'Pakistani Rupee', nameCn: '巴基斯坦卢比', flag: '🇵🇰', decimal: 2 },
  BDT: { code: 'BDT', symbol: '৳', name: 'Bangladeshi Taka', nameCn: '孟加拉塔卡', flag: '🇧🇩', decimal: 2 },
};

/** 货币符号映射（符号 -> 代码） */
export const SYMBOL_TO_CODE: Record<string, string> = {};
for (const [code, info] of Object.entries(CURRENCY_CONFIG)) {
  SYMBOL_TO_CODE[info.symbol] = code;
  // 处理多个符号映射到同一代码的情况
  if (info.symbol === '¥') {
    SYMBOL_TO_CODE['¥'] = 'CNY'; // 默认 CNY，需要上下文判断
  }
}

/**
 * 获取货币信息
 */
export function getCurrencyInfo(code: string): CurrencyInfo | null {
  return CURRENCY_CONFIG[code.toUpperCase()] || null;
}

/**
 * 获取货币符号
 */
export function getCurrencySymbol(code: string): string {
  const info = getCurrencyInfo(code);
  return info?.symbol || code;
}

/**
 * 获取货币中文名称
 */
export function getCurrencyNameCn(code: string): string {
  const info = getCurrencyInfo(code);
  return info?.nameCn || code;
}

/**
 * 获取货币国旗
 */
export function getCurrencyFlag(code: string): string {
  const info = getCurrencyInfo(code);
  return info?.flag || '';
}

/**
 * 格式化金额
 */
export function formatAmount(amount: number, code: string): string {
  const info = getCurrencyInfo(code);
  if (!info) return `${amount}`;

  const formatted = amount.toFixed(info.decimal);
  return `${info.symbol} ${formatted}`;
}
