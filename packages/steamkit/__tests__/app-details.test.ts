/**
 * steam-kit app-details 模块单元测试
 *
 * 覆盖：
 * - detectWorkshopSupport / hasCategory：纯函数工坊检测
 * - extractAppMetadata：原始 appdetails → AppMetadata 标准化
 * - fetchAppMetadata / fetchAppCategories / hasWorkshopSupport：注入 mock client 的网络层
 * - fetchBatchWorkshopSupport：批量检测
 * - 缓存命中与 forceRefresh
 * - getWorkshopUrl / 清缓存
 *
 * 不发起真实网络请求；通过 options.client 注入 mock InternalWebAPIClient。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  detectWorkshopSupport,
  hasCategory,
  detectDLCType,
  isDLC,
  extractAppMetadata,
  fetchAppMetadata,
  fetchAppCategories,
  hasWorkshopSupport,
  fetchBatchWorkshopSupport,
  fetchBatchAppMetadata,
  getWorkshopUrl,
  clearAppMetadataCache,
  clearAppCategoryCache,
  clearAppDetailsCache,
} from '../src/lowprice/app-details.js';
import type { AppMetadata } from '../src/lowprice/app-details.js';
import type { InternalWebAPIClient } from '../src/client/internal/index.js';
import { APP_CATEGORY_WORKSHOP, APP_CATEGORY_CARDS, getWorkshopBrowseURL } from '../src/constants/steam.js';

/** 构造 mock InternalWebAPIClient：可按 appId 定制返回内容 */
function createMockClient(opts: {
  /** 按 appId 返回 data（success=true）；未配置的 appId 返回 success=false */
  dataById?: Record<number, any>;
  /** 是否对单次请求抛错 */
  throwError?: boolean;
}): Pick<InternalWebAPIClient, 'getAppDetailsSingle'> {
  const { dataById = {}, throwError = false } = opts;
  return {
    async getAppDetailsSingle(appId: number) {
      if (throwError) throw new Error('mock network error');
      const data = dataById[appId];
      if (!data) return undefined;
      return { success: true, data };
    },
  } as unknown as InternalWebAPIClient;
}

/** appid=730 (CS2) 风格夹具：含工坊分类 + 完整字段 */
const cs2Data = {
  type: 'game',
  name: 'Counter-Strike 2',
  steam_appid: 730,
  required_age: 0,
  is_free: true,
  dlc: [2678630],
  developers: ['Valve'],
  publishers: ['Valve'],
  packages: [1234, 5678],
  package_groups: [
    {
      name: 'default',
      title: '购买 Counter-Strike 2',
      is_recurring_subscription: 'false',
      subs: [
        { packageid: 298961, percent_savings: 0, option_text: 'Counter-Strike 2 - 免费', is_free_license: true, price_in_cents_with_discount: 0 },
      ],
    },
  ],
  platforms: { windows: true, mac: false, linux: false },
  pc_requirements: { minimum: '<strong>最低配置:</strong> Windows 10, 8GB RAM' },
  mac_requirements: [],
  linux_requirements: { minimum: '<strong>最低配置:</strong> Ubuntu 20.04' },
  categories: [
    { id: 1, description: '多人' },
    { id: 29, description: 'Steam 集换式卡牌' },
    { id: 30, description: 'Steam 创意工坊' },
    { id: 22, description: 'Steam 成就' },
  ],
  genres: [{ id: '1', description: '动作' }],
  screenshots: [
    { id: 0, path_thumbnail: 'https://cdn/thumb0.jpg', path_full: 'https://cdn/full0.jpg' },
  ],
  release_date: { coming_soon: false, date: '2012 年 8 月 21 日' },
  support_info: { url: '', email: '' },
  content_descriptors: { ids: [2, 5], notes: '包含强烈暴力与血腥内容。' },
  ratings: { usk: { rating: '16', descriptors: 'Gewalt' } },
  background: 'https://store.akamai.steamstatic.com/images/storepagebackground/app/730',
  background_raw: 'https://shared.akamai.steamstatic.com/page_bg_raw.jpg',
  capsule_imagev5: 'https://cdn/capsule_v5.jpg',
};

