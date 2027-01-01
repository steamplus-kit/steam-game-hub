/**
 * Steam 社区市场卡牌价格服务
 *
 * 参考 steam-store-card-prices.user.js 油猴脚本的市场价格抓取方案，
 * 适配 steam-game-hub 的 Web（Vite proxy）/ Tauri（直接 fetch）双形态。
 *
 * 数据来源：
 * 1. Steam 社区市场搜索 API（market/search/render/）— 获取卡牌出售价
 * 2. 市场详情页 HTML — 解析求购价（amtMaxBuyOrder / cBuyOrders）
 *
 * 特性：
 * - 分页抓取（每页 100 条），自动去重排序
 * - 并发控制（求购价查询并发 3）
 * - 重试机制（429/5xx 自动重试 2 次，指数退避）
 * - 费用计算（Steam 交易费 5% + 发行商费 10%，含最低费用规则）
 * - 支持 Web 形态（Vite proxy /api/steamcommunity）和 Tauri 形态（直连）
 */

import { isTauri } from '../lib/tauri';

// ── 常量 ──

/** Steam 社区市场搜索 API */
const MARKET_SEARCH_API = 'https://steamcommunity.com/market/search/render/';
/** 市场详情页基础 URL */
const MARKET_LISTING_PAGE = 'https://steamcommunity.com/market/listings/753/';
/** 市场搜索页基础 URL */
const MARKET_SEARCH_PAGE = 'https://steamcommunity.com/market/search';

/** Steam 交易费百分比 */
const STEAM_TRANSACTION_FEE_PERCENT = 0.05;
/** 默认发行商费百分比 */
const DEFAULT_PUBLISHER_FEE_PERCENT = 0.10;
/** 求购价查询并发数 */
const BUY_ORDER_CONCURRENCY = 3;
/** 请求重试次数 */
const REQUEST_RETRY_COUNT = 2;
/** 请求重试延迟（毫秒） */
const REQUEST_RETRY_DELAY_MS = 800;
/** 请求超时（毫秒） */
const REQUEST_TIMEOUT_MS = 25000;
/** 每页抓取数量 */
const PAGE_SIZE = 100;
/** 单游戏最大卡牌数上限（防止异常数据） */
const MAX_CARDS_PER_GAME = 300;

/** 市场费用规则（最低费用按货币区分） */
const MARKET_FEE_RULES = [
  {
    key: 'minimum-seven-per-part',
    minimumFee: 7,
    currencyCodes: ['CNY', 'HKD'],
    currencyIds: [23, 29],
    countries: ['CN', 'HK'],
    priceTextPatterns: [/\bCNY\b/i, /\bRMB\b/i, /CN¥/i, /人民币|人民幣/, /\bHKD\b/i, /HK\$/i, /港币|港幣/],
    decimalPriceTextPatterns: [/¥|￥/],
  },
] as const;

// ── 类型定义 ──

/** 单张卡牌的市场价格信息 */
export interface CardMarketInfo {
  /** 是否闪卡 */
  foil: boolean;
  /** 卡牌显示名称 */
  name: string;
  /** 市场 hash 名称（唯一标识） */
  hashName: string;
  /** class ID */
  classId: string;
  /** 卡牌类型描述 */
  type: string;
  /** 出售挂单数 */
  listings: number;
  /** 出售价（分） */
  sellPrice: number | null;
  /** 出售价文本（如 "¥ 1.23"） */
  sellPriceText: string;
  /** 到手价（分，扣除费用后） */
  netPrice: number | null;
  /** 发行商费百分比 */
  publisherFeePercent: number;
  /** 价格单位（分/元，如 100 表示 1 元 = 100 分） */
  priceUnit: number;
  /** 最低费用 */
  minimumFee: number;
  /** 市场费用规则 key */
  marketFeeRuleKey: string;
  /** 求购价（分） */
  buyPrice: number | null;
  /** 求购单数 */
  buyOrderCount: number;
  /** 求购价查询是否失败 */
  buyPriceError: boolean;
  /** 求购价查询失败原因 */
  buyPriceErrorMessage?: string;
  /** 卡牌图标 URL */
  iconUrl: string;
  /** 市场详情页 URL */
  marketUrl: string;
}

