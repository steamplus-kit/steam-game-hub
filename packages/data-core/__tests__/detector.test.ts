/**
 * 格式检测器测试
 * 覆盖 detectDataFormatAndType、文件名检测、格式识别函数
 */

import { describe, it, expect } from 'vitest';
import {
  detectDataFormatAndType,
  detectFormatByFileName,
  detectTypeByFileName,
  isSteamReportFormat,
  isExtractedGamesFormat,
  isStandardGameJSON,
} from '../src/parsers/detector.js';
import { isSteamGameCSV, isPlaytimeCSV, isLicenseCSV, isHistoryCSV, isFamilyCSV, hasColumns } from '../src/parsers/csv.js';

describe('detectFormatByFileName', () => {
  it('应检测 CSV/TSV 扩展名', () => {
    expect(detectFormatByFileName('games.csv')).toBe('csv');
    expect(detectFormatByFileName('data.tsv')).toBe('csv');
  });

  it('应检测 JSON 扩展名', () => {
    expect(detectFormatByFileName('games.json')).toBe('json');
  });

  it('应检测 HTML 扩展名', () => {
    expect(detectFormatByFileName('page.html')).toBe('html');
    expect(detectFormatByFileName('page.htm')).toBe('html');
  });

  it('应返回 unknown', () => {
    expect(detectFormatByFileName('file.txt')).toBe('unknown');
  });
});

describe('detectTypeByFileName', () => {
  it('应检测各类型文件名', () => {
    expect(detectTypeByFileName('wishlist.json')).toBe('wishlist');
    expect(detectTypeByFileName('愿望单.json')).toBe('wishlist');
    expect(detectTypeByFileName('playtime.json')).toBe('playtime');
    expect(detectTypeByFileName('license.json')).toBe('license');
    expect(detectTypeByFileName('history.json')).toBe('history');
    expect(detectTypeByFileName('steam_games.csv')).toBe('game');
    expect(detectTypeByFileName('extracted_games.json')).toBe('game');
    expect(detectTypeByFileName('family.csv')).toBe('collection');
    expect(detectTypeByFileName('random.txt')).toBe('unknown');
  });
});

describe('detectDataFormatAndType', () => {
  it('应基于文件名检测（高置信度）', () => {
    const result = detectDataFormatAndType('appid,名称\n1,Test', 'steam_games.csv');
    expect(result.format).toBe('csv');
    expect(result.type).toBe('game');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('应基于内容检测 JSON 游戏格式', () => {
    const content = JSON.stringify([{ appid: 1, name_cn: 'Test' }]);
    const result = detectDataFormatAndType(content);
    expect(result.format).toBe('json');
    expect(result.type).toBe('game');
  });

  it('应检测 Steam_Report 格式', () => {
    const content = JSON.stringify({
      history: [{ date: '2024-01-01', item: 'Test' }],
      licenses: [{ date: '2024-01-01', item: 'Test', method: 'store' }],
    });
    const result = detectDataFormatAndType(content);
    expect(result.type).toBe('steam-report');
  });

  it('应检测 CSV 时长格式', () => {
    const content = 'AppID,名称,总游玩时长(分钟)\n1,Test,100';
    const result = detectDataFormatAndType(content);
    expect(result.format).toBe('csv');
    expect(result.type).toBe('playtime');
  });

  it('应检测 HTML 格式', () => {
    const result = detectDataFormatAndType('<!DOCTYPE html><html>...');
    expect(result.format).toBe('html');
  });

  it('应返回 unknown', () => {
    const result = detectDataFormatAndType('???random???');
    expect(result.format).toBe('unknown');
    expect(result.confidence).toBe(0);
  });
});

describe('格式识别函数', () => {
  it('isSteamReportFormat', () => {
    expect(isSteamReportFormat({ history: [], licenses: [] })).toBe(true);
    expect(isSteamReportFormat({ history: [] })).toBe(false);
    expect(isSteamReportFormat(null)).toBe(false);
  });

  it('isExtractedGamesFormat', () => {
    expect(isExtractedGamesFormat([{ id: 1, n: 'Game' }])).toBe(true);
    expect(isExtractedGamesFormat([{ id: 1, ne: 'Game' }])).toBe(true);
    expect(isExtractedGamesFormat([])).toBe(false);
    expect(isExtractedGamesFormat([{ appid: 1 }])).toBe(false);
  });

  it('isStandardGameJSON', () => {
    expect(isStandardGameJSON([{ appid: 1, name_cn: 'Game' }])).toBe(true);
    expect(isStandardGameJSON([{ appid: 1, name_en: 'Game' }])).toBe(true);
    expect(isStandardGameJSON([])).toBe(false);
  });
});

describe('CSV 检测辅助函数', () => {
  it('hasColumns', () => {
    expect(hasColumns(['a', 'b', 'c'], ['a', 'b'])).toBe(true);
    expect(hasColumns(['a', 'b'], ['c'])).toBe(false);
  });

  it('isSteamGameCSV', () => {
    expect(isSteamGameCSV(['appid', '名称', '好评率'])).toBe(true);
    expect(isSteamGameCSV(['appid'])).toBe(false);
  });

  it('isPlaytimeCSV', () => {
    expect(isPlaytimeCSV(['AppID', '名称', '总游玩时长(分钟)'])).toBe(true);
    expect(isPlaytimeCSV(['AppID'])).toBe(false);
  });

  it('isLicenseCSV', () => {
    expect(isLicenseCSV(['Date', 'Name', 'Category'])).toBe(true);
    expect(isLicenseCSV(['Date'])).toBe(false);
  });

  it('isHistoryCSV', () => {
    expect(isHistoryCSV(['日期', '物品', '操作类型'])).toBe(true);
    expect(isHistoryCSV(['日期'])).toBe(false);
  });

  it('isFamilyCSV', () => {
    expect(isFamilyCSV('# 家庭组: test\n# 成员数: 3')).toBe(true);
    expect(isFamilyCSV('普通CSV内容')).toBe(false);
  });
});