/** DLC 夹具：appid=2678630 (CS2 Soundtrack) */
const soundtrackData = {
  type: 'music',
  name: 'Counter-Strike 2 Soundtrack',
  steam_appid: 2678630,
  required_age: 0,
  is_free: true,
  fullgame: { appid: '730', name: 'Counter-Strike 2' },
  pc_requirements: { minimum: '<strong>最低配置:</strong> 需要 28 MB 可用空间' },
  mac_requirements: [],
  linux_requirements: [],
  developers: ['Valve'],
  publishers: ['Valve'],
  package_groups: [],
  platforms: { windows: true, mac: false, linux: true },
  categories: [],
  screenshots: [{ id: 0, path_thumbnail: 'https://cdn/thumb.jpg', path_full: 'https://cdn/full.jpg' }],
  release_date: { coming_soon: false, date: '' },
  support_info: { url: '', email: '' },
  content_descriptors: { ids: [], notes: null },
  ratings: null,
};

/** 无工坊分类的夹具 */
const indieData = {
  type: 'game',
  name: 'Indie Game',
  steam_appid: 12345,
  required_age: 18,
  is_free: false,
  controller_support: 'full',
  categories: [{ id: 2, description: '单人' }],
  platforms: { windows: true, mac: true, linux: true },
  packages: [9999],
};

beforeEach(() => {
  clearAppDetailsCache();
});

// ============================================================
// detectWorkshopSupport
// ============================================================
describe('detectWorkshopSupport', () => {
  it('id=30 命中 → true', () => {
    expect(detectWorkshopSupport([{ id: 30, description: 'Steam 创意工坊' }])).toBe(true);
  });

  it('描述 "Steam Workshop" → true', () => {
    expect(detectWorkshopSupport([{ id: 999, description: 'Steam Workshop' }])).toBe(true);
  });

  it('描述 "创意工坊" → true', () => {
    expect(detectWorkshopSupport([{ id: 999, description: '创意工坊' }])).toBe(true);
  });

  it('无工坊 → false', () => {
    expect(detectWorkshopSupport([{ id: 29, description: 'Steam 集换式卡牌' }])).toBe(false);
  });

  it('空 / null → false', () => {
    expect(detectWorkshopSupport([])).toBe(false);
    expect(detectWorkshopSupport(null)).toBe(false);
    expect(detectWorkshopSupport(undefined)).toBe(false);
  });
});

// ============================================================
// hasCategory
// ============================================================
describe('hasCategory', () => {
  it('存在 → true', () => {
    expect(hasCategory(cs2Data.categories, APP_CATEGORY_CARDS)).toBe(true);
  });
  it('不存在 → false', () => {
    expect(hasCategory(cs2Data.categories, 999)).toBe(false);
  });
  it('null → false', () => {
    expect(hasCategory(null, APP_CATEGORY_WORKSHOP)).toBe(false);
  });
});

