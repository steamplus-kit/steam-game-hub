/**
 * @steam/steamkit/client - 错误处理与重试机制测试
 *
 * 测试 SteamWebAPIError、isRetryableNetworkError、fetchWithRetry、
 * fetchWithTimeout、calculateRetryDelay、isRetryableStatus
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SteamWebAPIError,
  isRetryableNetworkError,
} from '../src/client/errors.js';
import {
  fetchWithRetry,
  fetchWithTimeout,
  sleep,
  calculateRetryDelay,
  isRetryableStatus,
  DEFAULT_TIMEOUT,
  DEFAULT_MAX_RETRIES,
} from '../src/client/retry.js';

function createMockResponse<T = unknown>(
  body: T,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  const bodyText = typeof body === 'string' ? body : JSON.stringify(body);
  const ok = status >= 200 && status < 300;
  const contentType = ok ? 'application/json' : 'text/plain';
  const extraHeadersLower = Object.fromEntries(
    Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v]),
  );
  const headers = {
    get(name: string): string | null {
      const key = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(extraHeadersLower, key)) {
        return extraHeadersLower[key];
      }
      if (key === 'content-type') return contentType;
      return null;
    },
  };
  return {
    ok,
    status,
    statusText: ok ? 'OK' : 'Error',
    headers,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(bodyText),
    clone: () => createMockResponse(body, status, extraHeaders),
    body: null,
    bodyUsed: false,
    redirected: false,
    type: 'basic',
    url: 'http://test.com',
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    blob: () => Promise.resolve(new Blob([bodyText])),
    formData: () => Promise.resolve(new FormData()),
  } as unknown as Response;
}


// ============================================================
// SteamWebAPIError 测试
// ============================================================
describe('SteamWebAPIError', () => {
  it('基本构造', () => {
    const err = new SteamWebAPIError('Test error');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(SteamWebAPIError);
    expect(err.message).toBe('Test error');
    expect(err.name).toBe('SteamWebAPIError');
    expect(err.status).toBeUndefined();
    expect(err.retryAfter).toBeUndefined();
    expect(err.endpoint).toBeUndefined();
  });

  it('带 status 构造', () => {
    const err = new SteamWebAPIError('Rate limited', 429);
    expect(err.status).toBe(429);
  });

  it('带 status + retryAfter 构造', () => {
    const err = new SteamWebAPIError('Rate limited', 429, 60);
    expect(err.status).toBe(429);
    expect(err.retryAfter).toBe(60);
  });

  it('带所有参数构造', () => {
    const err = new SteamWebAPIError('Error', 500, undefined, '/api/test');
    expect(err.status).toBe(500);
    expect(err.endpoint).toBe('/api/test');
  });
});

// ============================================================
// isRetryableNetworkError 测试
// ============================================================
describe('isRetryableNetworkError', () => {
  it('"Failed to fetch" TypeError 可重试', () => {
    expect(isRetryableNetworkError(new TypeError('Failed to fetch'))).toBe(true);
  });

  it('AbortError 不可重试', () => {
    const err = new DOMException('Aborted', 'AbortError');
    expect(isRetryableNetworkError(err)).toBe(false);
  });

  it('ETIMEDOUT 错误可重试', () => {
    expect(isRetryableNetworkError('Error: ETIMEDOUT')).toBe(true);
  });

  it('ECONNRESET 错误可重试', () => {
    expect(isRetryableNetworkError('Error: ECONNRESET')).toBe(true);
  });

  it('ENOTFOUND 错误不可重试', () => {
    expect(isRetryableNetworkError('Error: ENOTFOUND')).toBe(false);
  });

  it('NetworkError 可重试', () => {
    expect(isRetryableNetworkError('NetworkError')).toBe(true);
  });

  it('socket hang up 可重试', () => {
    expect(isRetryableNetworkError('socket hang up')).toBe(true);
  });

  it('502 错误可重试', () => {
    expect(isRetryableNetworkError('502 Bad Gateway')).toBe(true);
  });

  it('proxy_error 可重试', () => {
    expect(isRetryableNetworkError('proxy_error')).toBe(true);
  });

  it('network socket 可重试', () => {
    expect(isRetryableNetworkError('network socket disconnected')).toBe(true);
  });

  it('未知错误不可重试', () => {
    expect(isRetryableNetworkError('Some random error')).toBe(false);
  });
});

// ============================================================
// calculateRetryDelay 测试
// ============================================================
describe('calculateRetryDelay', () => {
  it('返回正数延迟', () => {
    const delay = calculateRetryDelay(0);
    expect(delay).toBeGreaterThan(0);
  });

  it('随 attempt 增加延迟递增', () => {
    const delays = Array.from({ length: 5 }, (_, i) => {
      // 取多次平均值以消除 jitter 影响
      const samples = Array.from({ length: 100 }, () => calculateRetryDelay(i));
      return samples.reduce((s, d) => s + d, 0) / samples.length;
    });
    for (let i = 1; i < delays.length; i++) {
      expect(delays[i]).toBeGreaterThan(delays[i - 1]);
    }
  });

  it('包含 jitter（多次调用结果不完全相同）', () => {
    const results = Array.from({ length: 20 }, () => calculateRetryDelay(1));
    const unique = new Set(results);
    expect(unique.size).toBeGreaterThan(1);
  });
});

// ============================================================
// isRetryableStatus 测试
// ============================================================
describe('isRetryableStatus', () => {
  it('429 可重试', () => {
    expect(isRetryableStatus(429)).toBe(true);
  });

  it('5xx 可重试', () => {
    expect(isRetryableStatus(500)).toBe(true);
    expect(isRetryableStatus(502)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(504)).toBe(true);
  });

  it('4xx 不可重试（除 429）', () => {
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(401)).toBe(false);
    expect(isRetryableStatus(403)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
  });

  it('2xx 不可重试', () => {
    expect(isRetryableStatus(200)).toBe(false);
    expect(isRetryableStatus(201)).toBe(false);
  });
});

// ============================================================
// sleep 测试
// ============================================================
describe('sleep', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('在指定时间后 resolve', async () => {
    const promise = sleep(1000);
    vi.advanceTimersByTime(1000);
    await expect(promise).resolves.toBeUndefined();
  });
});

// ============================================================
// 默认常量测试
// ============================================================
describe('default constants', () => {
  it('DEFAULT_TIMEOUT 为 30000', () => {
    expect(DEFAULT_TIMEOUT).toBe(30_000);
  });

  it('DEFAULT_MAX_RETRIES 为 3', () => {
    expect(DEFAULT_MAX_RETRIES).toBe(3);
  });
});

// ============================================================
// fetchWithTimeout 测试
// ============================================================
describe('fetchWithTimeout', () => {
  it('使用 AbortController 超时', async () => {
    // 不使用 fakeTimers，直接测试真实超时
    // 使用不可达地址 + 极短超时
    await expect(fetchWithTimeout('http://192.0.2.1:1', {}, 50))
      .rejects.toThrow();
  }, 10000);
});

// ============================================================
// fetchWithRetry 测试（mock fetch）
// ============================================================
describe('fetchWithRetry', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  it('成功响应返回 JSON', async () => {
    const mockData = { response: { players: [] } };
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse(mockData));

    const result = await fetchWithRetry('http://test.com', {}, 0, 5000);
    expect(result).toEqual(mockData);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });

  it('429 限流后抛出 SteamWebAPIError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({}, 429, { 'Retry-After': '1' }));

    await expect(fetchWithRetry('http://test.com', {}, 0, 5000))
      .rejects.toThrow(SteamWebAPIError);
  });

  it('非 429 HTTP 错误抛出 SteamWebAPIError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({}, 500));

    await expect(fetchWithRetry('http://test.com', {}, 0, 5000))
      .rejects.toThrow(SteamWebAPIError);
  });

  it('502 代理错误抛出 SteamWebAPIError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({}, 502));

    await expect(fetchWithRetry('http://test.com', {}, 0, 5000))
      .rejects.toThrow('Proxy error (502)');
  });

  it('重试机制在可重试错误时重试', async () => {
    let callCount = 0;
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount < 3) {
        return createMockResponse({}, 500);
      }
      return createMockResponse({ success: true });
    });

    const result = await fetchWithRetry('http://test.com', {}, 3, 5000);
    expect(result).toEqual({ success: true });
    expect(callCount).toBe(3);
  });
});
