/**
 * 游玩时长导入器测试
 * 覆盖 JSON 和 CSV 格式
 */

import { describe, it, expect } from 'vitest';
import {
  parsePlaytimeData,
  parsePlaytimeJSON,
  parsePlaytimeCSV,
} from '../../src/importers/playtime.js';

// ═══ JSON 格式 ═══

const playtimeJSON = [
  {
    appid: 570,
    name: 'Dota 2',
    playtime_forever_minutes: 60000,
    playtime_2weeks_minutes: 300,
    last_played_timestamp: 1718668800,
    store_url: 'https://store.steampowered.com/app/570',
  },
  {
    appid: 730,
    name: 'Counter-Strike 2',
    playtime_forever_minutes: 120000,
    playtime_2weeks_minutes: 600,
    last_played_timestamp: 1718668800,
  },
];

const playtimeJSONWithRecords = {
  records: playtimeJSON,
};

// ═══ CSV 格式 ═══

const playtimeCSV = [
  'AppID,名称,总游玩时长(分钟),总游玩时长(小时),最近两周(分钟),最近两周(小时),最后游玩',
  '570,Dota 2,60000,1000,300,5,1718668800',
  '730,Counter-Strike 2,120000,2000,600,10,1718668800',
].join('\n');

describe('parsePlaytimeJSON', () => {
  it('应解析数组格式 JSON', () => {
    const content = JSON.stringify(playtimeJSON);
    const result = parsePlaytimeJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);

    const dota = result.data[0];
    expect(dota.appId).toBe(570);
    expect(dota.name).toBe('Dota 2');
    expect(dota.foreverMinutes).toBe(60000);
    expect(dota.foreverHours).toBe(1000);
    expect(dota.twoWeeksMinutes).toBe(300);
    expect(dota.lastPlayedTimestamp).toBe(1718668800);
    expect(dota.lastPlayedDate).toBe('2024-06-18');
  });

  it('应解析 { records: [] } 格式 JSON', () => {
    const content = JSON.stringify(playtimeJSONWithRecords);
    const result = parsePlaytimeJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
  });

  it('应处理无效 JSON', () => {
    const result = parsePlaytimeJSON('{invalid}');

    expect(result.success).toBe(false);
  });

  it('应处理非数组非 records 格式', () => {
    const result = parsePlaytimeJSON('{"key": "value"}');

    expect(result.success).toBe(false);
  });

  it('应跳过缺少 appid 的记录', () => {
    const content = JSON.stringify([
      { name: 'NoAppId', playtime_forever_minutes: 100 },
      { appid: 730, name: 'CS2', playtime_forever_minutes: 200 },
    ]);
    const result = parsePlaytimeJSON(content);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.stats.skipped).toBe(1);
  });

  it('应自动计算小时数（当未提供时）', () => {
    const content = JSON.stringify([
      { appid: 570, name: 'Dota 2', playtime_forever_minutes: 120 },
    ]);
    const result = parsePlaytimeJSON(content);

    expect(result.data[0].foreverHours).toBe(2);
  });
});

describe('parsePlaytimeCSV', () => {
  it('应解析游玩时长 CSV', () => {
    const result = parsePlaytimeCSV(playtimeCSV);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);

    const dota = result.data[0];
    expect(dota.appId).toBe(570);
    expect(dota.name).toBe('Dota 2');
    expect(dota.foreverMinutes).toBe(60000);
    expect(dota.foreverHours).toBe(1000);
    expect(dota.twoWeeksMinutes).toBe(300);
    expect(dota.lastPlayedTimestamp).toBe(1718668800);
  });

  it('应拒绝非时长 CSV', () => {
    const csv = 'name,age\nAlice,30';
    const result = parsePlaytimeCSV(csv);

    expect(result.success).toBe(false);
  });

  it('应跳过无效行', () => {
    const csv = 'AppID,名称,总游玩时长(分钟)\n,Dota 2\n730,CS2,100';
    const result = parsePlaytimeCSV(csv);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.stats.skipped).toBe(1);
  });

  it('应处理日期字符串格式的最后游玩', () => {
    const csv = 'AppID,名称,总游玩时长(分钟),最后游玩\n570,Dota 2,100,2024-06-18';
    const result = parsePlaytimeCSV(csv);

    expect(result.success).toBe(true);
    expect(result.data[0].lastPlayedDate).toBe('2024-06-18');
    expect(result.data[0].lastPlayedTimestamp).toBeGreaterThan(0);
  });
});

describe('parsePlaytimeData（自动检测）', () => {
  it('应自动检测 JSON 格式', () => {
    const content = JSON.stringify(playtimeJSON);
    const result = parsePlaytimeData(content);

    expect(result.success).toBe(true);
    expect(result.format).toBe('json');
  });

  it('应自动检测 CSV 格式', () => {
    const result = parsePlaytimeData(playtimeCSV);

    expect(result.success).toBe(true);
    expect(result.format).toBe('csv');
  });

  it('应处理无法识别的格式', () => {
    const result = parsePlaytimeData('???random???');

    expect(result.success).toBe(false);
  });
});
