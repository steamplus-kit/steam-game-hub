/**
 * @steam/steamkit/internal 模块测试
 *
 * 测试 InternalWebAPIClient 配置、URL 构建、缓存、熔断等能力。
 * 不发起真实网络请求，全部使用 mock fetch。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  InternalWebAPIClient,
  createInternalWebAPIClient,
  DEFAULT_INTERNAL_STORE_BASE,
} from '../src/client/internal/InternalWebAPIClient.js';

describe('InternalWebAPIClient configuration', () => {
  it('默认配置', () => {
    const client = new InternalWebAPIClient();
    expect(client.baseUrl).toBe(DEFAULT_INTERNAL_STORE_BASE);
  });

  it('自定义 baseUrl', () => {
    const client = new InternalWebAPIClient({ baseUrl: '/api/steamstore' });
    expect(client.baseUrl).toBe('/api/steamstore');
  });

  it('createInternalWebAPIClient 返回实例', () => {
    const client = createInternalWebAPIClient();
    expect(client).toBeInstanceOf(InternalWebAPIClient);
  });
});

describe('InternalWebAPIClient URL construction', () => {
  let originalFetch: typeof globalThis.fetch;

  function createMockResponse(body: unknown): Response {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(text),
      clone: () => createMockResponse(body),
      body: null,
      bodyUsed: false,
      redirected: false,
      type: 'basic',
      url: '',
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      blob: () => Promise.resolve(new Blob()),
      formData: () => Promise.resolve(new FormData()),
    } as unknown as Response;
  }

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({ success: true, data: { steam_appid: 123 } }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });


  it('getAppDetails 构建正确 URL', async () => {
    const client = new InternalWebAPIClient({ enableThrottle: false });
    await client.getAppDetails([123, 456], 'price_overview', 'cn', 'schinese');
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    // 多个 appId 会拆分为并发单应用请求（避免一次性拼接过长 URL）
    expect(calls.length).toBe(2);
    const urls = calls.map((c) => c[0] as string);
    expect(urls.some((u) => u.includes('appids=123'))).toBe(true);
    expect(urls.some((u) => u.includes('appids=456'))).toBe(true);
    for (const url of urls) {
      expect(url).toContain('/api/appdetails');
      expect(url).toContain('filters=price_overview');
      expect(url).toContain('cc=cn');
      expect(url).toContain('l=schinese');
    }
  });

  it('getAppReviews 构建正确 URL', async () => {
    const client = new InternalWebAPIClient({ enableThrottle: false });
    await client.getAppReviews(123, 'all', 1, 'all');
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.length).toBe(1);
    const url = calls[0][0] as string;
    expect(url).toContain('/appreviews/123');
    expect(url).toContain('json=1');
    expect(url).toContain('language=all');
    expect(url).toContain('num_per_page=1');
  });

  it('相对 baseUrl 解析到当前 origin', async () => {
    const client = new InternalWebAPIClient({ baseUrl: '/api/steamstore', enableThrottle: false });
    await client.getGenreList();
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    const url = calls[0][0] as string;
    expect(url.startsWith('http://localhost/api/steamstore/api/getgenrelist')).toBe(true);
  });
});

describe('InternalWebAPIClient caching', () => {
  let originalFetch: typeof globalThis.fetch;

  function createMockResponse(body: unknown): Response {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(text),
      clone: () => createMockResponse(body),
      body: null,
      bodyUsed: false,
      redirected: false,
      type: 'basic',
      url: '',
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      blob: () => Promise.resolve(new Blob()),
      formData: () => Promise.resolve(new FormData()),
    } as unknown as Response;
  }

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({ success: true, data: { steam_appid: 123 } }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });


  it('缓存命中时不重复请求', async () => {
    const client = new InternalWebAPIClient({ enableThrottle: false });
    await client.getAppDetails([123]);
    await client.getAppDetails([123]);
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.length).toBe(1);
  });

  it('skipCache 可跳过缓存', async () => {
    const client = new InternalWebAPIClient({ enableThrottle: false });
    await client.getAppDetails([123]);
    await client.get('/api/appdetails', new URLSearchParams({ appids: '123' }), { skipCache: true });
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.length).toBe(2);
  });

});

describe('InternalWebAPIClient circuit breaker', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('连续失败 3 次后触发熔断，返回 fallback', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network error'));
    const client = new InternalWebAPIClient({ enableThrottle: false, maxRetries: 0 });

    await client.getAppDetails([123]);
    await client.getAppDetails([123]);
    await client.getAppDetails([123]);
    const result = await client.getAppDetails([123]);

    expect(result).toEqual({});
    const status = client.getCircuitStatus();
    const key = Object.keys(status)[0];
    expect(status[key].isOpen).toBe(true);
  });
});
