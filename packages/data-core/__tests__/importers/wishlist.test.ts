/**
 * 愿望单导入器测试
 * 覆盖 wishlist.json 标准格式和直接数组格式
 */

import { describe, it, expect } from 'vitest';
import {
  parseWishlistData,
  parseWishlistJSON,
} from '../../src/importers/wishlist.js';
import type { WishlistJSONRaw, WishlistJSONItem } from '../../src/types/wishlist.js';

// ═══ 标准愿望单格式 { version, data[] } ═══

const wishlistItems: WishlistJSONItem[] = [
  {
    gameid: ['steam', 'app/1086940'],
    title: 'Baldur\'s Gate 3',
    url: 'https://store.steampowered.com/app/1086940',
    added_date: '2023/06/01',
    release_date: '2023/08/03',
    release_string: '2023-08-03',
    priority: 1,
    free: false,
    windows: true,
    mac: false,
    linux: false,
    reviews: {
      total: 500000,
      percent_positive: 93,
      review_score: 9,
      review_score_desc: 'Overwhelmingly Positive',
    },
    tags: [
      { id: 1, name: 'RPG' },
      { id: 2, name: 'Story Rich' },
    ],
    is_early_access: false,
    price: '¥298.00',
    discount: 10,
    note: '期待已久',
    purchased: false,
  },
  {
    gameid: ['steam', 'app/1245620'],
    title: 'Elden Ring',
    url: 'https://store.steampowered.com/app/1245620',
    added_date: '2022/01/15',
    release_date: '2022/02/25',
    release_string: '2022-02-25',
    priority: 2,
    free: false,
    windows: true,
    mac: false,
    linux: false,
    reviews: {
      total: 1000000,
      percent_positive: 90,
      review_score: 9,
      review_score_desc: 'Very Positive',
    },
    tags: [
      { id: 1, name: 'Souls-like' },
      { id: 2, name: 'Open World' },
    ],
    is_early_access: false,
    price: '',
    discount: 0,
    note: '',
    purchased: false,
  },
];

const wishlistRaw: WishlistJSONRaw = {
  version: 1,
  data: wishlistItems,
};

describe('parseWishlistJSON', () => {
  it('应解析标准愿望单格式 { version, data[] }', () => {
    const content = JSON.stringify(wishlistRaw);
    const result = parseWishlistJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);

    const bg3 = result.data[0];
    expect(bg3.appId).toBe(1086940);
    expect(bg3.name).toBe("Baldur's Gate 3");
    expect(bg3.addedDate).toBe('2023-06-01'); // / → -
    expect(bg3.releaseDate).toBe('2023-08-03');
    expect(bg3.currentPrice).toBe(298);
    expect(bg3.currentDiscount).toBe(10);
    expect(bg3.priority).toBe(1);
    expect(bg3.isInLibrary).toBe(false);
    expect(bg3.url).toContain('1086940');
    expect(bg3.note).toBe('期待已久');
    expect(bg3.tags).toEqual(['RPG', 'Story Rich']);
  });

  it('应解析直接数组格式', () => {
    const content = JSON.stringify(wishlistItems);
    const result = parseWishlistJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
  });

  it('应计算原价（当有折扣时）', () => {
    const content = JSON.stringify(wishlistRaw);
    const result = parseWishlistJSON(content);

    // currentPrice=298, discount=10% → original = 298 / 0.9 ≈ 331.11
    expect(result.data[0].originalPrice).toBeCloseTo(331.11, 1);
  });

  it('应从 URL 提取 AppID（当 gameid 提取失败时）', () => {
    const items = [
      {
        ...wishlistItems[0],
        gameid: [], // 空 gameid
      },
    ];
    const content = JSON.stringify(items);
    const result = parseWishlistJSON(content);

    expect(result.success).toBe(true);
    expect(result.data[0].appId).toBe(1086940); // 从 URL 提取
  });

  it('应跳过无法提取 AppID 的记录', () => {
    const items = [
      {
        title: 'NoAppId',
        url: 'https://example.com/no-app-id',
        gameid: [],
        price: '',
        discount: 0,
        note: '',
        purchased: false,
      },
    ];
    const content = JSON.stringify(items);
    const result = parseWishlistJSON(content);

    expect(result.success).toBe(false); // 0 条成功解析
    expect(result.stats.skipped).toBe(1);
  });

  it('应处理无效 JSON', () => {
    const result = parseWishlistJSON('{invalid}');

    expect(result.success).toBe(false);
  });

  it('应处理非愿望单格式 JSON', () => {
    const result = parseWishlistJSON('{"key": "value"}');

    expect(result.success).toBe(false);
  });

  it('应解析评测信息', () => {
    const content = JSON.stringify(wishlistRaw);
    const result = parseWishlistJSON(content);

    expect(result.data[0].reviewsCount).toBe(500000);
    expect(result.data[0].reviewsPositivePercent).toBe(93);
  });
});

describe('parseWishlistData（自动检测）', () => {
  it('应解析 JSON 愿望单', () => {
    const content = JSON.stringify(wishlistRaw);
    const result = parseWishlistData(content);

    expect(result.success).toBe(true);
    expect(result.format).toBe('json');
  });

  it('应拒绝非 JSON 格式', () => {
    const result = parseWishlistData('appid,name\n1,Test');

    expect(result.success).toBe(false);
  });
});
