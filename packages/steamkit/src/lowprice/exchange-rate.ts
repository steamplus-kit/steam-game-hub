/**
 * 统一汇率服务
 *
 * 多数据源优先级：
 *  1. AugmentedSteam API (api.augmentedsteam.com/rates/v1)
 *  2. ExchangeRate API (open.er-api.com/v6/latest/CNY)
 *  3. 静态回退汇率
 *
 * 支持：
 *  - 自动过期刷新 (1小时 TTL)
 *  - 外部存储适配 (StorageAdapter 接口)
 *  - 变更事件通知
 *
 * @module lowprice/exchange-rate
 */

import { fetchRates, extractRateToCNY } from './augmented-steam-client.js';
import type { ExchangeRateSource } from './types.js';

// ── 常量 ──

const RATE_TTL_MS = 3600_000; // 1 小时
const ER_API_URL = 'https://open.er-api.com/v6/latest/CNY';

// ── 静态回退汇率 (2024年参考值) ──

const STATIC_FALLBACK_RATES: Record<string, number> = {
  CNY: 1, USD: 7.25, EUR: 7.85, GBP: 9.15, JPY: 0.048, KRW: 0.0053,
  RUB: 0.079, AUD: 4.72, CAD: 5.32, BRL: 1.28, INR: 0.086,
  TRY: 0.22, ARS: 0.0072, KZT: 0.015, UAH: 0.17, VND: 0.00029,
  IDR: 0.00045, PHP: 0.13, THB: 0.20, MYR: 1.54, SGD: 5.38,
  HKD: 0.93, TWD: 0.22, NZD: 4.43, CLP: 0.0078, COP: 0.0017,
  PEN: 1.94, ZAR: 0.40, PLN: 1.81, MXN: 0.42, SAR: 1.93,
  AED: 1.97, ILS: 1.99, CZK: 0.31, CHF: 8.12, NOK: 0.68,
  SEK: 0.69, DKK: 1.05, HUF: 0.020, RON: 1.58, BGN: 4.01,
  HRK: 1.04, UYU: 0.18, CRC: 0.014, QAR: 1.99, AZN: 4.26,
};

// ── 存储适配器接口 ──

/** 外部存储适配器，允许消费方自定义存储方式 (localStorage / IndexedDB / 内存) */
export interface StorageAdapter {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
}

/** 默认内存存储 (适合 Node.js / SSR 环境) */
const memoryStore = new Map<string, string>();
const memoryStorageAdapter: StorageAdapter = {
  getItem: (key) => memoryStore.get(key) ?? null,
  setItem: (key, value) => { memoryStore.set(key, value); },
};

// ── 内部状态 ──

let _storage: StorageAdapter = memoryStorageAdapter;
let _rates: Record<string, number> = {};
let _source: ExchangeRateSource = 'none';
let _lastUpdateTs = 0;
let _autoSyncTimer: ReturnType<typeof setInterval> | null = null;

const STORAGE_KEY_RATES = 'steamkit_exchange_rates';
const STORAGE_KEY_TS = 'steamkit_exchange_rates_ts';
const STORAGE_KEY_SOURCE = 'steamkit_exchange_rates_source';

// ── 内部辅助 ──

function isExpired(): boolean {
  return Date.now() - _lastUpdateTs > RATE_TTL_MS;
}

// ── 公共 API ──

/**
 * 配置存储适配器
 * @example
 * ```ts
 * // React 项目使用 localStorage
 * configureStorage({ getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) });
 * ```
 */
export function configureStorage(adapter: StorageAdapter): void {
  _storage = adapter;
}

/**
 * 从存储加载缓存的汇率
 */
export async function loadCachedRates(): Promise<boolean> {
  try {
    const ratesStr = await _storage.getItem(STORAGE_KEY_RATES);
    const tsStr = await _storage.getItem(STORAGE_KEY_TS);
    const sourceStr = await _storage.getItem(STORAGE_KEY_SOURCE);

    if (ratesStr && tsStr) {
      _rates = JSON.parse(ratesStr);
      _lastUpdateTs = Number(tsStr) || 0;
      _source = (sourceStr as ExchangeRateSource) || 'none';
      return Object.keys(_rates).length > 0;
    }
  } catch { /* ignore */ }
  return false;
}

/**
 * 获取汇率数据 (自动过期刷新)
 * 数据源优先级: AugmentedSteam → ExchangeRate API → 静态回退
 */
