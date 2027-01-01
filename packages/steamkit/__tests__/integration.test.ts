/**
 * @steam/steamkit 集成导出测试
 *
 * 验证主入口 (.) 和所有子路径入口点的导出完整性
 * 确保消费方项目能正确通过各路径导入所需符号
 */
import { describe, it, expect } from 'vitest';

// ============================================================
// 主入口 (.) 导出验证
// ============================================================
describe('main entry (.) exports', () => {
  it('导入标识符', async () => {
    const mod = await import('../src/index.js');
    expect(mod.SteamID).toBeDefined();
    expect(mod.GameID).toBeDefined();
    expect(mod.EUniverse).toBeDefined();
    expect(mod.EAccountType).toBeDefined();
    expect(mod.EGameIDType).toBeDefined();
    expect(mod.INSTANCE_ALL).toBe(0);
    expect(mod.INSTANCE_DESKTOP).toBe(1);
    expect(mod.INSTANCE_CONSOLE).toBe(2);
    expect(mod.INSTANCE_WEB).toBe(4);
  });

  it('导入客户端', async () => {
    const mod = await import('../src/index.js');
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
    expect(mod.DEFAULT_TIMEOUT).toBe(30000);
    expect(mod.DEFAULT_MAX_RETRIES).toBe(3);
  });

  it('导入工具函数', async () => {
    const mod = await import('../src/index.js');
    // CDN
    expect(typeof mod.getAvatarURL).toBe('function');
    expect(typeof mod.getAppHeaderURL).toBe('function');
    expect(typeof mod.getCapsuleURL).toBe('function');
    expect(typeof mod.getStoreURL).toBe('function');
    expect(typeof mod.getCommunityURL).toBe('function');
    // 格式化
    expect(typeof mod.formatPlaytime).toBe('function');
    expect(typeof mod.formatSteamTime).toBe('function');
    expect(typeof mod.formatTimestamp).toBe('function');
    expect(typeof mod.formatFileSize).toBe('function');
    expect(typeof mod.getPersonaStateText).toBe('function');
    // 验证
    expect(typeof mod.isValidApiKey).toBe('function');
    expect(typeof mod.isValidSteamId64).toBe('function');
    expect(typeof mod.isValidAppId).toBe('function');
    expect(typeof mod.extractSteamIdFromURL).toBe('function');
    // 通用
    expect(typeof mod.deepClone).toBe('function');
    expect(typeof mod.safeJSONParse).toBe('function');
    expect(typeof mod.debounce).toBe('function');
    expect(typeof mod.throttle).toBe('function');
    expect(typeof mod.crc32).toBe('function');
    expect(typeof mod.adler32).toBe('function');
  });

  it('导入常量', async () => {
    const mod = await import('../src/index.js');
    expect(mod.STEAM_WEB_API_BASE).toBe('https://api.steampowered.com');
    expect(mod.STEAM_STORE_API_BASE).toBe('https://store.steampowered.com');
    expect(mod.STEAM_COMMUNITY_BASE).toBe('https://steamcommunity.com');
    expect(mod.STEAM_CDN_BASE).toBeDefined();
    expect(mod.STEAM_INTERFACES).toBeDefined();
    expect(mod.STEAM_METHODS).toBeDefined();
    expect(mod.EPersonaState).toBeDefined();
    expect(mod.EFriendRelationship).toBeDefined();
    expect(mod.GAME_LANGUAGES).toBeDefined();
    expect(typeof mod.getLanguageName).toBe('function');
  });

  it('STEAMKIT_VERSION', async () => {
    const mod = await import('../src/index.js');
    expect(mod.STEAMKIT_VERSION).toBe('1.1.0');
  });
});

// ============================================================
// 子路径入口导出验证
// ============================================================
describe('subpath entry ./identifiers', () => {
  it('导出所有标识符', async () => {
    const mod = await import('../src/identifiers/index.js');
    expect(mod.SteamID).toBeDefined();
    expect(mod.GameID).toBeDefined();
    expect(mod.EUniverse).toBeDefined();
    expect(mod.EAccountType).toBeDefined();
    expect(mod.EGameIDType).toBeDefined();
    expect(mod.INSTANCE_ALL).toBe(0);
    expect(mod.INSTANCE_DESKTOP).toBe(1);
  });
});

