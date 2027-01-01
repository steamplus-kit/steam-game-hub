/**
 * 游戏库导入器测试
 * 覆盖 CSV / JSON / extracted_games.json 三种格式
 */

import { describe, it, expect } from 'vitest';
import {
  parseGameData,
  parseGameJSON,
  parseGameCSV,
} from '../../src/importers/game.js';
import type { SteamGameJSONItem, ExtractedGameItem } from '../../src/types/game.js';

// ═══ 标准游戏库 JSON 格式 ═══

const standardGameJSON: SteamGameJSONItem[] = [
  {
    appid: 570,
    name_cn: 'Dota 2',
    name_en: 'Dota 2',
    rating: 90,
    review_count: 1000000,
    discount: '',
    cn_price: 0,
    lowest_price: 0,
    lowest_region: 'CN',
    price_diff: 0,
    cover_image: 'https://example.com/dota2.jpg',
    steam_url: 'https://store.steampowered.com/app/570',
    region_prices: {
      CN: { code: 'CN', price_cny: 0, original: '免费' },
      US: { code: 'US', price_cny: 0, original: 'Free' },
    },
  },
  {
    appid: 578080,
    name_cn: '绝地求生',
    name_en: "PLAYERUNKNOWN'S BATTLEGROUNDS",
    rating: 70,
    review_count: 500000,
    discount: '-50%',
    cn_price: 49,
    lowest_price: 49,
    lowest_region: 'CN',
    price_diff: 0,
    cover_image: 'https://example.com/pubg.jpg',
    steam_url: 'https://store.steampowered.com/app/578080',
    region_prices: {
      CN: { code: 'CN', price_cny: 49, original: '¥49' },
      TR: { code: 'TR', price_cny: 12, original: '₺89.99' },
    },
  },
];

// ═══ extracted_games.json 精简格式 ═══

const extractedGames: ExtractedGameItem[] = [
  {
    id: 570,
    n: 'Dota 2',
    ne: 'Dota 2',
    r: 90,
    rc: 1000000,
    d: '',
    cp: 0,
    lp: 0,
    li: -1,
    df: 0,
    c: 'https://example.com/dota2.jpg',
    ap: [
      { code: 'CN', price_cny: 0, original: '免费' },
      { code: 'US', price_cny: 0, original: 'Free' },
    ],
  },
  {
    id: 730,
    n: '反恐精英 2',
    ne: 'Counter-Strike 2',
    r: 88,
    rc: 8000000,
    d: '',
    cp: 0,
    lp: 0,
    li: -1,
    df: 0,
    c: '',
    ap: [],
  },
];

// ═══ Steam 28列 CSV 格式 ═══

const gameCSV = [
  'appid,名称,好评率,评论数,折扣,国区价格,史低价,最低区域,价差,封面图,steam_url,中国(CNY)_价格(CNY),土耳其(CNY)_价格(CNY)',
  '570,Dota 2,90,1000000,,0,0,CN,0,https://example.com/dota2.jpg,https://store.steampowered.com/app/570,0,0',
  '578080,绝地求生,70,500000,-50%,49,49,CN,0,https://example.com/pubg.jpg,https://store.steampowered.com/app/578080,49,12',
].join('\n');

describe('parseGameJSON', () => {
  it('应解析标准游戏库 JSON 格式', () => {
    const content = JSON.stringify(standardGameJSON);
    const result = parseGameJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(result.format).toBe('json');
    expect(result.type).toBe('game');

    const dota = result.data[0];
    expect(dota.appId).toBe(570);
    expect(dota.name.cn).toBe('Dota 2');
    expect(dota.name.en).toBe('Dota 2');
    expect(dota.pricing.cnPrice).toBe(0);
    expect(dota.pricing.regionPrices['CN'].price_cny).toBe(0);
    expect(dota.metadata.rating).toBe(90);
    expect(dota.metadata.reviewCount).toBe(1000000);
  });

  it('应解析 extracted_games.json 精简格式', () => {
    const content = JSON.stringify(extractedGames);
    const result = parseGameJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);

    const dota = result.data[0];
    expect(dota.appId).toBe(570);
    expect(dota.name.cn).toBe('Dota 2');
    expect(dota.pricing.cnPrice).toBe(0);
    expect(dota.pricing.lowestRegion).toBe('CN'); // li = -1 → CN
    expect(dota.pricing.regionPrices['CN'].price_cny).toBe(0);
  });

  it('应处理无效 JSON', () => {
    const result = parseGameJSON('{invalid json}');

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('应处理非数组 JSON', () => {
    const result = parseGameJSON('{"key": "value"}');

    expect(result.success).toBe(false);
    expect(result.errors).toContain('JSON 数据不是数组格式');
  });

  it('应处理无法识别的 JSON 格式', () => {
    const result = parseGameJSON(JSON.stringify([{ unknown: 'format' }]));

    expect(result.success).toBe(false);
    expect(result.errors).toContain('无法识别的 JSON 游戏数据格式');
  });
});

describe('parseGameCSV', () => {
  it('应解析 Steam 28列 CSV 格式', () => {
    const result = parseGameCSV(gameCSV);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);

    const dota = result.data[0];
    expect(dota.appId).toBe(570);
    expect(dota.name.cn).toBe('Dota 2');
    expect(dota.pricing.cnPrice).toBe(0);
    expect(dota.metadata.rating).toBe(90);
    expect(dota.pricing.regionPrices['中国(CNY)'].price_cny).toBe(0);
  });

  it('应解析第二行游戏的折扣和区域价格', () => {
    const result = parseGameCSV(gameCSV);
    const pubg = result.data[1];

    expect(pubg.appId).toBe(578080);
    expect(pubg.name.cn).toBe('绝地求生');
    expect(pubg.pricing.cnPrice).toBe(49);
    expect(pubg.pricing.discount).toBe('-50%');
    expect(pubg.pricing.regionPrices['中国(CNY)'].price_cny).toBe(49);
    expect(pubg.pricing.regionPrices['土耳其(CNY)'].price_cny).toBe(12);
  });

  it('应拒绝非游戏 CSV 格式', () => {
    const csv = 'name,age\nAlice,30\nBob,25';
    const result = parseGameCSV(csv);

    expect(result.success).toBe(false);
  });

  it('应处理空 CSV', () => {
    const result = parseGameCSV('');

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('应跳过无效行（无 appid）', () => {
    const csv = 'appid,名称\n,Dota 2\n730,CS2';
    const result = parseGameCSV(csv);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].appId).toBe(730);
    expect(result.stats.skipped).toBe(1);
  });
});

describe('parseGameData（自动检测）', () => {
  it('应自动检测并解析 JSON 格式', () => {
    const content = JSON.stringify(standardGameJSON);
    const result = parseGameData(content, 'games.json');

    expect(result.success).toBe(true);
    expect(result.format).toBe('json');
  });

  it('应自动检测并解析 CSV 格式', () => {
    const result = parseGameData(gameCSV, 'steam_games.csv');

    expect(result.success).toBe(true);
    expect(result.format).toBe('csv');
  });

  it('应自动检测 extracted_games.json 格式', () => {
    const content = JSON.stringify(extractedGames);
    const result = parseGameData(content, 'extracted_games.json');

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
  });

  it('无文件名时应通过内容检测格式', () => {
    const content = JSON.stringify(standardGameJSON);
    const result = parseGameData(content);

    expect(result.success).toBe(true);
  });

  it('应处理无法识别的格式', () => {
    const result = parseGameData('???random content???');

    expect(result.success).toBe(false);
  });
});
