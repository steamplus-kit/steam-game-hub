import { CURRENCY_CONFIG } from '@steam/data-core';
import { useSettingsStore } from '../store/settingsStore';

const EUR = CURRENCY_CONFIG.EUR;

const API_URL = 'https://api.exchangerate-api.com';
/** 无需 API Key 的公共汇率源（exchangerate-api 主站不可用时的兜底） */
const PUBLIC_API_URL = 'https://open.er-api.com/v6/latest';
const CACHE_KEY = 'steam-hub-exchange-rates-v1';
const CACHE_VERSION = 'v1';
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

interface CachedRates {
  rates: Record<string, number>;
  timestamp: number;
  version: string;
  baseCurrency: string;
}

export class ExchangeRateService {
  private rates: Map<string, number> = new Map();
  private baseCurrency: string;
  private lastFetch = 0;
  private cacheKey: string;

  constructor(baseCurrency: string = EUR.code) {
    this.baseCurrency = baseCurrency;
    this.cacheKey = `${CACHE_KEY}-${baseCurrency}`;
  }

  async getRate(currency: string): Promise<number> {
    const now = Date.now();
    if (this.rates.size === 0 || now - this.lastFetch > CACHE_TTL) {
      await this.fetchRates();
    }
    const rate = this.rates.get(currency);
    if (rate === undefined) {
      throw new Error(`Exchange rate not available for ${currency}`);
    }
    return rate;
  }

  async convert(amount: number, from: string, to: string): Promise<number> {
    if (from === to) return amount;
    // 获取以 baseCurrency 为基准的汇率
    const fromRate = await this.getRate(from); // 1 baseCurrency = X from
    const toRate = await this.getRate(to);     // 1 baseCurrency = X to
    // 先将 from 转为 baseCurrency，再转为 to
    return (amount / fromRate) * toRate;
  }

  getBaseCurrency(): string {
    return this.baseCurrency;
  }

  async updateRates(rates: Record<string, number>): Promise<void> {
    this.rates = new Map(Object.entries(rates));
    this.lastFetch = Date.now();
  }

  async importRatesFromCsv(csv: string): Promise<void> {
    try {
      const lines = csv.split('\n').filter((line) => line.trim() !== '');
      if (lines.length < 2) {
        throw new Error('CSV file must have at least a header and one data row');
      }

      const headers = lines[0].split(',').map((h) => h.trim());
      const codeIndex = headers.findIndex((h) => h.toLowerCase() === 'code');
      const rateIndex = headers.findIndex((h) => h.toLowerCase() === 'rate');

      if (codeIndex === -1 || rateIndex === -1) {
        throw new Error('CSV must have "code" and "rate" columns');
      }

      const rates: Record<string, number> = {};
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map((v) => v.trim());
        if (values.length > Math.max(codeIndex, rateIndex)) {
          const code = values[codeIndex];
          const rate = parseFloat(values[rateIndex]);
          if (code && !isNaN(rate)) {
            rates[code] = rate;
          }
        }
      }

      if (Object.keys(rates).length === 0) {
        throw new Error('No valid rates found in CSV');
      }

      await this.updateRates(rates);
      localStorage.setItem(this.cacheKey, JSON.stringify({
        rates,
        timestamp: Date.now(),
        version: CACHE_VERSION,
        baseCurrency: this.baseCurrency,
      }));
    } catch (error) {
      throw new Error(`Failed to parse CSV: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async clearCache(): Promise<void> {
    this.rates = new Map();
    this.lastFetch = 0;
    localStorage.removeItem(this.cacheKey);
  }

  getCacheStatus(): { size: number; lastFetch: number; isExpired: boolean } {
    const now = Date.now();
    return {
      size: this.rates.size,
      lastFetch: this.lastFetch,
      isExpired: now - this.lastFetch > CACHE_TTL,
    };
  }

  private async fetchRates(): Promise<void> {
    try {
      const cached = localStorage.getItem(this.cacheKey);
      if (cached) {
        const { rates, timestamp, version, baseCurrency } = JSON.parse(cached) as CachedRates;
        const now = Date.now();
        if (version === CACHE_VERSION && now - timestamp < CACHE_TTL && baseCurrency === this.baseCurrency) {
          this.rates = new Map(Object.entries(rates));
          this.lastFetch = timestamp;
          return;
        }
      }

      const apiKey =
        useSettingsStore.getState().settings.integration?.exchangeRateApiKey?.trim() || '';

      // 有用户配置的 Key 时走 exchangerate-api；否则使用无需 Key 的公共汇率源。
      // 密钥不再硬编码进构建产物，避免随客户端分发导致额度盗刷。
      const requestUrl = apiKey
        ? `${API_URL}/v4/latest/${this.baseCurrency}?apiKey=${encodeURIComponent(apiKey)}`
        : `${PUBLIC_API_URL}/${this.baseCurrency}`;

      const response = await fetch(requestUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch rates: ${response.status}`);
      }

      const data = await response.json();
      if (data.result === 'success') {
        this.rates = new Map(Object.entries(data.rates));
        this.lastFetch = Date.now();

        localStorage.setItem(this.cacheKey, JSON.stringify({
          rates: data.rates,
          timestamp: this.lastFetch,
          version: CACHE_VERSION,
          baseCurrency: this.baseCurrency,
        }));
      } else {
        throw new Error('API request was not successful');
      }
    } catch (error) {
      console.error('Failed to fetch exchange rates:', error);
      if (this.rates.size > 0) {
        return;
      }
      throw error;
    }
  }
}