export async function fetchExchangeRates(): Promise<Record<string, number>> {
  let rates: Record<string, number> = {};
  let source: ExchangeRateSource = 'none';

  // 1. 尝试 AugmentedSteam API
  try {
    const augRates = await fetchRates(['CNY']);
    const cnyRates: Record<string, number> = {};
    for (const [fromCurrency] of Object.entries(augRates)) {
      const rate = extractRateToCNY(augRates, fromCurrency);
      if (rate !== null) {
        cnyRates[fromCurrency] = rate;
      }
    }
    if (Object.keys(cnyRates).length > 10) {
      rates = cnyRates;
      source = 'augmented-steam';
    }
  } catch { /* fall through */ }

  // 2. 尝试 ExchangeRate API
  if (Object.keys(rates).length === 0) {
    try {
      const resp = await fetch(ER_API_URL, { signal: AbortSignal.timeout(10000) });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.rates) {
          const cnyRates: Record<string, number> = {};
          for (const [code, rateToCNY] of Object.entries(data.rates)) {
            if (typeof rateToCNY === 'number' && rateToCNY > 0) {
              cnyRates[code] = 1 / (rateToCNY as number); // er-api 以 CNY 为基准，取倒数
            }
          }
          if (Object.keys(cnyRates).length > 10) {
            rates = cnyRates;
            source = 'er-api';
          }
        }
      }
    } catch { /* fall through */ }
  }

  // 3. 静态回退
  if (Object.keys(rates).length === 0) {
    rates = { ...STATIC_FALLBACK_RATES };
    source = 'none';
  }

  _rates = rates;
  _source = source;
  _lastUpdateTs = Date.now();

  // 持久化
  try {
    await _storage.setItem(STORAGE_KEY_RATES, JSON.stringify(_rates));
    await _storage.setItem(STORAGE_KEY_TS, String(_lastUpdateTs));
    await _storage.setItem(STORAGE_KEY_SOURCE, _source);
  } catch { /* ignore */ }

  return _rates;
}

/**
 * 确保汇率数据可用 (自动过期刷新)
 */
export async function ensureRatesAvailable(): Promise<void> {
  if (Object.keys(_rates).length === 0) {
    await loadCachedRates();
  }
  if (Object.keys(_rates).length === 0 || isExpired()) {
    await fetchExchangeRates();
  }
}

/**
 * 获取指定货币到 CNY 的汇率
 * @returns 汇率 (1 单位外币 = X CNY)，未找到返回 null
 */
export function getRateToCNY(currencyCode: string): number | null {
  if (currencyCode === 'CNY') return 1;
  const rate = _rates[currencyCode];
  return typeof rate === 'number' && rate > 0 ? rate : (STATIC_FALLBACK_RATES[currencyCode] ?? null);
}

/**
 * 将外币金额转换为 CNY
 * @returns CNY 金额，汇率不可用时返回 null
 */
export function convertToCNY(amount: number, currencyCode: string): number | null {
  const rate = getRateToCNY(currencyCode);
  if (rate === null) return null;
  return amount * rate;
}

/**
 * 格式化 CNY 金额
 */
export function formatCNY(amount: number | null | undefined): string {
  if (amount == null || isNaN(amount)) return '—';
  return `¥${amount.toFixed(2)}`;
}

/**
 * 获取当前汇率数据源信息
 */
export function getRateSourceInfo(): { source: ExchangeRateSource; count: number; lastUpdate: number; isExpired: boolean } {
  return {
    source: _source,
    count: Object.keys(_rates).length,
    lastUpdate: _lastUpdateTs,
    isExpired: isExpired(),
  };
}

/**
 * 从 CSV 导入汇率
 * @returns 导入的汇率数量
 */
export function importRatesFromCSV(csvText: string): number {
  const lines = csvText.trim().split('\n');
  let imported = 0;
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length >= 4) {
      const code = cols[0]?.trim();
      const rateToCNY = parseFloat(cols[3]!);
      if (code && !isNaN(rateToCNY) && rateToCNY > 0) {
        _rates[code] = rateToCNY;
        imported++;
      }
    }
  }
  if (imported > 0) {
    _source = 'csv-imported';
    _lastUpdateTs = Date.now();
  }
  return imported;
}

/**
 * 启动自动同步
 * @param intervalMs 同步间隔 (ms)，默认 1 小时
 */
export function startAutoSync(intervalMs: number = RATE_TTL_MS): void {
  stopAutoSync();
  _autoSyncTimer = setInterval(() => {
    if (isExpired()) {
      fetchExchangeRates().catch(() => {});
    }
  }, intervalMs);
}

/**
 * 停止自动同步
 */
export function stopAutoSync(): void {
  if (_autoSyncTimer) {
    clearInterval(_autoSyncTimer);
    _autoSyncTimer = null;
  }
}
