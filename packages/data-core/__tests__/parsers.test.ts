/**
 * 解析器测试
 */

import { describe, it, expect } from 'vitest';
import { parseCSV, removeBOM, parseCSVLine } from '../src/parsers/csv.js';
import { safeParseJSON, detectJSONType, extractAppIdFromGameId, parsePriceString } from '../src/parsers/json.js';
import { detectDataFormatAndType } from '../src/parsers/detector.js';

describe('CSV Parser', () => {
  describe('removeBOM', () => {
    it('should remove BOM character', () => {
      const withBOM = '\uFEFFappid,name\n1,Test';
      expect(removeBOM(withBOM)).toBe('appid,name\n1,Test');
    });

    it('should return original string if no BOM', () => {
      const withoutBOM = 'appid,name\n1,Test';
      expect(removeBOM(withoutBOM)).toBe(withoutBOM);
    });
  });

  describe('parseCSVLine', () => {
    it('should parse simple CSV line', () => {
      const line = 'a,b,c';
      expect(parseCSVLine(line)).toEqual(['a', 'b', 'c']);
    });

    it('should handle quoted fields', () => {
      const line = 'a,"b,c",d';
      expect(parseCSVLine(line)).toEqual(['a', 'b,c', 'd']);
    });

    it('should handle escaped quotes', () => {
      const line = 'a,"b""c",d';
      expect(parseCSVLine(line)).toEqual(['a', 'b"c', 'd']);
    });
  });

  describe('parseCSV', () => {
    it('should parse CSV content', () => {
      const content = 'appid,name,rating\n1,Game1,95\n2,Game2,80';
      const result = parseCSV(content);

      expect(result.headers).toEqual(['appid', 'name', 'rating']);
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0]).toEqual({ appid: '1', name: 'Game1', rating: '95' });
      expect(result.stats.parsedRows).toBe(2);
    });

    it('should skip empty lines', () => {
      // 'appid,name\n1,Game1\n\n2,Game2\n' 按 \r?\n 分割后产生 5 段：
      // ['appid,name', '1,Game1', '', '2,Game2', ''] — 2 个空行被跳过
      const content = 'appid,name\n1,Game1\n\n2,Game2\n';
      const result = parseCSV(content, { skipEmptyLines: true });

      expect(result.rows).toHaveLength(2);
      expect(result.stats.skippedLines).toBe(2);
    });

    it('should skip comment lines', () => {
      const content = '# Comment\nappid,name\n1,Game1\n# Another comment\n2,Game2';
      const result = parseCSV(content, { skipComments: true });

      expect(result.rows).toHaveLength(2);
      expect(result.stats.commentLines).toBe(2);
    });
  });
});

describe('JSON Parser', () => {
  describe('safeParseJSON', () => {
    it('should parse valid JSON', () => {
      const result = safeParseJSON('{"key": "value"}');
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ key: 'value' });
    });

    it('should handle invalid JSON', () => {
      const result = safeParseJSON('{invalid}');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should remove BOM', () => {
      const result = safeParseJSON('\uFEFF{"key": "value"}');
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ key: 'value' });
    });
  });

  describe('detectJSONType', () => {
    it('should detect steam-report format', () => {
      const data = { history: [], licenses: [] };
      expect(detectJSONType(data)).toBe('steam-report');
    });

    it('should detect wishlist format', () => {
      const data = { version: 1, data: [{ gameid: ['steam', 'app/123'] }] };
      expect(detectJSONType(data)).toBe('wishlist');
    });

    it('should detect game array format', () => {
      const data = [{ appid: 1, name_cn: 'Test', rating: 95 }];
      expect(detectJSONType(data)).toBe('game');
    });

    it('should detect playtime format', () => {
      const data = [{ appid: 1, playtime_forever_minutes: 100 }];
      expect(detectJSONType(data)).toBe('playtime');
    });
  });

  describe('extractAppIdFromGameId', () => {
    it('should extract AppID from gameid array', () => {
      const gameid = ['steam', 'app/6020'];
      expect(extractAppIdFromGameId(gameid)).toBe(6020);
    });

    it('should return null for invalid gameid', () => {
      expect(extractAppIdFromGameId([])).toBeNull();
      expect(extractAppIdFromGameId(['steam'])).toBeNull();
    });
  });

  describe('parsePriceString', () => {
    it('should parse CNY price', () => {
      expect(parsePriceString('¥ 42.00')).toBe(42);
    });

    it('should parse USD price', () => {
      expect(parsePriceString('$19.99')).toBe(19.99);
    });

    it('should handle price with comma', () => {
      expect(parsePriceString('¥1,234.56')).toBe(1234.56);
    });

    it('should return null for invalid price', () => {
      expect(parsePriceString('')).toBeNull();
      expect(parsePriceString('abc')).toBeNull();
    });
  });
});

describe('Format Detector', () => {
  describe('detectDataFormatAndType', () => {
    it('should detect CSV game format', () => {
      const content = 'appid,名称,好评率\n1,Test,95';
      const result = detectDataFormatAndType(content);

      expect(result.format).toBe('csv');
      expect(result.type).toBe('game');
    });

    it('should detect JSON game format', () => {
      const content = JSON.stringify([{ appid: 1, name_cn: 'Test' }]);
      const result = detectDataFormatAndType(content);

      expect(result.format).toBe('json');
      expect(result.type).toBe('game');
    });

    it('should detect Steam_Report format', () => {
      const content = JSON.stringify({
        history: [{ date: '2024-01-01', item: 'Test' }],
        licenses: [{ date: '2024-01-01', item: 'Test', method: 'store' }],
      });
      const result = detectDataFormatAndType(content);

      expect(result.format).toBe('json');
      expect(result.type).toBe('steam-report');
    });
  });
});
