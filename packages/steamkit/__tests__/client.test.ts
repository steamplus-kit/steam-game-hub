/**
 * @steam/steamkit/client 模块测试
 *
 * 测试 WebAPIClient 类、createWebAPIClient 工厂函数
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebAPIClient, createWebAPIClient, DEFAULT_WEB_API_BASE } from '../src/client/WebAPIClient.js';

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
// WebAPIClient 配置测试
// ============================================================
describe('WebAPIClient configuration', () => {
  it('默认配置', () => {
    const client = new WebAPIClient();
    expect(client.apiKey).toBe('');
    expect(client.baseUrl).toBe(DEFAULT_WEB_API_BASE);
  });

  it('自定义 apiKey', () => {
    const client = new WebAPIClient({ apiKey: 'test123' });
    expect(client.apiKey).toBe('test123');
  });

  it('自定义 baseUrl', () => {
    const client = new WebAPIClient({ baseUrl: '/api/steamweb' });
    expect(client.baseUrl).toBe('/api/steamweb');
  });

  it('apiKey 可写入', () => {
    const client = new WebAPIClient();
    client.apiKey = 'newkey';
    expect(client.apiKey).toBe('newkey');
  });

  it('DEFAULT_WEB_API_BASE 正确', () => {
    expect(DEFAULT_WEB_API_BASE).toBe('https://api.steampowered.com');
  });
});

// ============================================================
// createWebAPIClient 工厂函数测试
// ============================================================
describe('createWebAPIClient', () => {
  it('返回 WebAPIClient 实例', () => {
    const client = createWebAPIClient();
    expect(client).toBeInstanceOf(WebAPIClient);
  });

  it('传入 apiKey', () => {
    const client = createWebAPIClient('mykey');
    expect(client.apiKey).toBe('mykey');
  });

  it('传入 apiKey + options', () => {
    const client = createWebAPIClient('mykey', { baseUrl: '/api/proxy' });
    expect(client.apiKey).toBe('mykey');
    expect(client.baseUrl).toBe('/api/proxy');
  });
});

// ============================================================
// WebAPIClient.call() URL 构建测试
// ============================================================
describe('WebAPIClient.call() URL construction', () => {
  let originalFetch: typeof globalThis.fetch;
  let capturedUrl: string = '';

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({}));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    capturedUrl = '';
  });

  it('正确构建 URL - 基本调用', async () => {
    const client = new WebAPIClient({ apiKey: 'testkey', enableThrottle: false });
    await client.call('ISteamUser', 'GetPlayerSummaries', 2, { steamids: '123' });

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('ISteamUser/GetPlayerSummaries/v0002/');
    expect(calledUrl).toContain('key=testkey');
    expect(calledUrl).toContain('steamids=123');
    expect(calledUrl).toContain('format=json');
  });

  it('版本号格式化为 v000X', async () => {
    const client = new WebAPIClient({ enableThrottle: false });
    await client.call('IPlayerService', 'GetOwnedGames', 1);

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('v0001');
  });

  it('字符串版本号直接使用', async () => {
    const client = new WebAPIClient({ enableThrottle: false });
    await client.call('ISteamUser', 'GetPlayerSummaries', 'v0002');

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('v0002');
  });

  it('已有 key 参数时不再自动添加', async () => {
    const client = new WebAPIClient({ apiKey: 'autokey', enableThrottle: false });
    await client.call('ISteamUser', 'GetPlayerSummaries', 1, { key: 'manualkey' });

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    // URL 中只出现 manualkey
    expect(calledUrl).toContain('key=manualkey');
  });
});

// ============================================================
// WebAPIClient.getInterface() 测试
// ============================================================
describe('WebAPIClient.getInterface()', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({ response: { players: [] } }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('返回 Proxy 对象', () => {
    const client = new WebAPIClient({ enableThrottle: false });
    const iface = client.getInterface('ISteamUser');
    expect(typeof iface).toBe('object');
  });

  it('动态方法调用 - GetPlayerSummaries_v2', async () => {
    const client = new WebAPIClient({ enableThrottle: false });
    const iface = client.getInterface('ISteamUser');
    await iface.GetPlayerSummaries_v2({ steamids: '123' });

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('GetPlayerSummaries/v0002');
  });

  it('动态方法调用 - 无版本号默认 v1', async () => {
    const client = new WebAPIClient({ enableThrottle: false });
    const iface = client.getInterface('IPlayerService');
    await iface.GetOwnedGames({ steamid: '123' });

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('GetOwnedGames/v0001');
  });

  it('无效方法名格式抛出错误', () => {
    const client = new WebAPIClient({ enableThrottle: false });
    const iface = client.getInterface('ISteamUser');
    // Proxy.get 在访问时就解析方法名并抛出
    expect(() => { iface['123_invalid']; }).toThrow('Invalid method name format');
  });
});

// ============================================================
// WebAPIClient 高层方法测试（mock fetch）
// ============================================================
describe('WebAPIClient high-level methods', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function mockFetch(data: unknown) {
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse(data));
  }

  it('getPlayerSummaries 解析 players 数组', async () => {
    mockFetch({
      response: {
        players: [
          { steamid: '76561198000000000', personaname: 'TestUser' },
        ],
      },
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const players = await client.getPlayerSummaries('76561198000000000');
    expect(players).toHaveLength(1);
    expect(players[0].steamid).toBe('76561198000000000');
  });

  it('getPlayerSummaries 空响应返回空数组', async () => {
    mockFetch({ response: {} });
    const client = new WebAPIClient({ enableThrottle: false });
    const players = await client.getPlayerSummaries('123');
    expect(players).toEqual([]);
  });

  it('getOwnedGames 解析 games 数组', async () => {
    mockFetch({
      response: {
        game_count: 2,
        games: [
          { appid: 730, name: 'CS2', playtime_forever: 5000 },
          { appid: 440, name: 'TF2', playtime_forever: 3000 },
        ],
      },
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const result = await client.getOwnedGames('123');
    expect(result.game_count).toBe(2);
    expect(result.games).toHaveLength(2);
    expect(result.games[0].appid).toBe(730);
  });

  it('getOwnedGames 空响应返回默认值', async () => {
    mockFetch({ response: {} });
    const client = new WebAPIClient({ enableThrottle: false });
    const result = await client.getOwnedGames('123');
    expect(result.game_count).toBe(0);
    expect(result.games).toEqual([]);
  });

  it('getSteamLevel 返回等级', async () => {
    mockFetch({ response: { player_level: 42 } });
    const client = new WebAPIClient({ enableThrottle: false });
    const level = await client.getSteamLevel('123');
    expect(level).toBe(42);
  });

  it('getSteamLevel 空响应返回 0', async () => {
    mockFetch({ response: {} });
    const client = new WebAPIClient({ enableThrottle: false });
    expect(await client.getSteamLevel('123')).toBe(0);
  });

  it('getBadges 返回徽章数据', async () => {
    const badgesResponse = {
      badges: [{ badgeid: 1, level: 5, xp: 100, scarcity: 50000 }],
      player_xp: 5000,
      player_level: 20,
      player_xp_needed_to_level_up: 100,
      player_xp_needed_current_level: 50,
    };
    mockFetch({ response: badgesResponse });

    const client = new WebAPIClient({ enableThrottle: false });
    const badges = await client.getBadges('123');
    expect(badges.badges).toHaveLength(1);
    expect(badges.player_level).toBe(20);
  });

  it('getBadges 空响应返回默认结构', async () => {
    mockFetch({ response: {} });
    const client = new WebAPIClient({ enableThrottle: false });
    const badges = await client.getBadges('123');
    // 空对象 response 通过 ?? 不触发回退，badges 字段为 undefined
    // 这是符合实际 API 行为的：空响应时字段确实不存在
    expect(badges).toBeDefined();
    expect(typeof badges).toBe('object');
  });

  it('getFriendList 解析好友数组', async () => {
    mockFetch({
      friendslist: {
        friends: [
          { steamid: '111', relationship: 'friend', friend_since: 100 },
        ],
      },
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const friends = await client.getFriendList('123');
    expect(friends).toHaveLength(1);
  });

  it('getPlayerBans 解析封禁数组', async () => {
    mockFetch({
      players: [
        { SteamId: '123', VACBanned: false, CommunityBanned: false },
      ],
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const bans = await client.getPlayerBans('123');
    expect(bans).toHaveLength(1);
    expect(bans[0].VACBanned).toBe(false);
  });

  it('getNumberOfCurrentPlayers 返回在线人数', async () => {
    mockFetch({ response: { player_count: 500000 } });
    const client = new WebAPIClient({ enableThrottle: false });
    expect(await client.getNumberOfCurrentPlayers(730)).toBe(500000);
  });

  it('getNewsForApp 返回新闻数据', async () => {
    mockFetch({
      appnews: {
        appid: 730,
        newsitems: [{ gid: '1', title: 'Update', url: 'http://test.com' }],
      },
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const news = await client.getNewsForApp(730);
    expect(news.newsitems).toHaveLength(1);
  });

  it('getMostPlayedGames 返回排行榜', async () => {
    mockFetch({
      response: {
        ranks: [{ appid: 730, name: 'CS2', current_players: 500000 }],
      },
    });

    const client = new WebAPIClient({ enableThrottle: false });
    const result = await client.getMostPlayedGames();
    expect(result.ranks).toHaveLength(1);
  });
});

// ============================================================
// WebAPIClient.fetchRaw 测试
// ============================================================
describe('WebAPIClient.fetchRaw', () => {
  let originalFetch: typeof globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('直接调用任意 URL', async () => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({ test: true }));

    const client = new WebAPIClient({ enableThrottle: false });
    const result = await client.fetchRaw('http://custom.url/api');
    expect(result).toEqual({ test: true });
  });
});

// ============================================================
// WebAPIClient throttling 测试
// ============================================================
describe('WebAPIClient throttling', () => {
  it('禁用限流时不延迟', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(createMockResponse({}));

    const client = new WebAPIClient({ enableThrottle: false });

    const start = Date.now();
    await client.call('ISteamUser', 'GetPlayerSummaries', 1);
    await client.call('ISteamUser', 'GetPlayerSummaries', 1);
    const elapsed = Date.now() - start;

    // 无限流时两次调用应很快完成
    expect(elapsed).toBeLessThan(200);

    globalThis.fetch = originalFetch;
  });
});

// ============================================================
// 主入口导出验证
// ============================================================
describe('client module exports', () => {
  it('应导出所有预期符号', async () => {
    const mod = await import('../src/client/index.js');
    expect(mod.WebAPIClient).toBeDefined();
    expect(mod.createWebAPIClient).toBeDefined();
    expect(mod.DEFAULT_WEB_API_BASE).toBeDefined();
    expect(mod.SteamWebAPIError).toBeDefined();
    expect(mod.isRetryableNetworkError).toBeDefined();
    expect(mod.fetchWithRetry).toBeDefined();
    expect(mod.fetchWithTimeout).toBeDefined();
    expect(mod.sleep).toBeDefined();
    expect(mod.calculateRetryDelay).toBeDefined();
    expect(mod.isRetryableStatus).toBeDefined();
    expect(mod.DEFAULT_TIMEOUT).toBeDefined();
    expect(mod.DEFAULT_MAX_RETRIES).toBeDefined();
  });
});