/** 卡牌组（普通卡 / 闪卡） */
export interface CardGroup {
  /** 是否已查询 */
  queried: boolean;
  /** 是否已查询求购价 */
  buyQueried: boolean;
  /** 卡牌列表 */
  cards: CardMarketInfo[];
}

/** 单个游戏的卡牌市场价格数据 */
export interface GameCardMarketData {
  /** 游戏 App ID */
  appId: number;
  /** 数据更新时间戳（ms） */
  updatedAt: number;
  /** 普通卡组 */
  regular: CardGroup;
  /** 闪卡组 */
  foil: CardGroup;
}

/** 查询选项 */
export interface FetchCardMarketOptions {
  /** 是否查询普通卡出售价 */
  queryRegularCards?: boolean;
  /** 是否查询闪卡出售价 */
  queryFoilCards?: boolean;
  /** 是否查询普通卡求购价 */
  queryRegularBuyOrders?: boolean;
  /** 是否查询闪卡求购价 */
  queryFoilBuyOrders?: boolean;
  /** 中止信号 */
  signal?: AbortSignal;
  /** 进度回调 */
  onProgress?: (done: number, total: number, message: string) => void;
}

// ── 默认选项 ──

const DEFAULT_OPTIONS: Required<Omit<FetchCardMarketOptions, 'signal' | 'onProgress'>> = {
  queryRegularCards: true,
  queryFoilCards: true,
  queryRegularBuyOrders: true,
  queryFoilBuyOrders: true,
};

// ── URL 构建 ──

/**
 * 构建市场搜索 API URL
 * 对应油猴脚本 buildMarketApiUrl
 */
function buildMarketApiUrl(appId: number, foil: boolean, start: number, count: number): string {
  const params = new URLSearchParams();
  params.set('query', '');
  params.set('start', String(start));
  params.set('count', String(count));
  params.set('search_descriptions', '0');
  params.set('sort_column', 'name');
  params.set('sort_dir', 'asc');
  params.set('appid', '753');
  params.set('norender', '1');
  params.append('category_753_Game[]', `tag_app_${appId}`);
  params.append('category_753_item_class[]', 'tag_item_class_2');
  params.append('category_753_cardborder[]', foil ? 'tag_cardborder_1' : 'tag_cardborder_0');
  return `${MARKET_SEARCH_API}?${params.toString()}`;
}

/**
 * 构建市场搜索页 URL（用户可点击跳转）
 */
export function buildMarketPageUrl(appId: number, foil?: boolean): string {
  const params = new URLSearchParams();
  params.set('appid', '753');
  params.append('category_753_Game[]', `tag_app_${appId}`);
  params.append('category_753_item_class[]', 'tag_item_class_2');
  if (typeof foil === 'boolean') {
    params.append('category_753_cardborder[]', foil ? 'tag_cardborder_1' : 'tag_cardborder_0');
  }
  return `${MARKET_SEARCH_PAGE}?${params.toString()}`;
}

/**
 * 构建市场详情页 URL
 */
function buildMarketListingUrl(hashName: string): string {
  return `${MARKET_LISTING_PAGE}${encodeURIComponent(hashName)}`;
}

// ── 请求层（双形态适配） ──

/**
 * 获取请求基础 URL
 *
 * - Web 形态：通过 Vite proxy /api/steamcommunity 访问，规避 CORS
 * - Tauri 形态：直接访问 steamcommunity.com（WebView 无 CORS 限制）
 */
function resolveBaseUrl(originalUrl: string): string {
  if (isTauri()) {
    return originalUrl;
  }
  // Web 形态：将 steamcommunity.com 替换为 Vite proxy 前缀
  return originalUrl.replace('https://steamcommunity.com', '/api/steamcommunity');
}