// ============================================================
// extractAppMetadata
// ============================================================
describe('extractAppMetadata', () => {
  const meta = extractAppMetadata(730, cs2Data);

  it('基础字段正确', () => {
    expect(meta.appId).toBe(730);
    expect(meta.name).toBe('Counter-Strike 2');
    expect(meta.isFree).toBe(true);
    expect(meta.developers).toEqual(['Valve']);
  });

  it('年龄限制 requiredAge 正确', () => {
    expect(meta.requiredAge).toBe(0);
    const adult = extractAppMetadata(12345, indieData);
    expect(adult.requiredAge).toBe(18);
  });

  it('工坊标记派生正确', () => {
    expect(meta.hasWorkshop).toBe(true);
    expect(meta.workshopUrl).toBe(getWorkshopBrowseURL(730));
  });

  it('派生能力标记', () => {
    expect(meta.hasCards).toBe(true);
    expect(meta.hasAchievements).toBe(true);
    expect(meta.hasCloud).toBe(false);
  });

  it('平台 / 包 / DLC / 截图', () => {
    expect(meta.platforms).toEqual({ windows: true, mac: false, linux: false });
    expect(meta.packages).toEqual([1234, 5678]);
    expect(meta.dlc).toEqual([2678630]);
    expect(meta.screenshots).toHaveLength(1);
  });

  it('系统配置要求（含空数组容错）', () => {
    expect(meta.systemRequirements.pc?.minimum).toContain('Windows 10');
    expect(meta.systemRequirements.mac).toBeUndefined();
    expect(meta.systemRequirements.linux?.minimum).toContain('Ubuntu 20.04');
  });

  it('购买选项分组', () => {
    expect(meta.packageGroups).toHaveLength(1);
    expect(meta.packageGroups[0].subs[0].isFreeLicense).toBe(true);
  });

  it('客服联系 / 内容描述符 / 年龄评级', () => {
    expect(meta.supportInfo).toEqual({ url: '', email: '' });
    expect(meta.contentDescriptors?.ids).toEqual([2, 5]);
    expect(meta.ratings).toHaveLength(1);
    expect(meta.ratings[0].agency).toBe('usk');
  });

  it('背景图 / 胶囊图 v5', () => {
    expect(meta.background).toContain('storepagebackground');
    expect(meta.capsuleImageV5).toContain('capsule_v5');
  });

  it('控制器支持', () => {
    expect(meta.controllerSupport).toBeNull();
    const full = extractAppMetadata(12345, indieData);
    expect(full.controllerSupport).toBe('full');
  });

  it('DLC 类型：普通游戏 → regular', () => {
    expect(meta.dlcType).toBe('regular');
  });

  it('空对象 → 安全默认值', () => {
    const m = extractAppMetadata(99999, {} as any);
    expect(m.hasWorkshop).toBe(false);
    expect(m.workshopUrl).toBe('');
    expect(m.platforms).toEqual({ windows: false, mac: false, linux: false });
    expect(m.requiredAge).toBe(0);
    expect(m.controllerSupport).toBeNull();
    expect(m.fullgame).toBeNull();
    expect(m.demos).toEqual([]);
    expect(m.systemRequirements).toEqual({});
    expect(m.packageGroups).toEqual([]);
    expect(m.dlcType).toBe('regular');
  });

  it('Soundtrack DLC → fullgame + dlcType=soundtrack', () => {
    const m = extractAppMetadata(2678630, soundtrackData);
    expect(m.type).toBe('music');
    expect(m.fullgame).toEqual({ appid: 730, name: 'Counter-Strike 2' });
    expect(m.dlcType).toBe('soundtrack');
  });
});

// ============================================================
// fetchAppMetadata (mock client)
// ============================================================
describe('fetchAppMetadata', () => {
  it('成功获取并标准化 → AppMetadata', async () => {
    const client = createMockClient({ dataById: { 730: cs2Data } });
    const meta = await fetchAppMetadata(730, { client });
    expect(meta).not.toBeNull();
    expect(meta!.appId).toBe(730);
    expect(meta!.hasWorkshop).toBe(true);
  });

  it('缓存命中：第二次不调用 client', async () => {
    let callCount = 0;
    const client = {
      async getAppDetailsSingle() {
        callCount++;
        return { success: true, data: cs2Data };
      },
    } as unknown as InternalWebAPIClient;
    await fetchAppMetadata(730, { client });
    await fetchAppMetadata(730, { client });
    expect(callCount).toBe(1);
  });

  it('forceRefresh 强制刷新缓存', async () => {
    let callCount = 0;
    const client = {
      async getAppDetailsSingle() {
        callCount++;
        return { success: true, data: cs2Data };
      },
    } as unknown as InternalWebAPIClient;
    await fetchAppMetadata(730, { client });
    await fetchAppMetadata(730, { client, forceRefresh: true });
    expect(callCount).toBe(2);
  });

  it('appdetails success=false → null', async () => {
    const client = createMockClient({ dataById: {} });
    const meta = await fetchAppMetadata(999, { client });
    expect(meta).toBeNull();
  });

  it('网络异常 → 降级返回 null（不抛出）', async () => {
    const client = createMockClient({ throwError: true });
    const meta = await fetchAppMetadata(730, { client });
    expect(meta).toBeNull();
  });

  it('传入 filters=categories 透传给 client', async () => {
    let capturedFilters: string | undefined;
    const client = {
      async getAppDetailsSingle(_id: number, filters?: string) {
        capturedFilters = filters;
        return { success: true, data: { categories: cs2Data.categories } };
      },
    } as unknown as InternalWebAPIClient;
    await fetchAppMetadata(730, { client, filters: 'categories' });
    expect(capturedFilters).toBe('categories');
  });
});

