/**
 * 汇率服务 — 增强版
 *
 * 提供多货币到 CNY 的汇率转换能力：
 * - fetchExchangeRates()  — 从远程 API 获取最新汇率
 * - getRateToCNY()        — 获取某货币到 CNY 的汇率
 * - convertToCNY()        — 货币转换
 * - startAutoSync()       — 自动定时同步
 * - 汇率缓存管理
 *
 * 数据源优先级：
 *  1. AugmentedSteam API
 *  2. ExchangeRate API
 *  3. 缓存
 */

import { EXCHANGE_RATE_TTL, DEFAULT_BASE_CURRENCY } from '@steam/shared';
import { getTauriInvoke } from '../lib/tauri';

// ═══ 类型定义 ═══

/** 汇率缓存数据结构 */
export interface ExchangeRateCache {
  rates: Record<string, number>;
  updatedAt: number;
  source: string;
}

/** 单条汇率信息 */
export interface RateInfo {
  code: string;
  region: string;
  rateToCNY: number;
  ratePerCNY: number;
}

/** 汇率来源类型 */
export type RateSource =
  | 'api:augmented-steam'
  | 'api:er-api'
  | 'cache'
  | 'unknown';

/** CSV 解析结果 */
export interface CSVParseResult {
  rates: Record<string, number>;
  regions: Record<string, string>;
  ratesPerCNY: Record<string, number>;
  count: number;
}

// ═══ 常量 ═══

const RATE_STORAGE_KEY = 'exchange-rates-data';
const RATE_TS_KEY = 'exchange-rates-ts';
const RATE_SOURCE_KEY = 'exchange-rates-source';
const RATE_REGION_KEY = 'exchange-rates-regions';
const AUTO_SYNC_INTERVAL = 3600000; // 1 小时

/** 汇率变更事件名 */
export const RATE_UPDATED_EVENT = 'exchange-rates-updated';

/** 货币代码 → 国家/地区中文名称映射 */
export const CURRENCY_REGION_MAP: Record<string, string> = {
  CNY: '中国', AED: '阿联酋', ARS: '阿根廷', AUD: '澳大利亚', BRL: '巴西',
  CAD: '加拿大', CHF: '瑞士', CLP: '智利', COP: '哥伦比亚', CRC: '哥斯达黎加',
  CZK: '捷克', DKK: '丹麦', EUR: '欧元区', GBP: '英国', HKD: '中国香港',
  HUF: '匈牙利', IDR: '印度尼西亚', ILS: '以色列', INR: '印度', JPY: '日本',
  KRW: '韩国', KWD: '科威特', KZT: '哈萨克斯坦', MXN: '墨西哥', MYR: '马来西亚',
  NOK: '挪威', NZD: '新西兰', PEN: '秘鲁', PHP: '菲律宾', PLN: '波兰',
  QAR: '卡塔尔', RUB: '俄罗斯', SAR: '沙特阿拉伯', SEK: '瑞典', SGD: '新加坡',
  THB: '泰国', TRY: '土耳其', TWD: '中国台湾', UAH: '乌克兰', USD: '美国',
  VND: '越南', ZAR: '南非',
};

/** Steam 常用货币列表 */
export const STEAM_COMMON_CURRENCIES = [
  'CNY', 'USD', 'EUR', 'GBP', 'JPY', 'KRW', 'TWD', 'HKD', 'AUD', 'CAD',
  'BRL', 'RUB', 'TRY', 'ARS', 'MXN', 'THB', 'MYR', 'SGD', 'NZD', 'INR',
  'PLN', 'CZK', 'HUF', 'NOK', 'SEK', 'DKK', 'CHF', 'CLP', 'COP', 'PEN',
  'ZAR', 'IDR', 'PHP', 'VND', 'SAR', 'AED', 'QAR', 'KWD', 'UAH', 'KZT',
  'ILS', 'CRC',
];

// ═══ 存储层 ═══

function loadCachedRates(): ExchangeRateCache | null {
  try {
    const data = localStorage.getItem(RATE_STORAGE_KEY);
    const ts = parseInt(localStorage.getItem(RATE_TS_KEY) || '0', 10);
    if (!data || !ts) return null;
    const parsed = JSON.parse(data) as Record<string, number>;
    const source = localStorage.getItem(RATE_SOURCE_KEY) || 'cache';
    return { rates: parsed, updatedAt: ts, source };
  } catch {
    return null;
  }
}