/** 请求文本（带重试） */
async function requestTextWithRetry(url: string, signal?: AbortSignal): Promise<string> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= REQUEST_RETRY_COUNT; attempt++) {
    if (signal?.aborted) throw new Error('请求已取消');
    try {
      return await requestText(url, signal);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt >= REQUEST_RETRY_COUNT || !shouldRetryRequest(lastError)) break;
      await delay(REQUEST_RETRY_DELAY_MS * (attempt + 1));
    }
  }

  throw lastError || new Error('Steam 市场请求失败');
}

/** 判断是否应重试 */
function shouldRetryRequest(error: Error): boolean {
  return /HTTP (?:429|5\d\d)|网络请求失败|请求超时/.test(error.message);
}

/** 延迟 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 单次请求文本 */
async function requestText(url: string, signal?: AbortSignal): Promise<string> {
  const targetUrl = resolveBaseUrl(url);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  // 合并外部 signal 和超时 signal
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json,text/html,text/plain,*/*' },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Steam 市场请求失败: HTTP ${res.status}`);
    }

    return await res.text();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(signal?.aborted ? '请求已取消' : 'Steam 市场请求超时');
    }
    if (err instanceof Error) throw err;
    throw new Error('Steam 市场网络请求失败');
  } finally {
    clearTimeout(timeoutId);
  }
}

/** 请求并解析 JSON */
async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const text = await requestTextWithRetry(url, signal);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Steam 市场返回了无法解析的数据');
  }
}

// ── 数据规范化 ──

/** 市场搜索 API 单条结果 */
interface MarketSearchItem {
  name?: string;
  hash_name?: string;
  sell_listings?: number | string;
  sell_price?: number | string;
  sell_price_text?: string;
  sale_price_text?: string;
  market_fee?: number;
  asset_description?: {
    classid?: string;
    type?: string;
    market_hash_name?: string;
    market_name?: string;
    name?: string;
    icon_url_large?: string;
    icon_url?: string;
    market_fee?: number;
  };
}

/** 市场搜索 API 响应 */
interface MarketSearchResponse {
  success?: boolean;
  results?: MarketSearchItem[];
  total_count?: number;
  start?: number;
}

/** 从市场搜索结果规范化为 CardMarketInfo */
function normalizeCard(item: MarketSearchItem, foil: boolean): CardMarketInfo | null {
  const desc = item.asset_description || {};
  const hashName = String(item.hash_name || desc.market_hash_name || '').trim();
  if (!hashName) return null;

  const iconPath = desc.icon_url_large || desc.icon_url || '';
  const iconUrl = iconPath ? `https://community.fastly.steamstatic.com/economy/image/${iconPath}/64fx64f` : '';
  const sellPrice = Number.isFinite(Number(item.sell_price)) ? Number(item.sell_price) : null;
  const publisherFeePercent = readPublisherFeeFromItem(item);
  const priceFormat = inferPriceFormat(sellPrice, String(item.sell_price_text || item.sale_price_text || ''));
  const marketFeeRuleKey = priceFormat.marketFeeRuleKey || '';

  return {
    foil,
    name: String(item.name || desc.market_name || desc.name || hashName).trim(),
    hashName,
    classId: String(desc.classid || '').trim(),
    type: String(desc.type || '').trim(),
    listings: parseInt(String(item.sell_listings), 10) || 0,
    sellPrice,
    netPrice: calculateSellerReceives(sellPrice, publisherFeePercent, priceFormat.minimumFee, marketFeeRuleKey),
    publisherFeePercent,
    priceUnit: priceFormat.unit,
    minimumFee: priceFormat.minimumFee,
    marketFeeRuleKey,
    sellPriceText: String(item.sell_price_text || '').trim(),
    buyPrice: null,
    buyOrderCount: 0,
    buyPriceError: false,
    iconUrl,
    marketUrl: buildMarketListingUrl(hashName),
  };
}