describe('subpath entry ./client', () => {
  it('导出所有客户端符号', async () => {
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

describe('subpath entry ./types', () => {
  it('导出所有类型（运行时验证非 type-only 类型）', async () => {
    // types 模块只导出 type，运行时为 undefined 是正常的
    // 但我们验证模块能正常加载
    const mod = await import('../src/types/index.js');
    expect(mod).toBeDefined();
  });
});

describe('subpath entry ./utils', () => {
  it('导出所有工具函数', async () => {
    const mod = await import('../src/utils/index.js');
    // CDN
    expect(typeof mod.getAvatarURL).toBe('function');
    expect(typeof mod.getDefaultAvatarURL).toBe('function');
    expect(typeof mod.getAppIconURL).toBe('function');
    expect(typeof mod.getAppHeaderURL).toBe('function');
    expect(typeof mod.getLegacyHeaderURL).toBe('function');
    expect(typeof mod.getCapsuleURL).toBe('function');
    expect(typeof mod.getScreenshotURL).toBe('function');
    expect(typeof mod.getMovieURL).toBe('function');
    expect(typeof mod.getGameIconURL).toBe('function');
    expect(typeof mod.getStoreURL).toBe('function');
    expect(typeof mod.getCommunityURL).toBe('function');
    expect(typeof mod.getAppCommunityURL).toBe('function');
    // 格式化
    expect(typeof mod.formatPlaytime).toBe('function');
    expect(typeof mod.steamTimeToDate).toBe('function');
    expect(typeof mod.dateToSteamTime).toBe('function');
    expect(typeof mod.formatSteamTime).toBe('function');
    expect(typeof mod.formatTimestamp).toBe('function');
    expect(typeof mod.formatFileSize).toBe('function');
    expect(typeof mod.getPersonaStateText).toBe('function');
    // 验证
    expect(typeof mod.isValidApiKey).toBe('function');
    expect(typeof mod.isValidSteamId64).toBe('function');
    expect(typeof mod.isValidAppId).toBe('function');
    expect(typeof mod.extractSteamIdFromURL).toBe('function');
    expect(typeof mod.extractCustomUrlFromURL).toBe('function');
    expect(typeof mod.extractAppIdFromStoreURL).toBe('function');
    // 通用
    expect(typeof mod.decodeHexString).toBe('function');
    expect(typeof mod.encodeHexString).toBe('function');
    expect(typeof mod.bytesToBase64).toBe('function');
    expect(typeof mod.base64ToBytes).toBe('function');
    expect(typeof mod.generateRandomBytes).toBe('function');
    expect(typeof mod.crc32).toBe('function');
    expect(typeof mod.adler32).toBe('function');
    expect(typeof mod.debounce).toBe('function');
    expect(typeof mod.throttle).toBe('function');
    expect(typeof mod.deepClone).toBe('function');
    expect(typeof mod.safeJSONParse).toBe('function');
    expect(typeof mod.getSteamPath).toBe('function');
  });
});

describe('subpath entry ./constants', () => {
  it('导出所有常量', async () => {
    const mod = await import('../src/constants/index.js');
    expect(mod.STEAM_WEB_API_BASE).toBe('https://api.steampowered.com');
    expect(mod.STEAM_STORE_API_BASE).toBe('https://store.steampowered.com');
    expect(mod.STEAM_COMMUNITY_BASE).toBe('https://steamcommunity.com');
    expect(mod.STEAM_CDN_BASE).toBeDefined();
    expect(mod.STEAM_INTERFACES).toBeDefined();
    expect(mod.STEAM_METHODS).toBeDefined();
    expect(mod.EPersonaState).toBeDefined();
    expect(mod.PERSONA_STATE_NAMES).toBeDefined();
    expect(mod.EFriendRelationship).toBeDefined();
    expect(mod.FRIEND_RELATIONSHIP_NAMES).toBeDefined();
    expect(mod.GAME_LANGUAGES).toBeDefined();
    expect(typeof mod.getLanguageName).toBe('function');
  });
});

// ============================================================
// 消费方兼容性验证
// ============================================================
describe('consumer compatibility', () => {
  it('steam-analytics steamkit/index.ts 模拟：符号名一致', async () => {
    const main = await import('../src/index.js');
    const identifiers = await import('../src/identifiers/index.js');
    const client = await import('../src/client/index.js');
    const constants = await import('../src/constants/index.js');

    // steam-analytics 通过以下路径导入，验证符号一致性
    // from '@steam/steamkit/identifiers'
    expect(identifiers.SteamID).toBe(main.SteamID);
    expect(identifiers.GameID).toBe(main.GameID);

    // from '@steam/steamkit/client'
    expect(client.WebAPIClient).toBe(main.WebAPIClient);
    expect(client.createWebAPIClient).toBe(main.createWebAPIClient);
    expect(client.SteamWebAPIError).toBe(main.SteamWebAPIError);

    // from '@steam/steamkit/constants'
    expect(constants.STEAM_WEB_API_BASE).toBe(main.STEAM_WEB_API_BASE);
    expect(constants.EPersonaState).toBe(main.EPersonaState);
  });

  it('steam-analytics steamkit/utils.ts 模拟：工具函数一致', async () => {
    const main = await import('../src/index.js');
    const utils = await import('../src/utils/index.js');

    // steam-analytics 通过 '@steam/steamkit/utils' 导入
    expect(utils.decodeHexString).toBe(main.decodeHexString);
    expect(utils.encodeHexString).toBe(main.encodeHexString);
    expect(utils.crc32).toBe(main.crc32);
    expect(utils.steamTimeToDate).toBe(main.steamTimeToDate);
    expect(utils.formatPlaytime).toBe(main.formatPlaytime);
    expect(utils.isValidApiKey).toBe(main.isValidApiKey);
    expect(utils.getAvatarURL).toBe(main.getAvatarURL);
    expect(utils.debounce).toBe(main.debounce);
  });

  it('steam-game-library steam-web-api.ts 模拟：fetchWithRetry 可调用', async () => {
    const client = await import('../src/client/index.js');

    // steam-game-library 通过 '@steam/steamkit/client' 导入 fetchWithRetry
    expect(typeof client.fetchWithRetry).toBe('function');
    // .length 反映声明参数数量（不含默认值），至少接受 url 参数
    expect(client.fetchWithRetry.length).toBeGreaterThanOrEqual(1);
  });

  it('steam-game-library steam-web-api.ts 模拟：工具函数可调用', async () => {
    const utils = await import('../src/utils/index.js');

    // steam-game-library 通过 '@steam/steamkit/utils' 导入
    expect(typeof utils.getAvatarURL).toBe('function');
    expect(typeof utils.getAppHeaderURL).toBe('function');
    expect(typeof utils.getGameIconURL).toBe('function');
    expect(typeof utils.getStoreURL).toBe('function');
    expect(typeof utils.getCommunityURL).toBe('function');
    expect(typeof utils.formatPlaytime).toBe('function');
    expect(typeof utils.getPersonaStateText).toBe('function');
  });

  it('WebAPIClient 可通过不同配置适配两个消费方', async () => {
    const { WebAPIClient } = await import('../src/client/index.js');

    // steam-analytics 使用 Vite 代理
    const analyticsClient = new WebAPIClient({
      baseUrl: '/api/steamweb',
      enableThrottle: false,
    });
    expect(analyticsClient.baseUrl).toBe('/api/steamweb');

    // steam-game-library/steam/client.ts 使用直连
    const libraryClient = new WebAPIClient({
      baseUrl: 'https://api.steampowered.com',
      enableThrottle: false,
    });
    expect(libraryClient.baseUrl).toBe('https://api.steampowered.com');

    // 两者都是 WebAPIClient 实例
    expect(analyticsClient).toBeInstanceOf(WebAPIClient);
    expect(libraryClient).toBeInstanceOf(WebAPIClient);
  });
});

// ============================================================
// 类型一致性验证（通过 API 调用行为验证）
// ============================================================
describe('type consistency across modules', () => {
  it('SteamWebAPIError 从不同路径导入是同一个类', async () => {
    const main = await import('../src/index.js');
    const client = await import('../src/client/index.js');
    const errors = await import('../src/client/errors.js');

    expect(main.SteamWebAPIError).toBe(client.SteamWebAPIError);
    expect(client.SteamWebAPIError).toBe(errors.SteamWebAPIError);

    // 验证实例检查
    const err = new errors.SteamWebAPIError('test', 500);
    expect(err).toBeInstanceOf(main.SteamWebAPIError);
  });

  it('fetchWithRetry 从不同路径导入是同一个函数', async () => {
    const main = await import('../src/index.js');
    const client = await import('../src/client/index.js');
    const retry = await import('../src/client/retry.js');

    expect(main.fetchWithRetry).toBe(client.fetchWithRetry);
    expect(client.fetchWithRetry).toBe(retry.fetchWithRetry);
  });
});
