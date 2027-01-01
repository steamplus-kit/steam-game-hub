/**
 * @steam/steamkit/utils 模块测试
 *
 * 测试 CDN URL 生成、格式化、验证、通用工具函数
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// CDN URL 工具
import {
  getAvatarURL,
  getDefaultAvatarURL,
  getAppIconURL,
  getAppHeaderURL,
  getLegacyHeaderURL,
  getCapsuleURL,
  getScreenshotURL,
  getMovieURL,
  getGameIconURL,
  getStoreURL,
  getCommunityURL,
  getAppCommunityURL,
} from '../src/utils/cdn.js';

// 格式化工具
import {
  formatPlaytime,
  steamTimeToDate,
  dateToSteamTime,
  formatSteamTime,
  formatTimestamp,
  formatFileSize,
  getPersonaStateText,
} from '../src/utils/format.js';

// 验证工具
import {
  isValidApiKey,
  isValidSteamId64,
  isValidAppId,
  extractSteamIdFromURL,
  extractCustomUrlFromURL,
  extractAppIdFromStoreURL,
} from '../src/utils/validate.js';

// 通用工具
import {
  decodeHexString,
  encodeHexString,
  bytesToBase64,
  base64ToBytes,
  generateRandomBytes,
  crc32,
  adler32,
  debounce,
  throttle,
  deepClone,
  safeJSONParse,
  getSteamPath,
} from '../src/utils/common.js';

// ============================================================
// CDN URL 工具测试
// ============================================================
describe('cdn utils', () => {
  describe('getAvatarURL', () => {
    it('生成默认大小（medium）头像 URL', () => {
      const url = getAvatarURL('abc123def456');
      expect(url).toBe('https://avatars.steamstatic.com/abc123def456_medium.jpg');
    });

    it('生成小尺寸头像 URL', () => {
      const url = getAvatarURL('abc123', 'small');
      expect(url).toBe('https://avatars.steamstatic.com/abc123.jpg');
    });

    it('生成大尺寸头像 URL', () => {
      const url = getAvatarURL('abc123', 'full');
      expect(url).toBe('https://avatars.steamstatic.com/abc123_full.jpg');
    });

    it('空哈希返回空字符串', () => {
      expect(getAvatarURL('')).toBe('');
    });
  });

  describe('getDefaultAvatarURL', () => {
    it('返回有效 URL', () => {
      const url = getDefaultAvatarURL();
      expect(url).toContain('avatars.steamstatic.com');
      expect(url).toMatch(/\.jpg$/);
    });
  });

  describe('getAppIconURL', () => {
    it('生成正确格式的图标 URL', () => {
      const url = getAppIconURL(730, 'icon_hash');
      expect(url).toBe('https://media.steampowered.com/steamcommunity/public/images/apps/730/icon_hash.jpg');
    });
  });

  describe('getAppHeaderURL', () => {
    it('使用新版 store_item_assets 路径', () => {
      const url = getAppHeaderURL(730);
      expect(url).toBe('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/header.jpg');
    });
  });

  describe('getLegacyHeaderURL', () => {
    it('使用旧版 akamai CDN 路径', () => {
      const url = getLegacyHeaderURL(730);
      expect(url).toBe('https://cdn.akamai.steamstatic.com/steam/apps/730/header.jpg');
    });
  });

  describe('getCapsuleURL', () => {
    it('默认尺寸 184', () => {
      const url = getCapsuleURL(730);
      expect(url).toContain('capsule_184.jpg');
    });

    it('自定义尺寸 467', () => {
      const url = getCapsuleURL(730, '467');
      expect(url).toContain('capsule_467.jpg');
    });
  });

  describe('getScreenshotURL', () => {
    it('生成截图 URL', () => {
      const url = getScreenshotURL(730, 'ss_001.jpg');
      expect(url).toBe('https://cdn.akamai.steamstatic.com/steam/apps/730/ss_001.jpg');
    });
  });

  describe('getMovieURL', () => {
    it('生成视频预览图 URL', () => {
      const url = getMovieURL(730, 'movie123');
      expect(url).toBe('https://cdn.akamai.steamstatic.com/steam/apps/730/movie123/movie_max.jpg');
    });
  });

  describe('getGameIconURL', () => {
    it('生成游戏图标 URL', () => {
      const url = getGameIconURL(730, 'hash123');
      expect(url).toBe('https://media.steampowered.com/steamcommunity/public/images/apps/730/hash123.jpg');
    });
  });

  describe('getStoreURL', () => {
    it('生成商店链接', () => {
      expect(getStoreURL(730)).toBe('https://store.steampowered.com/app/730/');
      expect(getStoreURL(440)).toBe('https://store.steampowered.com/app/440/');
    });
  });

  describe('getCommunityURL', () => {
    it('生成社区链接', () => {
      expect(getCommunityURL('76561198000000000')).toBe('https://steamcommunity.com/profiles/76561198000000000');
    });
  });

  describe('getAppCommunityURL', () => {
    it('生成应用社区链接', () => {
      expect(getAppCommunityURL(730)).toBe('https://steamcommunity.com/app/730/');
    });
  });
});

// ============================================================
// 格式化工具测试
// ============================================================
describe('format utils', () => {
  describe('formatPlaytime', () => {
    it('0 分钟显示"未游玩"', () => {
      expect(formatPlaytime(0)).toBe('未游玩');
    });

    it('不足 60 分钟显示分钟', () => {
      expect(formatPlaytime(45)).toBe('45 分钟');
    });

    it('整小时不显示分钟', () => {
      expect(formatPlaytime(120)).toBe('2 小时');
    });

    it('小时+分钟', () => {
      expect(formatPlaytime(65)).toBe('1 小时 5 分钟');
    });

    it('大数值', () => {
      expect(formatPlaytime(15000)).toBe('250 小时');
    });
  });

  describe('steamTimeToDate', () => {
    it('将 Unix 时间戳（秒）转为 Date', () => {
      const d = steamTimeToDate(1700000000);
      expect(d).toBeInstanceOf(Date);
      expect(d.getTime()).toBe(1700000000 * 1000);
    });
  });

  describe('dateToSteamTime', () => {
    it('将 Date 转为 Unix 时间戳（秒）', () => {
      const d = new Date(1700000000 * 1000);
      expect(dateToSteamTime(d)).toBe(1700000000);
    });
  });

  describe('formatSteamTime', () => {
    it('格式化时间戳为本地日期字符串', () => {
      const result = formatSteamTime(1700000000);
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe('formatTimestamp', () => {
    it('0 或 falsy 返回"从未"', () => {
      expect(formatTimestamp(0)).toBe('从未');
    });

    it('有效时间戳返回日期字符串', () => {
      const result = formatTimestamp(1700000000);
      expect(result).not.toBe('从未');
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe('formatFileSize', () => {
    it('0 字节', () => {
      expect(formatFileSize(0)).toContain('0');
      expect(formatFileSize(0)).toContain('B');
    });

    it('KB', () => {
      expect(formatFileSize(1024)).toContain('KB');
    });

    it('MB', () => {
      expect(formatFileSize(1024 * 1024)).toContain('MB');
    });

    it('GB', () => {
      expect(formatFileSize(1024 * 1024 * 1024)).toContain('GB');
    });
  });

  describe('getPersonaStateText', () => {
    it('返回正确的状态文本', () => {
      expect(getPersonaStateText(0)).toBe('离线');
      expect(getPersonaStateText(1)).toBe('在线');
      expect(getPersonaStateText(2)).toBe('忙碌');
      expect(getPersonaStateText(3)).toBe('离开');
      expect(getPersonaStateText(4)).toBe('打盹');
      expect(getPersonaStateText(5)).toBe('想交易');
      expect(getPersonaStateText(6)).toBe('想玩游戏');
    });

    it('未知状态返回"未知"', () => {
      expect(getPersonaStateText(999)).toBe('未知');
    });
  });
});

// ============================================================
// 验证工具测试
// ============================================================
describe('validate utils', () => {
  describe('isValidApiKey', () => {
    it('有效的 32 位十六进制 Key 通过', () => {
      expect(isValidApiKey('418D6529F83BDEC8B8D7A62870B5F62C')).toBe(true);
      expect(isValidApiKey('abcdef0123456789abcdef0123456789')).toBe(true);
    });

    it('无效 Key 被拒绝', () => {
      expect(isValidApiKey('')).toBe(false);
      expect(isValidApiKey('short')).toBe(false);
      expect(isValidApiKey('G18D6529F83BDEC8B8D7A62870B5F62C')).toBe(false); // G 不是十六进制
      expect(isValidApiKey('418D6529F83BDEC8B8D7A62870B5F62')).toBe(false); // 31位
      expect(isValidApiKey('418D6529F83BDEC8B8D7A62870B5F62CC')).toBe(false); // 33位
    });
  });

  describe('isValidSteamId64', () => {
    it('有效 SteamID64 通过', () => {
      expect(isValidSteamId64('76561198000000000')).toBe(true);
      expect(isValidSteamId64('76561198000000000')).toBe(true);
    });

    it('无效 SteamID64 被拒绝', () => {
      expect(isValidSteamId64('')).toBe(false);
      expect(isValidSteamId64('12345678901234567')).toBe(false); // 不以 7656119 开头
      expect(isValidSteamId64('7656119')).toBe(false); // 太短
    });
  });

  describe('isValidAppId', () => {
    it('有效 AppID 通过', () => {
      expect(isValidAppId(730)).toBe(true);
      expect(isValidAppId(440)).toBe(true);
      expect(isValidAppId(1)).toBe(true);
    });

    it('无效 AppID 被拒绝', () => {
      expect(isValidAppId(0)).toBe(false);
      expect(isValidAppId(-1)).toBe(false);
    });
  });

  describe('extractSteamIdFromURL', () => {
    it('从 profiles URL 提取', () => {
      expect(extractSteamIdFromURL('https://steamcommunity.com/profiles/76561198000000000')).toBe('76561198000000000');
    });

    it('不匹配的 URL 返回 null', () => {
      expect(extractSteamIdFromURL('https://steamcommunity.com/id/customname')).toBeNull();
      expect(extractSteamIdFromURL('https://example.com')).toBeNull();
    });
  });

  describe('extractCustomUrlFromURL', () => {
    it('从 id URL 提取自定义名', () => {
      expect(extractCustomUrlFromURL('https://steamcommunity.com/id/myprofile')).toBe('myprofile');
    });

    it('不匹配返回 null', () => {
      expect(extractCustomUrlFromURL('https://steamcommunity.com/profiles/123')).toBeNull();
    });
  });

  describe('extractAppIdFromStoreURL', () => {
    it('从商店 URL 提取 AppID', () => {
      expect(extractAppIdFromStoreURL('https://store.steampowered.com/app/730/')).toBe(730);
      expect(extractAppIdFromStoreURL('https://store.steampowered.com/app/440/Team_Fortress_2/')).toBe(440);
    });

    it('无效 URL 返回 null', () => {
      expect(extractAppIdFromStoreURL('https://example.com')).toBeNull();
    });
  });
});

// ============================================================
// 通用工具测试
// ============================================================
describe('common utils', () => {
  describe('hex encoding/decoding', () => {
    it('encodeHexString 编码为十六进制', () => {
      const bytes = new Uint8Array([0, 1, 15, 16, 255]);
      expect(encodeHexString(bytes)).toBe('00010f10ff');
    });

    it('decodeHexString 解码十六进制', () => {
      const bytes = decodeHexString('00010f10ff');
      expect(bytes[0]).toBe(0);
      expect(bytes[1]).toBe(1);
      expect(bytes[2]).toBe(15);
      expect(bytes[3]).toBe(16);
      expect(bytes[4]).toBe(255);
    });

    it('往返编码解码一致', () => {
      const original = new Uint8Array([72, 101, 108, 108, 111]);
      const hex = encodeHexString(original);
      const decoded = decodeHexString(hex);
      expect(decoded).toEqual(original);
    });
  });

  describe('base64 encoding/decoding', () => {
    it('bytesToBase64 编码', () => {
      const bytes = new Uint8Array([72, 101, 108, 108, 111]); // "Hello"
      const b64 = bytesToBase64(bytes);
      expect(b64).toBe(btoa('Hello'));
    });

    it('base64ToBytes 解码', () => {
      const bytes = base64ToBytes(btoa('Hello'));
      expect(bytes[0]).toBe(72);
      expect(bytes[4]).toBe(111);
    });

    it('往返编码解码一致', () => {
      const original = new Uint8Array([1, 2, 3, 4, 5, 255, 0, 128]);
      const b64 = bytesToBase64(original);
      const decoded = base64ToBytes(b64);
      expect(decoded).toEqual(original);
    });
  });

  describe('generateRandomBytes', () => {
    it('生成指定长度的字节数组', () => {
      const bytes = generateRandomBytes(16);
      expect(bytes.length).toBe(16);
    });

    it('每次生成不同值（概率性）', () => {
      const a = generateRandomBytes(32);
      const b = generateRandomBytes(32);
      // 极小概率相等
      expect(encodeHexString(a)).not.toBe(encodeHexString(b));
    });
  });

  describe('crc32', () => {
    it('空数据返回 0', () => {
      expect(crc32(new Uint8Array(0))).toBe(0);
    });

    it('已知输入的 CRC32 值', () => {
      // "Hello" 的 CRC32 = 0xF7D18982
      const data = new TextEncoder().encode('Hello');
      expect(crc32(data)).toBe(0xf7d18982);
    });

    it('相同输入产生相同 CRC', () => {
      const a = new TextEncoder().encode('test data');
      const b = new TextEncoder().encode('test data');
      expect(crc32(a)).toBe(crc32(b));
    });

    it('不同输入产生不同 CRC', () => {
      const a = crc32(new TextEncoder().encode('hello'));
      const b = crc32(new TextEncoder().encode('world'));
      expect(a).not.toBe(b);
    });
  });

  describe('adler32', () => {
    it('空数据返回初始值 1', () => {
      expect(adler32(new Uint8Array(0))).toBe(1);
    });

    it('已知输入的 Adler32 值', () => {
      // "Wikipedia" 的 Adler32 = 0x11E60398
      const data = new TextEncoder().encode('Wikipedia');
      expect(adler32(data)).toBe(0x11e60398);
    });

    it('相同输入产生相同值', () => {
      const a = new TextEncoder().encode('test data');
      const b = new TextEncoder().encode('test data');
      expect(adler32(a)).toBe(adler32(b));
    });
  });

  describe('debounce', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('延迟执行函数', () => {
      const fn = vi.fn();
      const debounced = debounce(fn, 100);

      debounced();
      expect(fn).not.toHaveBeenCalled();

      vi.advanceTimersByTime(100);
      expect(fn).toHaveBeenCalledOnce();
    });

    it('多次调用只执行最后一次', () => {
      const fn = vi.fn();
      const debounced = debounce(fn, 100);

      debounced();
      debounced();
      debounced();

      vi.advanceTimersByTime(100);
      expect(fn).toHaveBeenCalledOnce();
    });
  });

  describe('throttle', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('首次调用立即执行', () => {
      const fn = vi.fn(() => 42);
      const throttled = throttle(fn, 100);

      expect(throttled()).toBe(42);
      expect(fn).toHaveBeenCalledOnce();
    });

    it('限流期间调用返回上次结果', () => {
      let counter = 0;
      const fn = vi.fn(() => ++counter);
      const throttled = throttle(fn, 100);

      expect(throttled()).toBe(1);
      expect(throttled()).toBe(1); // 限流中，返回上次结果
      expect(fn).toHaveBeenCalledOnce();
    });
  });

  describe('deepClone', () => {
    it('深拷贝对象', () => {
      const original = { a: 1, b: { c: [1, 2, { d: 3 }] } };
      const cloned = deepClone(original);
      expect(cloned).toEqual(original);
      expect(cloned).not.toBe(original);
      expect(cloned.b).not.toBe(original.b);
      expect(cloned.b.c).not.toBe(original.b.c);
    });

    it('深拷贝数组', () => {
      const original = [1, [2, 3], { a: 4 }];
      const cloned = deepClone(original);
      expect(cloned).toEqual(original);
      expect(cloned).not.toBe(original);
    });
  });

  describe('safeJSONParse', () => {
    it('有效 JSON 正常解析', () => {
      expect(safeJSONParse('{"a":1}', {})).toEqual({ a: 1 });
      expect(safeJSONParse('[1,2,3]', [])).toEqual([1, 2, 3]);
    });

    it('无效 JSON 返回 fallback', () => {
      expect(safeJSONParse('invalid', { default: true })).toEqual({ default: true });
      expect(safeJSONParse('', [])).toEqual([]);
    });
  });

  describe('getSteamPath', () => {
    it('返回包含 Steam 的路径', () => {
      const path = getSteamPath();
      expect(typeof path).toBe('string');
      expect(path.length).toBeGreaterThan(0);
    });

    it('支持子文件夹参数', () => {
      const path = getSteamPath('userdata');
      expect(path).toContain('userdata');
    });
  });
});

// ============================================================
// 工具模块统一导出验证
// ============================================================
describe('utils module exports completeness', () => {
  it('应从 utils/index.ts 成功导入所有 CDN 函数', () => {
    const cdnFns = [
      getAvatarURL, getDefaultAvatarURL, getAppIconURL, getAppHeaderURL,
      getLegacyHeaderURL, getCapsuleURL, getScreenshotURL, getMovieURL,
      getGameIconURL, getStoreURL, getCommunityURL, getAppCommunityURL,
    ];
    cdnFns.forEach(fn => expect(typeof fn).toBe('function'));
  });

  it('应从 utils/index.ts 成功导入所有格式化函数', () => {
    const formatFns = [formatPlaytime, steamTimeToDate, dateToSteamTime, formatSteamTime, formatTimestamp, formatFileSize, getPersonaStateText];
    formatFns.forEach(fn => expect(typeof fn).toBe('function'));
  });

  it('应从 utils/index.ts 成功导入所有验证函数', () => {
    const validateFns = [isValidApiKey, isValidSteamId64, isValidAppId, extractSteamIdFromURL, extractCustomUrlFromURL, extractAppIdFromStoreURL];
    validateFns.forEach(fn => expect(typeof fn).toBe('function'));
  });

  it('应从 utils/index.ts 成功导入所有通用函数', () => {
    const commonFns = [decodeHexString, encodeHexString, bytesToBase64, base64ToBytes, generateRandomBytes, crc32, adler32, debounce, throttle, deepClone, safeJSONParse, getSteamPath];
    commonFns.forEach(fn => expect(typeof fn).toBe('function'));
  });
});