/** 从市场结果读取发行商费百分比 */
function readPublisherFeeFromItem(item: MarketSearchItem): number {
  const desc = item.asset_description || {};
  const raw = (item.market_fee ?? desc.market_fee) as number | undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_PUBLISHER_FEE_PERCENT;
}

// ── 费用计算（移植自油猴脚本） ──

/** 钱包信息 */
interface WalletInfo {
  wallet_fee_base: number;
  wallet_fee_percent: number;
  wallet_fee_minimum: number;
  wallet_publisher_fee_percent_default: number;
  wallet_currency?: number;
  wallet_country: string;
  marketFeeRule?: typeof MARKET_FEE_RULES[number] | null;
}

/** 获取模拟钱包信息（Web 环境无 g_rgWalletInfo，使用默认值） */
function getWalletInfo(minimumFee?: number, marketFeeRuleKey?: string): WalletInfo {
  const walletInfo: WalletInfo = {
    wallet_fee_base: 0,
    wallet_fee_percent: STEAM_TRANSACTION_FEE_PERCENT,
    wallet_fee_minimum: minimumFee ?? 1,
    wallet_publisher_fee_percent_default: DEFAULT_PUBLISHER_FEE_PERCENT,
    wallet_country: 'US',
  };
  walletInfo.marketFeeRule = resolveMarketFeeRule({ key: marketFeeRuleKey, walletInfo });
  return walletInfo;
}

/** 获取最低费用 */
function getMinimumFeeForWallet(walletInfo: WalletInfo): number {
  const ruleMinimumFee = Number(walletInfo.marketFeeRule?.minimumFee);
  if (Number.isFinite(ruleMinimumFee) && ruleMinimumFee > 0) return ruleMinimumFee;
  return Number(walletInfo.wallet_fee_minimum) || 1;
}

/** 解析市场费用规则 */
function resolveMarketFeeRule({
  key,
  walletInfo,
}: {
  key?: string;
  walletInfo?: WalletInfo;
}): typeof MARKET_FEE_RULES[number] | null {
  const keyRule = key ? MARKET_FEE_RULES.find((rule) => rule.key === key) : null;
  if (keyRule) return keyRule;

  if (walletInfo) {
    return (
      MARKET_FEE_RULES.find((rule) => {
        const currencyId = Number(walletInfo.wallet_currency);
        const country = walletInfo.wallet_country.toUpperCase();
        // Web 环境无法获取 currencyCode，仅通过 country 匹配
        return (
          (Number.isFinite(currencyId) && (rule.currencyIds as readonly number[]).includes(currencyId)) ||
          (rule.countries as readonly string[]).includes(country)
        );
      }) || null
    );
  }

  return null;
}

/** 是否向上取整费用 */
function shouldRoundFees(_walletInfo: WalletInfo): boolean {
  // Web 环境无法获取 currencyCode，默认向下取整
  return false;
}

/** 计算卖家到手金额（分） */
function calculateSellerReceives(
  buyerPaysCents: number | null,
  publisherFeePercent: number = DEFAULT_PUBLISHER_FEE_PERCENT,
  minimumFee?: number,
  marketFeeRuleKey?: string,
): number | null {
  const amount = Math.round(Number(buyerPaysCents));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const feeInfo = calculateFeeAmount(amount, publisherFeePercent, getWalletInfo(minimumFee, marketFeeRuleKey));
  return amount > feeInfo.fees ? amount - feeInfo.fees : 1;
}