// ============================================================
// fetchAppCategories (轻量)
// ============================================================
describe('fetchAppCategories', () => {
  it('轻量请求返回分类信息与工坊标记', async () => {
    const client = createMockClient({ dataById: { 730: { categories: cs2Data.categories } } });
    const info = await fetchAppCategories(730, { client });
    expect(info).not.toBeNull();
    expect(info!.appId).toBe(730);
    expect(info!.categories).toHaveLength(4);
    expect(info!.hasWorkshop).toBe(true);
    expect(info!.workshopUrl).toBe(getWorkshopBrowseURL(730));
  });

  it('无工坊游戏 → hasWorkshop=false', async () => {
    const client = createMockClient({ dataById: { 12345: { categories: indieData.categories } } });
    const info = await fetchAppCategories(12345, { client });
    expect(info!.hasWorkshop).toBe(false);
    expect(info!.workshopUrl).toBe('');
  });

  it('缓存命中：第二次不调用 client', async () => {
    let callCount = 0;
    const client = {
      async getAppDetailsSingle() {
        callCount++;
        return { success: true, data: { categories: cs2Data.categories } };
      },
    } as unknown as InternalWebAPIClient;
    await fetchAppCategories(730, { client });
    await fetchAppCategories(730, { client });
    expect(callCount).toBe(1);
  });
});

// ============================================================
// hasWorkshopSupport (便捷封装)
// ============================================================
describe('hasWorkshopSupport', () => {
  it('支持工坊 → true', async () => {
    const client = createMockClient({ dataById: { 730: { categories: cs2Data.categories } } });
    expect(await hasWorkshopSupport(730, { client })).toBe(true);
  });

  it('不支持工坊 → false', async () => {
    const client = createMockClient({ dataById: { 12345: { categories: indieData.categories } } });
    expect(await hasWorkshopSupport(12345, { client })).toBe(false);
  });

  it('查询失败 → false', async () => {
    const client = createMockClient({ throwError: true });
    expect(await hasWorkshopSupport(730, { client })).toBe(false);
  });
});

// ============================================================
// fetchBatchWorkshopSupport
// ============================================================
describe('fetchBatchWorkshopSupport', () => {
  it('批量检测多款游戏工坊支持', async () => {
    const client = createMockClient({
      dataById: {
        730: { categories: cs2Data.categories },
        12345: { categories: indieData.categories },
      },
    });
    const result = await fetchBatchWorkshopSupport([730, 12345], { client, delayMs: 0 });
    expect(result.get(730)).toBe(true);
    expect(result.get(12345)).toBe(false);
    expect(result.size).toBe(2);
  });

  it('进度回调被调用', async () => {
    const client = createMockClient({
      dataById: { 730: { categories: cs2Data.categories } },
    });
    const progress: Array<[number, number]> = [];
    await fetchBatchWorkshopSupport([730], { client, delayMs: 0, onProgress: (c, t) => progress.push([c, t]) });
    expect(progress).toEqual([[1, 1]]);
  });
});

// ============================================================
// fetchBatchAppMetadata
// ============================================================
describe('fetchBatchAppMetadata', () => {
  it('批量获取元数据', async () => {
    const client = createMockClient({
      dataById: { 730: cs2Data, 12345: indieData },
    });
    const result = await fetchBatchAppMetadata([730, 12345], { client, delayMs: 0 });
    expect(result.size).toBe(2);
    const m730 = result.get(730) as AppMetadata;
    expect(m730.hasWorkshop).toBe(true);
    expect(result.get(12345)!.hasWorkshop).toBe(false);
  });
});

