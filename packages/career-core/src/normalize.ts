/**
 * 归一化工具函数集
 *
 * 从 report-dedupe.ts 提取的纯函数，不依赖任何类型或外部库。
 * 用于数据清洗、uid 生成前的字段归一化。
 */

// ═══ 归一化工具 ═══

/**
 * 全角转半角：覆盖全角标点（F2H_MAP）、全角数字/字母（FF10-FF5A）、
 * 以及全角空格（U+3000）等 FF01-FF5E 范围外的常见全角字符
 */
export function fullWidthToHalfWidth(input: string): string {
  const F2H_MAP: Record<string, string> = {
    // Existing
    '－': '-', '＋': '+', '．': '.', '，': ',', '／': '/',
    '（': '(', '）': ')', '：': ':', '；': ';', '！': '!',
    '？': '?', '＃': '#', '＄': '$', '％': '%',
    // Add missing common symbols
    '＝': '=', '＜': '<', '＞': '>', '＠': '@', '＆': '&', '＊': '*',
    '＿': '_', '＾': '^', '｀': '`', '｛': '{', '｝': '}',
    '｜': '|', '～': '~', '＼': '\\', '＂': '"',
    // Full-width space
    '\u3000': ' ',
  };

  let result = '';
  for (const ch of input) {
    const mapped = F2H_MAP[ch];
    if (mapped) {
      result += mapped;
      continue;
    }

    const code = ch.charCodeAt(0);

    // Full-width digits (０-９ → 0-9)
    if (code >= 0xFF10 && code <= 0xFF19) {
      result += String.fromCharCode(code - 0xFF10 + 0x30);
    }
    // Full-width uppercase (Ａ-Ｚ → A-Z)
    else if (code >= 0xFF21 && code <= 0xFF3A) {
      result += String.fromCharCode(code - 0xFF21 + 0x41);
    }
    // Full-width lowercase (ａ-ｚ → a-z)
    else if (code >= 0xFF41 && code <= 0xFF5A) {
      result += String.fromCharCode(code - 0xFF41 + 0x61);
    }
    // Other characters in FF01-FF5E range not covered by F2H_MAP
    else if (code >= 0xFF01 && code <= 0xFF5E) {
      result += String.fromCharCode(code - 0xFEE0);
    }
    else {
      result += ch;
    }
  }
  return result;
}

/**
 * 归一化日期：支持 YYYY-MM-DD / YYYY/MM/DD / 包含时间戳等
 * 输出固定为 YYYY-MM-DD，无法解析时返回空串
 */
export function normalizeDate(input: string | undefined | null): string {
  if (!input) return '';
  const trimmed = String(input).trim();
  // 匹配 YYYY-MM-DD、YYYY/MM/DD、YYYY.MM.DD
  const m = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  return '';
}

/**
 * 归一化金额：从 "¥32.80" / "32.80" / "-¥32.80" / "1,234.56" 等中提取
 * 返回 0 当且仅当解析失败；保留正负号（包括 ¥-/$- 前缀）
 */
export function normalizeAmount(input: string | number | undefined | null): number {
  if (input === null || input === undefined || input === '') return 0;
  if (typeof input === 'number') return input;
  const str = String(input).trim();
  // 负号可能出现在货币符号之前或之后（如 "-¥32.80" / "¥-32.80" / "-32.80"）
  const negative =
    /^[-−–]/.test(str) || /^[¥$€£₩₹]\s*[-−–]/.test(str) || /[-−–]\s*[¥$€£₩₹]/.test(str);
  // 匹配数字（含千分位）+ 可选小数
  const m = str.match(/\d[\d,]*(?:\.\d+)?/);
  if (!m) return 0;
  const n = parseFloat(m[0].replace(/,/g, ''));
  if (isNaN(n)) return 0;
  return negative ? -Math.abs(n) : Math.abs(n);
}

/**
 * 归一化游戏名/物品名：用于 uid 计算
 * 去除 ®™©、全/半角差异、连续空白、尾部空格，统一为小写
 */
export function normalizeItemKey(input: string | undefined | null): string {
  if (!input) return '';
  return fullWidthToHalfWidth(
    String(input)
      .toLowerCase()
      .replace(/[®™©]/g, ''),
  )
    // 归一各类连字符/破折号为半角短横
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-')
    // 归一省略号等标点为空
    .replace(/[\u2026\u00B7\u3001\u3002]/g, '')
    // 去除中英文括号内的版本信息
    .replace(/[\(（][^\)）]*[\)）]/g, '')
    // 去除所有空白
    .replace(/\s+/g, '')
    .trim();
}

/**
 * 归一化分类（消费/入库）
 */
export function normalizeCategory(input: string | undefined | null): string {
  if (!input) return 'other';
  const v = String(input).toLowerCase().trim();
  // 同义词合并
  if (['store', '商店', '商店购买', 'steam 商店', 'steam store'].includes(v)) return 'store';
  if (['retail', '零售', '零售 cdk', 'cdk'].includes(v)) return 'retail';
  if (['gift', '礼物', '礼物赠送', '礼物购买'].includes(v)) return 'gift';
  if (['free', '免费', '免费获取', '免费赠送'].includes(v)) return 'free';
  return v;
}

/**
 * 归一化交易动作
 */
export function normalizeAction(input: string | undefined | null): string {
  if (!input) return '其他';
  const v = String(input).replace(/^\d+\s+/, '').trim();
  return v || '其他';
}

// ═══ 内联货币检测 ═══

/** 货币符号 → ISO 代码映射（报告去重专用子集，避免循环依赖） */
export const DEDUPE_SYMBOL_MAP: Record<string, string> = {
  'CLP$': 'CLP', 'COL$': 'COP', 'Mex$': 'MXN', 'CDN$': 'CAD', 'ARS$': 'ARS',
  'NT$': 'TWD', 'HK$': 'HKD', 'NZ$': 'NZD', 'R$': 'BRL', 'A$': 'AUD', 'S$': 'SGD',
  'US$': 'USD', 'pуб': 'RUB', 'zl': 'PLN',
  '€': 'EUR', '£': 'GBP', '₩': 'KRW', '₹': 'INR', '₫': 'VND', '₱': 'PHP',
  '฿': 'THB', '₽': 'RUB', '₺': 'TRY', '₴': 'UAH', '₸': 'KZT', '₪': 'ILS',
};

/**
 * 从金额文本中检测货币代码（轻量版，无外部依赖）
 * 优先级：ISO 4217 三位码 > 特殊符号组合 > 单字符符号 > ¥/$ 歧义处理
 */
export function detectCurrencyInline(text: string): string | null {
  if (!text) return null;
  // 1. ISO 4217
  const isoMatch = text.match(/\b([A-Z]{3})\b/);
  if (isoMatch && (isoMatch[1] in DEDUPE_SYMBOL_MAP || ['CNY', 'RMB', 'USD', 'EUR', 'GBP', 'JPY'].includes(isoMatch[1]))) {
    return isoMatch[1] === 'RMB' ? 'CNY' : isoMatch[1];
  }
  // 2. 多字符符号优先
  const symbols = Object.keys(DEDUPE_SYMBOL_MAP).sort((a, b) => b.length - a.length);
  for (const symbol of symbols) {
    if (text.includes(symbol)) return DEDUPE_SYMBOL_MAP[symbol];
  }
  // 3. ¥ 歧义处理（默认 CNY，上下文无法区分 JPY）
  if (text.includes('¥')) return 'CNY';
  if (text.includes('$')) return 'USD';
  return null;
}