/** 计算费用金额（迭代逼近 Steam 费用算法） */
function calculateFeeAmount(amount: number, publisherFee: number, walletInfo: WalletInfo) {
  publisherFee = publisherFee == null ? 0 : publisherFee;

  let iterations = 0;
  let estimatedReceived = parseInt(
    String((amount - parseInt(String(walletInfo.wallet_fee_base), 10)) /
      (parseFloat(String(walletInfo.wallet_fee_percent)) + parseFloat(String(publisherFee)) + 1)),
    10,
  );
  if (!Number.isFinite(estimatedReceived)) estimatedReceived = amount;
  estimatedReceived = Math.max(1, estimatedReceived);

  let everUndershot = false;
  let fees = calculateAmountToSendForDesiredReceivedAmount(estimatedReceived, publisherFee, walletInfo);

  while (fees.amount !== amount && iterations < 100) {
    if (fees.amount > amount) {
      if (everUndershot) {
        fees = calculateAmountToSendForDesiredReceivedAmount(estimatedReceived - 1, publisherFee, walletInfo);
        fees.steam_fee += amount - fees.amount;
        fees.fees += amount - fees.amount;
        fees.amount = amount;
        break;
      }
      estimatedReceived--;
    } else {
      everUndershot = true;
      estimatedReceived++;
    }

    estimatedReceived = Math.max(1, estimatedReceived);
    fees = calculateAmountToSendForDesiredReceivedAmount(estimatedReceived, publisherFee, walletInfo);
    iterations++;
  }

  return fees;
}

/** 计算给定到手金额时的总费用 */
function calculateAmountToSendForDesiredReceivedAmount(
  receivedAmount: number,
  publisherFee: number,
  walletInfo: WalletInfo,
) {
  const roundFee = shouldRoundFees(walletInfo) ? Math.round : Math.floor;
  const minFee = getMinimumFeeForWallet(walletInfo);
  publisherFee = publisherFee == null ? 0 : publisherFee;

  const steamFee = Math.max(
    roundFee(receivedAmount * parseFloat(String(walletInfo.wallet_fee_percent)) + parseInt(String(walletInfo.wallet_fee_base), 10)),
    minFee,
  );
  const publisherFeeAmount = publisherFee > 0
    ? Math.max(roundFee(receivedAmount * publisherFee), minFee)
    : 0;
  const amountToSend = receivedAmount + steamFee + publisherFeeAmount;

  return {
    steam_fee: steamFee,
    publisher_fee: publisherFeeAmount,
    fees: steamFee + publisherFeeAmount,
    amount: amountToSend,
  };
}

// ── 价格格式推断 ──

/** 价格格式信息 */
interface PriceFormat {
  unit: number;
  decimals: number;
  minimumFee: number;
  marketFeeRuleKey: string;
}

/** 从出售价文本推断价格格式 */
function inferPriceFormat(rawAmount: number | null, sampleText: string): PriceFormat {
  const fallback: PriceFormat = { unit: 100, decimals: 2, minimumFee: 1, marketFeeRuleKey: '' };
  const amount = Number(rawAmount);
  const parsed = parsePriceTextNumber(sampleText);
  if (!Number.isFinite(amount) || amount <= 0 || !parsed || parsed.value <= 0) return fallback;

  const ratio = amount / parsed.value;
  const unit = nearestUnit(ratio);
  const decimals = parsed.decimals;
  const minimumFee = decimals === 0 ? unit : 1;
  return { unit, decimals, minimumFee, marketFeeRuleKey: '' };
}

/** 从价格文本解析数字 */
function parsePriceTextNumber(text: string): { value: number; decimals: number } | null {
  const match = String(text || '').match(/[\d\s.,]+/);
  if (!match) return null;

  const raw = match[0].trim().replace(/\s/g, '');
  if (!raw) return null;

  const info = readSampleDecimalInfo(raw);
  const normalized = normalizePriceNumber(raw, info);
  const value = Number(normalized);
  return Number.isFinite(value) ? { value, decimals: info.decimals } : null;
}

/** 规范化价格数字字符串 */
function normalizePriceNumber(raw: string, decimalInfo: { decimals: number; separator: string }): string {
  if (decimalInfo.decimals === 0) {
    return raw.replace(/[.,\s]/g, '');
  }

  const decimalIndex = raw.lastIndexOf(decimalInfo.separator);
  const whole = raw.slice(0, decimalIndex).replace(/[.,\s]/g, '');
  const fraction = raw.slice(decimalIndex + 1).replace(/[^\d]/g, '');
  return `${whole}.${fraction}`;
}