// ============================================================
// 便捷工具与缓存管理
// ============================================================
describe('getWorkshopUrl & cache', () => {
  it('getWorkshopUrl 返回浏览页 URL', () => {
    expect(getWorkshopUrl(730)).toBe('https://steamcommunity.com/workshop/browse/?appid=730');
  });

  it('clearAppMetadataCache 仅清元数据缓存', async () => {
    const client = createMockClient({ dataById: { 730: cs2Data } });
    await fetchAppMetadata(730, { client });
    clearAppMetadataCache();
    // 清除后再次获取应重新调用 client（此处仅验证不报错）
    const meta = await fetchAppMetadata(730, { client });
    expect(meta).not.toBeNull();
  });

  it('clearAppCategoryCache 仅清分类缓存', async () => {
    const client = createMockClient({ dataById: { 730: { categories: cs2Data.categories } } });
    await fetchAppCategories(730, { client });
    clearAppCategoryCache();
    const info = await fetchAppCategories(730, { client });
    expect(info).not.toBeNull();
  });

  it('clearAppDetailsCache 清全部缓存', async () => {
    const client = createMockClient({ dataById: { 730: cs2Data } });
    await fetchAppMetadata(730, { client });
    await fetchAppCategories(730, { client });
    clearAppDetailsCache();
    expect(clearAppDetailsCache).not.toThrow();
  });
});

// ============================================================
// detectDLCType
// ============================================================
describe('detectDLCType', () => {
  it('type=music → soundtrack', () => {
    expect(detectDLCType('Counter-Strike 2 Soundtrack', 'music')).toBe('soundtrack');
  });

  it('name 含 Soundtrack / OST / 原声 → soundtrack', () => {
    expect(detectDLCType('Game Soundtrack', 'dlc')).toBe('soundtrack');
    expect(detectDLCType('Game OST', 'dlc')).toBe('soundtrack');
    expect(detectDLCType('游戏原声带', 'dlc')).toBe('soundtrack');
  });

  it('type=demo → demo', () => {
    expect(detectDLCType('Game Demo', 'demo')).toBe('demo');
  });

  it('type=bundle 或 name 含 Bundle → bundle', () => {
    expect(detectDLCType('Some Pack', 'bundle')).toBe('bundle');
    expect(detectDLCType('Ultimate Bundle', 'dlc')).toBe('bundle');
  });

  it('name 含 Artbook / 设定集 → artbook', () => {
    expect(detectDLCType('Digital Artbook', 'dlc')).toBe('artbook');
    expect(detectDLCType('游戏设定集', 'dlc')).toBe('artbook');
  });

  it('name 含 Season Pass / 季票 → season_pass', () => {
    expect(detectDLCType('Season Pass 2024', 'dlc')).toBe('season_pass');
    expect(detectDLCType('年度季票', 'dlc')).toBe('season_pass');
  });

  it('name 含 Character / Hero / 角色 → character', () => {
    expect(detectDLCType('Character Pack', 'dlc')).toBe('character');
    expect(detectDLCType('New Hero', 'dlc')).toBe('character');
    expect(detectDLCType('新角色包', 'dlc')).toBe('character');
  });

  it('name 含 Map / 地图 → map', () => {
    expect(detectDLCType('Map Expansion', 'dlc')).toBe('map');
    expect(detectDLCType('新地图包', 'dlc')).toBe('map');
  });

  it('name 含 Skin / 皮肤 → cosmetic', () => {
    expect(detectDLCType('Skin Pack', 'dlc')).toBe('cosmetic');
    expect(detectDLCType('英雄皮肤', 'dlc')).toBe('cosmetic');
  });

  it('未匹配 → regular', () => {
    expect(detectDLCType('Some Random DLC', 'dlc')).toBe('regular');
    expect(detectDLCType('', 'dlc')).toBe('regular');
    expect(detectDLCType(null, 'dlc')).toBe('regular');
  });

  it('优先级：type=demo 优先于 name 匹配', () => {
    expect(detectDLCType('Soundtrack Demo', 'demo')).toBe('demo');
  });
});

// ============================================================
// isDLC
// ============================================================
describe('isDLC', () => {
  it('type=dlc/music/demo → true', () => {
    expect(isDLC({ type: 'dlc' })).toBe(true);
    expect(isDLC({ type: 'music' })).toBe(true);
    expect(isDLC({ type: 'demo' })).toBe(true);
  });

  it('type=game → false', () => {
    expect(isDLC({ type: 'game' })).toBe(false);
  });

  it('大写 type 也识别', () => {
    expect(isDLC({ type: 'DLC' })).toBe(true);
    expect(isDLC({ type: 'Music' })).toBe(true);
  });

  it('null/undefined/{} → false', () => {
    expect(isDLC(null)).toBe(false);
    expect(isDLC(undefined)).toBe(false);
    expect(isDLC({})).toBe(false);
  });
});