function saveCachedRates(rates: Record<string, number>, source: RateSource = 'cache', regions?: Record<string, string>): void {
  try {
    localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(rates));
    localStorage.setItem(RATE_TS_KEY, String(Date.now()));
    localStorage.setItem(RATE_SOURCE_KEY, source);
    if (regions) {
      localStorage.setItem(RATE_REGION_KEY, JSON.stringify(regions));
    }
  } catch {
    // localStorage 不可用时静默失败
  }
  window.dispatchEvent(
    new CustomEvent(RATE_UPDATED_EVENT, { detail: { source, count: Object.keys(rates).length } }),
  );
}

function loadCachedRegions(): Record<string, string> {
  try {
    const data = localStorage.getItem(RATE_REGION_KEY);
    return data ? (JSON.parse(data) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** 检查缓存是否已过期 */
export function isRatesExpired(): boolean {
  const ts = parseInt(localStorage.getItem(RATE_TS_KEY) || '0', 10);
  return Date.now() - ts >= EXCHANGE_RATE_TTL;
}

/** 获取上次更新时间 */
export function getLastUpdateTime(): number {
  return parseInt(localStorage.getItem(RATE_TS_KEY) || '0', 10);
}

/** 获取上次更新来源 */
export function getLastUpdateSource(): string {
  return localStorage.getItem(RATE_SOURCE_KEY) || 'unknown';
}

/** 获取缓存的货币数量 */
export function getCachedCurrencyCount(): number {
  const cache = loadCachedRates();
  return cache ? Object.keys(cache.rates).length : 0;
}

// ═══ 远程获取 ═══

async function fetchFromAugmentedSteam(): Promise<Record<string, number> | null> {
  try {
    const resp = await fetch('https://api.augmentedsteam.com/rates/v1');
    if (!resp.ok) return null;
    // 检查 Content-Type 是否为 JSON
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      console.warn(`[汇率服务] AugmentedSteam 返回了非 JSON 响应 (Content-Type: ${contentType})`);
      return null;
    }
    const data = await resp.json() as {
      data?: { CNY?: Record<string, number> };
      rates?: Record<string, number>;
    };
    if (data.data && data.data.CNY) {
      const cnyRates = data.data.CNY;
      const result: Record<string, number> = { CNY: 1 };
      for (const [code, rate] of Object.entries(cnyRates)) {
        result[code] = 1 / rate;
      }
      return result;
    }
    if (data.rates) return data.rates;
    return null;
  } catch {
    return null;
  }
}

async function fetchFromErApi(): Promise<Record<string, number> | null> {
  try {
    const resp = await fetch('https://open.er-api.com/v6/latest/CNY');
    if (!resp.ok) return null;
    // 检查 Content-Type 是否为 JSON
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      console.warn(`[汇率服务] ExchangeRate API 返回了非 JSON 响应 (Content-Type: ${contentType})`);
      return null;
    }
    const data = await resp.json() as { rates?: Record<string, number> };
    if (data.rates) {
      const result: Record<string, number> = { CNY: 1 };
      for (const [code, rate] of Object.entries(data.rates)) {
        result[code] = 1 / rate;
      }
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 从远程 API 获取最新汇率并缓存
 * @returns 汇率数据，失败返回 null
 */
export async function fetchExchangeRates(): Promise<Record<string, number> | null> {
  let rates = await fetchFromAugmentedSteam();
  let source: RateSource = 'api:augmented-steam';
  if (!rates) {
    rates = await fetchFromErApi();
    source = 'api:er-api';
  }
  if (rates) {
    saveCachedRates(rates, source);
  }
  return rates;
}

/**
 * 确保汇率数据可用（过期则自动更新）
 */
export async function ensureRatesAvailable(): Promise<void> {
  const cache = loadCachedRates();
  if (!cache || isRatesExpired()) {
    await fetchExchangeRates();
  }
}

// ═══ 转换核心 ═══

/**
 * 获取某货币到 CNY 的汇率
 * @returns 1 单位该货币 = X CNY，CNY 本身返回 1
 */
export function getRateToCNY(currencyCode: string): number | null {
  const code = currencyCode.toUpperCase();
  if (code === 'CNY' || code === 'RMB') return 1;

  const cache = loadCachedRates();
  if (!cache) return null;

  return cache.rates[code] ?? null;
}

/**
 * 将指定货币金额转换为 CNY
 * @returns CNY 金额，失败返回 null
 */
export function convertToCNY(amount: number, currencyCode: string): number | null {
  const rate = getRateToCNY(currencyCode);
  if (rate === null) return null;
  return Math.round(amount * rate * 100) / 100;
}

/**
 * 格式化 CNY 金额
 */
export function formatCNY(amount: number): string {
  return `¥${amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ═══ 货币识别 ═══

/** 货币符号 → ISO 4217 代码映射 */
export const SYMBOL_MAP: Record<string, string> = {
  'CLP$': 'CLP', 'COL$': 'COP', 'Mex$': 'MXN', 'CDN$': 'CAD', 'ARS$': 'ARS',
  'NT$': 'TWD', 'HK$': 'HKD', 'NZ$': 'NZD', 'R$': 'BRL', 'A$': 'AUD', 'S$': 'SGD',
  'US$': 'USD', 'pуб': 'RUB', 'zl': 'PLN',
  '€': 'EUR', '£': 'GBP', '¥': 'CNY', '$': 'USD',
  '₩': 'KRW', '₹': 'INR', '₫': 'VND', '₱': 'PHP',
  '฿': 'THB', '₽': 'RUB',
};

/**
 * 从金额文本中提取货币符号
 */
export function extractCurrencySymbol(text: string): string | null {
  const symbols = Object.keys(SYMBOL_MAP).sort((a, b) => b.length - a.length);
  for (const symbol of symbols) {
    if (text.includes(symbol)) return symbol;
  }
  return null;
}

/**
 * 智能识别文本中的货币代码
 */
export function detectCurrencyFromText(text: string): string | null {
  // 优先匹配 3 位 ISO 代码
  const matches = text.match(/\b[A-Z]{3}\b/g);
  if (matches) {
    const cache = loadCachedRates();
    for (const code of matches) {
      if (code === 'CNY' || code === 'RMB') return 'CNY';
      if (cache && cache.rates[code]) return code;
    }
  }

  // 符号匹配
  const symbol = extractCurrencySymbol(text);
  if (symbol) {
    return SYMBOL_MAP[symbol] ?? null;
  }

  return null;
}

/**
 * 从金额字符串中提取数值
 */
export function extractAmount(text: string): number {
  const cleaned = text.replace(/\(约.*?CNY\)/g, '').trim();
  const match = cleaned.match(/-?[\d][\d.,]*/);
  if (!match) return 0;

  let numStr = match[0];
  if (numStr.includes('.') && numStr.includes(',')) {
    const lastDot = numStr.lastIndexOf('.');
    const lastComma = numStr.lastIndexOf(',');
    if (lastComma > lastDot) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  } else if (numStr.includes(',')) {
    if (/,[\d]{2}$/.test(numStr)) {
      numStr = numStr.replace(/,/g, '.');
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  }
  return parseFloat(numStr) || 0;
}

// ═══ CSV 解析与导入 ═══

/**
 * 解析 CSV 文本为汇率数据
 * 支持格式: currency_code,region_cn,rate_per_1_cny,rate_per_1_unit_to_cny
 */
export function parseCSV(csvText: string): CSVParseResult | null {
  const lines = csvText.trim().split('\n').filter((l) => l.trim());
  if (lines.length < 2) return null;

  const header = lines[0].toLowerCase();
  if (!header.includes('currency_code')) return null;

  const rates: Record<string, number> = { CNY: 1 };
  const regions: Record<string, string> = { CNY: DEFAULT_BASE_CURRENCY };
  const ratesPerCNY: Record<string, number> = { CNY: 1 };
  let count = 0;

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',');
    if (parts.length < 4) continue;

    const code = parts[0].trim().toUpperCase();
    const region = parts[1].trim();
    const per1CNY = parseFloat(parts[2]);
    const per1UnitToCNY = parseFloat(parts[3]);

    if (!code || isNaN(per1UnitToCNY) || per1UnitToCNY <= 0) continue;

    rates[code] = per1UnitToCNY;
    regions[code] = region;
    ratesPerCNY[code] = per1CNY;
    count++;
  }

  return count > 0 ? { rates, regions, ratesPerCNY, count } : null;
}

/**
 * 从 CSV 文件文本导入汇率
 * @returns 导入的货币数量，失败返回 0
 */
export function importRatesFromCSV(csvText: string): number {
  const result = parseCSV(csvText);
  if (!result) return 0;

  saveCachedRates(result.rates, 'cache', result.regions);
  return result.count;
}

/**
 * 将当前缓存的汇率导出为 CSV 格式
 * @returns CSV 文本，无缓存返回 null
 */
export function exportRatesToCSV(): string | null {
  const cache = loadCachedRates();
  if (!cache) return null;

  const regions = loadCachedRegions();
  const header = 'currency_code,region_cn,rate_per_1_cny,rate_per_1_unit_to_cny';
  const codes = Object.keys(cache.rates).sort();
  const rows: string[] = [];

  for (const code of codes) {
    const rateToCNY = cache.rates[code];
    const ratePerCNY = rateToCNY > 0 ? 1 / rateToCNY : 0;
    const region = regions[code] || CURRENCY_REGION_MAP[code] || '(未知地区)';
    rows.push(`${code},${region},${ratePerCNY.toFixed(6)},${rateToCNY.toFixed(6)}`);
  }

  return [header, ...rows].join('\n');
}

// ═══ 汇率信息查询 ═══

/**
 * 获取某货币的完整汇率信息
 */
export function getRateInfo(currencyCode: string): RateInfo | null {
  const code = currencyCode.toUpperCase();
  if (code === 'CNY' || code === 'RMB') {
    return { code: 'CNY', region: '中国', rateToCNY: 1, ratePerCNY: 1 };
  }

  const cache = loadCachedRates();
  if (!cache || !cache.rates[code]) return null;

  const rateToCNY = cache.rates[code];
  const regions = loadCachedRegions();
  return {
    code,
    region: regions[code] || CURRENCY_REGION_MAP[code] || '(未知地区)',
    rateToCNY,
    ratePerCNY: rateToCNY > 0 ? 1 / rateToCNY : 0,
  };
}

/**
 * 获取所有已缓存汇率的详细信息列表
 */
export function getAllRatesInfo(filter: 'all' | 'steam' = 'steam'): RateInfo[] {
  const cache = loadCachedRates();
  if (!cache) return [];

  const regions = loadCachedRegions();
  const codes =
    filter === 'steam'
      ? STEAM_COMMON_CURRENCIES.filter((c) => cache.rates[c] != null)
      : Object.keys(cache.rates).sort();

  return codes.map((code) => ({
    code,
    region: regions[code] || CURRENCY_REGION_MAP[code] || '(未知地区)',
    rateToCNY: cache.rates[code],
    ratePerCNY: cache.rates[code] > 0 ? 1 / cache.rates[code] : 0,
  }));
}

/**
 * 获取汇率来源的中文描述
 */
export function getSourceLabel(source: string): string {
  const map: Record<string, string> = {
    'api:augmented-steam': 'AugmentedSteam API',
    'api:er-api': 'ExchangeRate API',
    'cache': '缓存',
    'unknown': '未知来源',
  };
  return map[source] || source;
}

// ═══ 自动同步管理 ═══

let autoSyncTimer: ReturnType<typeof setInterval> | null = null;

/**
 * 启动自动定时同步汇率
 * @param intervalMs 同步间隔（毫秒），默认 1 小时
 */
export function startAutoSync(intervalMs: number = AUTO_SYNC_INTERVAL): void {
  stopAutoSync();
  autoSyncTimer = setInterval(async () => {
    console.log('[ExchangeRate] 自动同步汇率...');
    const rates = await fetchExchangeRates();
    if (rates) {
      console.log(`[ExchangeRate] 自动同步成功: ${Object.keys(rates).length} 种货币`);
    } else {
      console.warn('[ExchangeRate] 自动同步失败');
    }
  }, intervalMs);
}

/**
 * 停止自动同步
 */
export function stopAutoSync(): void {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
}

/**
 * 检查自动同步是否运行中
 */
export function isAutoSyncRunning(): boolean {
  return autoSyncTimer !== null;
}

// ═══ 汇率变更监听 ═══

/**
 * 监听汇率更新事件
 * @param callback 回调函数
 * @returns 取消监听的函数
 */
export function onRatesUpdated(
  callback: (detail: { source: string; count: number }) => void,
): () => void {
  const handler = (e: Event) => {
    const detail = (e as CustomEvent).detail as { source: string; count: number };
    callback(detail);
  };
  window.addEventListener(RATE_UPDATED_EVENT, handler);
  return () => window.removeEventListener(RATE_UPDATED_EVENT, handler);
}

// ═══ 用户 Steam 地区检测 ═══

export interface SteamUserRegion {
  region: string;
  currency: string;
  language: string;
  source: string;
}

/**
 * 获取当前 Steam 用户的地区信息（通过 Tauri 后端读取本地 Steam 配置）
 * 用于辅助判断消费记录的货币类型（特别是 ¥ 符号歧义等场景）
 *
 * 非 Tauri 环境返回默认值 { region: 'CN', currency: 'CNY' }
 */
export async function getSteamUserRegion(): Promise<SteamUserRegion> {
  try {
    const invoke = await getTauriInvoke();
    if (invoke) {
      const result = await invoke('get_steam_user_region') as SteamUserRegion;
      return result;
    }
  } catch (e) {
    console.warn('[ExchangeRate] 获取 Steam 地区信息失败:', e);
  }
  return { region: 'CN', currency: 'CNY', language: 'schinese', source: 'default' };
}