/** 读取小数信息 */
function readSampleDecimalInfo(numberText: string): { decimals: number; separator: string } {
  const text = String(numberText || '').trim();
  const dotIndex = text.lastIndexOf('.');
  const commaIndex = text.lastIndexOf(',');
  const index = Math.max(dotIndex, commaIndex);

  if (index === -1) {
    return { decimals: 0, separator: '.' };
  }

  const tail = text.slice(index + 1).replace(/\s/g, '');
  const looksDecimal = /^\d{1,2}$/.test(tail);
  if (!looksDecimal) {
    return { decimals: 0, separator: '.' };
  }

  return {
    decimals: tail.length,
    separator: text[index],
  };
}

/** 找到最接近的比例单位 */
function nearestUnit(ratio: number): number {
  const candidates = [1, 10, 100, 1000, 10000];
  return candidates.reduce((best, current) => (
    Math.abs(current - ratio) < Math.abs(best - ratio) ? current : best
  ), 1);
}

// ── 求购价解析（HTML 抓取） ──

/** 从市场详情页 HTML 解析求购价 */
function parseBuyOrderHtml(html: string): { buyPrice: number; buyOrderCount: number } {
  const normalized = String(html || '').replace(/\\/g, '');
  const buyPrice = readNumber(normalized, /"amtMaxBuyOrder"\s*:\s*(\d+)/);
  const buyOrderCount = readNumber(normalized, /"cBuyOrders"\s*:\s*(\d+)/);

  if (buyPrice == null && buyOrderCount == null) {
    throw new Error(describeMissingBuyOrderData(html));
  }

  return {
    buyPrice: buyPrice || 0,
    buyOrderCount: buyOrderCount || 0,
  };
}

/** 从文本中读取数字 */
function readNumber(text: string, pattern: RegExp): number | null {
  const match = String(text || '').match(pattern);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/** 描述求购价数据缺失原因 */
function describeMissingBuyOrderData(html: string): string {
  const text = String(html || '');
  if (!text) return '市场详情页返回空内容';
  if (/too many requests|rate limit|请求过于频繁/i.test(text)) return 'Steam 限流';
  if (/access denied|forbidden|拒绝访问/i.test(text)) return 'Steam 拒绝访问';
  if (/login|sign in|登录/i.test(text) && !/amtMaxBuyOrder|cBuyOrders/.test(text)) return '市场详情页返回登录页';
  return '市场详情页未包含求购订单摘要';
}

/** 从 HTML 解析发行商费百分比 */
function parsePublisherFeePercent(html: string): number | null {
  const normalized = String(html || '').replace(/\\/g, '');
  const match = normalized.match(/"publisherFeePct"\s*:\s*([0-9.]+)/);
  if (!match) return null;

  const value = Number(match[1]);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

// ── 并发控制 ──

/** 并发限制执行器 */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  const result = new Array<R>(items.length);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < items.length) {
      if (signal?.aborted) return;
      const current = index++;
      result[current] = await mapper(items[current], current);
    }
  }

  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
  return result;
}

// ── 去重工具 ──

