/**
 * 请求重试基础设施
 * 
 * 提供统一的 fetchWithRetry、fetchWithTimeout、sleep 等能力
 * 支持指数退避、429 限流处理、可重试网络错误识别
 */

import { SteamWebAPIError, isRetryableNetworkError } from './errors.js';

/** 默认请求超时时间（毫秒） */
export const DEFAULT_TIMEOUT = 30_000;

/** 默认最大重试次数 */
export const DEFAULT_MAX_RETRIES = 3;

/**
 * 延迟函数
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 带超时的 fetch
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number = DEFAULT_TIMEOUT
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 计算指数退避延迟
 */
export function calculateRetryDelay(attempt: number): number {
  const baseDelay = Math.pow(2, attempt) * 1000;
  const jitter = Math.random() * 1000;
  return baseDelay + jitter;
}

/**
 * 判断 SteamWebAPIError 是否可重试
 */
export function isRetryableStatus(status: number): boolean {
  // 429 限流或 5xx 服务器错误可重试
  return status === 429 || status >= 500;
}

/**
 * 带重试的 fetch 请求
 * 
 * 支持：
 * - 429 限流自动等待 Retry-After
 * - 5xx 服务器错误指数退避重试
 * - 网络错误（超时、连接重置等）指数退避重试
 * - 502 代理错误重试
 */
export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries: number = DEFAULT_MAX_RETRIES,
  timeoutMs: number = DEFAULT_TIMEOUT,
): Promise<Record<string, unknown>> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, options, timeoutMs);

      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') || '60', 10);
        throw new SteamWebAPIError('Rate limited', 429, retryAfter);
      }

      if (res.status === 502) {
        throw new SteamWebAPIError('Proxy error (502)', 502);
      }

      if (!res.ok) {
        throw new SteamWebAPIError(`HTTP ${res.status}`, res.status);
      }

      // 检查 Content-Type 是否为 JSON，避免解析 HTML 响应导致 "Unexpected token '<'" 错误
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const text = await res.text().catch(() => '');
        const preview = text.slice(0, 120);
        throw new SteamWebAPIError(
          `服务器返回了非 JSON 响应 (Content-Type: ${contentType || '未知'}): ${preview}`,
          res.status,
        );
      }

      return await res.json() as Record<string, unknown>;
    } catch (err) {
      lastError = err;

      // 429 限流：等待 Retry-After 指定的时间
      if (err instanceof SteamWebAPIError && err.status === 429) {
        if (attempt < maxRetries) {
          const delay = (err.retryAfter || 60) * 1000 + Math.random() * 5000;
          console.warn(`[SteamKit] 429 rate limited, waiting ${Math.round(delay)}ms (attempt ${attempt + 1}/${maxRetries + 1})...`);
          await sleep(delay);
          continue;
        }
        throw err;
      }

      // HTTP 错误（非 429）：指数退避重试
      if (err instanceof SteamWebAPIError) {
        if (isRetryableStatus(err.status ?? 0) && attempt < maxRetries) {
          const delay = calculateRetryDelay(attempt);
          console.warn(`[SteamKit] HTTP ${err.status} error, retrying in ${Math.round(delay)}ms (attempt ${attempt + 1}/${maxRetries + 1})...`);
          await sleep(delay);
          continue;
        }
        throw err;
      }

      // 网络错误（ETIMEDOUT, Failed to fetch 等）：指数退避重试
      if (isRetryableNetworkError(err)) {
        if (attempt < maxRetries) {
          const delay = Math.pow(2, attempt + 1) * 2000 + Math.random() * 2000;
          console.warn(`[SteamKit] Network error (${String(err).slice(0, 80)}), retrying in ${Math.round(delay)}ms (attempt ${attempt + 1}/${maxRetries + 1})...`);
          await sleep(delay);
          continue;
        }
        throw err;
      }

      // 未知错误：直接抛出
      throw err;
    }
  }

  throw lastError;
}