/** 按 key 去重 */
function uniqueBy<T>(items: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/** 去除闪卡名称后缀 */
function stripFoilSuffix(name: string): string {
  return String(name || '').replace(/\s*\(Foil\)\s*$/i, '');
}

// ── 核心抓取逻辑 ──

/** 创建空卡组 */
function createEmptyGroup(queried: boolean): CardGroup {
  return { queried, buyQueried: false, cards: [] };
}

/**
 * 抓取单组卡牌（普通卡或闪卡）
 *
 * 对应油猴脚本 fetchCardGroup：
 * 1. 分页调用市场搜索 API 获取卡牌列表 + 出售价
 * 2. 如果启用求购价查询，并发抓取每个卡牌的详情页 HTML
 */
async function fetchCardGroup(
  appId: number,
  foil: boolean,
  includeBuyOrders: boolean,
  signal?: AbortSignal,
  onProgress?: (done: number, total: number, message: string) => void,
): Promise<CardGroup> {
  const cards: CardMarketInfo[] = [];
  let total = Infinity;
  let start = 0;
  const cardType = foil ? '闪卡' : '普通卡';
  const report = (msg: string) => onProgress?.(cards.length, Number.isFinite(total) ? total : 0, msg);

  while (start < total && cards.length < MAX_CARDS_PER_GAME) {
    if (signal?.aborted) throw new Error('请求已取消');

    const url = buildMarketApiUrl(appId, foil, start, PAGE_SIZE);
    report(`正在获取${cardType}出售价 (${start}/${total === Infinity ? '?' : total})`);
    const data = await getJson<MarketSearchResponse>(url, signal);

    if (data && data.success === false) {
      throw new Error('Steam 市场返回失败状态');
    }

    const results = Array.isArray(data?.results) ? data.results : [];
    total = Number.isFinite(Number(data?.total_count)) ? Number(data.total_count) : results.length;
    cards.push(...results.map((item) => normalizeCard(item, foil)).filter(Boolean) as CardMarketInfo[]);

    if (results.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  const group = createEmptyGroup(true);
  group.cards = uniqueBy(cards, (card) => card.hashName).sort((a, b) => (
    stripFoilSuffix(a.name).localeCompare(stripFoilSuffix(b.name), undefined, { numeric: true })
  ));

  // 求购价查询
  if (includeBuyOrders && group.cards.length > 0) {
    group.buyQueried = true;
    report(`正在获取${cardType}求购价 (${group.cards.length} 张)`);
    group.cards = await mapLimit(
      group.cards,
      BUY_ORDER_CONCURRENCY,
      async (card) => enrichBuyOrder(card, signal),
      signal,
    );
  }

  return group;
}

/** 查询单张卡牌的求购价 */
async function enrichBuyOrder(card: CardMarketInfo, signal?: AbortSignal): Promise<CardMarketInfo> {
  try {
    const html = await requestTextWithRetry(card.marketUrl, signal);
    const order = parseBuyOrderHtml(html);
    const publisherFeePercent = parsePublisherFeePercent(html) ?? card.publisherFeePercent;
    return {
      ...card,
      publisherFeePercent,
      netPrice: calculateSellerReceives(card.sellPrice, publisherFeePercent, card.minimumFee, card.marketFeeRuleKey),
      buyPrice: order.buyPrice,
      buyOrderCount: order.buyOrderCount,
      buyPriceError: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '未知错误';
    console.warn('[CardMarket] 求购价查询失败', card.hashName, message);
    return {
      ...card,
      buyPrice: null,
      buyOrderCount: 0,
      buyPriceError: true,
      buyPriceErrorMessage: message,
    };
  }
}

// ── 公开 API ──

/**
 * 获取单个游戏的卡牌市场价格数据
 *
 * 对应油猴脚本 fetchData，适配 Web/Tauri 双形态。
 *
 * @param appId  游戏 App ID
 * @param options 查询选项
 * @returns 游戏卡牌市场价格数据
 */
export async function fetchGameCardMarketData(
  appId: number,
  options?: FetchCardMarketOptions,
): Promise<GameCardMarketData> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const signal = opts.signal;

  const data: GameCardMarketData = {
    appId,
    updatedAt: Date.now(),
    regular: createEmptyGroup(false),
    foil: createEmptyGroup(false),
  };

  const tasks: Promise<void>[] = [];

  if (opts.queryRegularCards) {
    tasks.push(
      fetchCardGroup(appId, false, opts.queryRegularBuyOrders, signal, opts.onProgress).then((group) => {
        data.regular = group;
      }),
    );
  }

  if (opts.queryFoilCards) {
    tasks.push(
      fetchCardGroup(appId, true, opts.queryFoilBuyOrders, signal, opts.onProgress).then((group) => {
        data.foil = group;
      }),
    );
  }

  await Promise.all(tasks);
  data.updatedAt = Date.now();
  return data;
}

/**
 * 批量获取多个游戏的卡牌市场价格数据
 *
 * 对每个游戏串行调用 fetchGameCardMarketData，带延迟避免限流。
 * 支持中途取消，已获取的数据会保留。
 *
 * @param appIds  游戏 App ID 数组
 * @param options 查询选项（含 onProgress 回调）
 * @returns appId → 卡牌市场数据映射
 */
export async function fetchBatchCardMarketData(
  appIds: number[],
  options?: FetchCardMarketOptions & { delayMs?: number },
): Promise<Map<number, GameCardMarketData>> {
  const result = new Map<number, GameCardMarketData>();
  const delayMs = options?.delayMs ?? 2000;
  const signal = options?.signal;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    if (signal?.aborted) break;

    const appId = appIds[i];
    try {
      const gameData = await fetchGameCardMarketData(appId, {
        ...options,
        onProgress: (_done, _gameTotal, message) => {
          options?.onProgress?.(i + 1, total, `[App ${appId}] ${message}`);
        },
      });
      result.set(appId, gameData);
    } catch (err) {
      console.warn(`[CardMarket] 获取游戏 ${appId} 卡牌市场价格失败:`, err);
    }

    options?.onProgress?.(i + 1, total, `已完成 ${i + 1}/${total} 个游戏`);

    // 批间延迟（最后一个不需要）
    if (i < appIds.length - 1 && !signal?.aborted) {
      await delay(delayMs);
    }
  }

  return result;
}

// ── 聚合统计工具 ──

/**
 * 计算卡牌组的总出售价合计（分）
 */
export function summarizeGroupSellPrice(group: { queried: boolean; cards: Array<{ sellPrice?: number | null }> }): { total: number | null; complete: boolean } {
  if (!group.queried || group.cards.length === 0) return { total: null, complete: false };
  const values = group.cards.map((c) => c.sellPrice);
  const complete = values.every((v) => Number.isFinite(v));
  if (!complete) return { total: null, complete: false };
  return { total: values.reduce<number>((sum, v) => sum + (v || 0), 0), complete: true };
}

/**
 * 计算卡牌组的总到手价合计（分）
 */
export function summarizeGroupNetPrice(group: { queried: boolean; cards: Array<{ netPrice?: number | null }> }): { total: number | null; complete: boolean } {
  if (!group.queried || group.cards.length === 0) return { total: null, complete: false };
  const values = group.cards.map((c) => c.netPrice);
  const complete = values.every((v) => Number.isFinite(v));
  if (!complete) return { total: null, complete: false };
  return { total: values.reduce<number>((sum, v) => sum + (v || 0), 0), complete: true };
}

/**
 * 计算卡牌组的总求购价合计（分）
 */
export function summarizeGroupBuyPrice(group: { buyQueried: boolean; cards: Array<{ buyPrice?: number | null }> }): { total: number | null; complete: boolean } {
  if (!group.buyQueried || group.cards.length === 0) return { total: null, complete: false };
  const values = group.cards.map((c) => c.buyPrice);
  const complete = values.every((v) => Number.isFinite(v));
  if (!complete) return { total: null, complete: false };
  return { total: values.reduce<number>((sum, v) => sum + (v || 0), 0), complete: true };
}

/**
 * 格式化价格（分 → 元文本）
 *
 * 简化版：将分转为元，保留 2 位小数。
 * 完整版（含货币符号）需要钱包信息，此处使用通用格式。
 */
export function formatPrice(cents: number | null, unit: number = 100): string {
  if (!Number.isFinite(cents as number)) return '—';
  const divisor = Number.isFinite(unit) && unit > 0 ? unit : 100;
  return `¥${(cents! / divisor).toFixed(2)}`;
}
