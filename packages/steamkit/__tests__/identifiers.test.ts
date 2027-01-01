/**
 * @steam/steamkit/identifiers 模块测试
 *
 * 测试 SteamID 和 GameID 的解析、转换、验证能力
 */
import { describe, it, expect } from 'vitest';
import {
  SteamID,
  EUniverse,
  EAccountType,
  INSTANCE_ALL,
  INSTANCE_DESKTOP,
  INSTANCE_CONSOLE,
  INSTANCE_WEB,
  GameID,
  EGameIDType,
} from '../src/identifiers/index.js';

// ============================================================
// SteamID 测试
// ============================================================
describe('SteamID', () => {
  // ---- 构造函数 ----
  describe('constructor', () => {
    it('无参数构造应创建无效 SteamID', () => {
      const sid = new SteamID();
      expect(sid.accountId).toBe(0);
      expect(sid.universe).toBe(EUniverse.Invalid);
      expect(sid.accountType).toBe(EAccountType.Invalid);
      expect(sid.isValid()).toBe(false);
    });

    it('从 Steam2 格式字符串构造', () => {
      // STEAM_1:1:12345678 → universe=1(Public), accountId = 1 + 12345678*2 = 24691357
      const sid = new SteamID('STEAM_1:1:12345678');
      expect(sid.universe).toBe(EUniverse.Public);
      expect(sid.accountType).toBe(EAccountType.Individual);
      expect(sid.accountId).toBe(24691357);
      expect(sid.isValid()).toBe(true);
    });

    it('从 Steam3 格式字符串构造 [U:1:24691357]', () => {
      const sid = new SteamID('[U:1:24691357]');
      expect(sid.universe).toBe(EUniverse.Public);
      expect(sid.accountType).toBe(EAccountType.Individual);
      expect(sid.accountId).toBe(24691357);
    });

    it('从 Steam3 格式字符串构造 [U:1:24691357:2]（带实例）', () => {
      const sid = new SteamID('[U:1:24691357:2]');
      expect(sid.instance).toBe(2);
      expect(sid.accountId).toBe(24691357);
    });

    it('从纯数字字符串（SteamID64）构造', () => {
      const sid = new SteamID('76561198000000000');
      expect(sid.convertToUInt64()).toBe(76561198000000000n);
    });

    it('从 bigint 构造', () => {
      const sid = new SteamID(76561198000000000n);
      expect(sid.convertToUInt64()).toBe(76561198000000000n);
    });

    it('3参数构造：accountId, universe, accountType', () => {
      const sid = new SteamID(12345, EUniverse.Public, EAccountType.Individual);
      expect(sid.accountId).toBe(12345);
      expect(sid.universe).toBe(EUniverse.Public);
      expect(sid.accountType).toBe(EAccountType.Individual);
      expect(sid.instance).toBe(INSTANCE_DESKTOP);
    });

    it('无效格式字符串应抛出错误', () => {
      expect(() => new SteamID('INVALID_STRING')).toThrow('Invalid SteamID format');
    });
  });

  // ---- 属性读写 ----
  describe('properties', () => {
    it('accountId 可读写', () => {
      const sid = new SteamID('STEAM_0:0:100');
      expect(sid.accountId).toBe(200);
      sid.accountId = 999;
      expect(sid.accountId).toBe(999);
    });

    it('universe 可读写', () => {
      const sid = new SteamID('[U:1:12345]');
      expect(sid.universe).toBe(EUniverse.Public);
      sid.universe = EUniverse.Beta;
      expect(sid.universe).toBe(EUniverse.Beta);
    });

    it('accountType 可读写', () => {
      const sid = new SteamID('[U:1:12345]');
      expect(sid.accountType).toBe(EAccountType.Individual);
      sid.accountType = EAccountType.Clan;
      expect(sid.accountType).toBe(EAccountType.Clan);
    });

    it('instance 可读写', () => {
      const sid = new SteamID('[U:1:12345]');
      expect(sid.instance).toBe(INSTANCE_DESKTOP);
      sid.instance = INSTANCE_CONSOLE;
      expect(sid.instance).toBe(INSTANCE_CONSOLE);
    });
  });

  // ---- 格式转换 ----
  describe('format conversion', () => {
    it('renderSteam2() 应生成 STEAM_X:Y:Z 格式', () => {
      const sid = new SteamID('[U:1:24691357]');
      const steam2 = sid.renderSteam2();
      expect(steam2).toMatch(/^STEAM_\d+:[01]:\d+$/);
      // 解析回来应等价
      const sid2 = new SteamID(steam2);
      expect(sid2.accountId).toBe(sid.accountId);
    });

    it('renderSteam3() 应生成 [U:1:accountId] 格式', () => {
      const sid = new SteamID('[U:1:24691357]');
      expect(sid.renderSteam3()).toBe('[U:1:24691357]');
    });

    it('renderSteam3() 对 Clan 类型使用 g 前缀', () => {
      const sid = new SteamID(12345, EUniverse.Public, EAccountType.Clan);
      expect(sid.renderSteam3()).toBe('[g:1:12345]');
    });

    it('renderSteam3() 对非 Individual/Clan 类型包含 instance', () => {
      const sid = new SteamID(100, INSTANCE_CONSOLE, EUniverse.Public, EAccountType.GameServer);
      expect(sid.renderSteam3()).toContain(':');
      expect(sid.renderSteam3()).toContain('100');
    });

    it('toString() 等价于 renderSteam3()', () => {
      const sid = new SteamID('[U:1:24691357]');
      expect(sid.toString()).toBe(sid.renderSteam3());
    });

    it('toJSON() 应返回 SteamID64 字符串', () => {
      const sid = new SteamID('76561198000000000');
      expect(sid.toJSON()).toBe('76561198000000000');
    });

    it('convertToUInt64() 应返回 bigint', () => {
      const sid = new SteamID('76561198000000000');
      const u64 = sid.convertToUInt64();
      expect(typeof u64).toBe('bigint');
      expect(u64).toBe(76561198000000000n);
    });

    it('getSteamIdURL() 应生成社区 URL', () => {
      const sid = new SteamID('76561198000000000');
      expect(sid.getSteamIdURL()).toBe('https://steamcommunity.com/profiles/76561198000000000');
    });
  });

  // ---- 验证方法 ----
  describe('validation', () => {
    it('isValid() 对有效 ID 返回 true', () => {
      const sid = new SteamID('[U:1:24691357]');
      expect(sid.isValid()).toBe(true);
    });

    it('isValid() 对零 accountId 返回 false', () => {
      const sid = new SteamID();
      expect(sid.isValid()).toBe(false);
    });

    it('isIndividual() 对个人用户返回 true', () => {
      const sid = new SteamID('[U:1:24691357]');
      expect(sid.isIndividual()).toBe(true);
    });

    it('isIndividual() 对 Clan 返回 false', () => {
      const sid = new SteamID(12345, EUniverse.Public, EAccountType.Clan);
      expect(sid.isIndividual()).toBe(false);
    });

    it('isClan() 对 Clan 返回 true', () => {
      const sid = new SteamID(12345, EUniverse.Public, EAccountType.Clan);
      expect(sid.isClan()).toBe(true);
    });

    it('isGameServer() 对 GameServer 返回 true', () => {
      const sid = new SteamID(100, INSTANCE_DESKTOP, EUniverse.Public, EAccountType.GameServer);
      expect(sid.isGameServer()).toBe(true);
    });
  });

  // ---- equals ----
  describe('equals', () => {
    it('相同值的两个 SteamID 应相等', () => {
      const a = new SteamID('[U:1:24691357]');
      const b = new SteamID('[U:1:24691357]');
      expect(a.equals(b)).toBe(true);
    });

    it('不同值的 SteamID 应不相等', () => {
      const a = new SteamID('[U:1:111]');
      const b = new SteamID('[U:1:222]');
      expect(a.equals(b)).toBe(false);
    });
  });

  // ---- 静态工厂方法 ----
  describe('static factories', () => {
    it('fromSteam2() 解析 Steam2 格式', () => {
      const sid = SteamID.fromSteam2('STEAM_1:0:12345');
      expect(sid.universe).toBe(EUniverse.Public);
      expect(sid.accountId).toBe(24690);
    });

    it('fromSteam3() 解析 Steam3 格式', () => {
      const sid = SteamID.fromSteam3('[U:1:24691357]');
      expect(sid.accountId).toBe(24691357);
    });

    it('fromUInt64() 从 bigint 创建', () => {
      const sid = SteamID.fromUInt64(76561198000000000n);
      expect(sid.convertToUInt64()).toBe(76561198000000000n);
    });

    it('fromUInt64() 从字符串创建', () => {
      const sid = SteamID.fromUInt64('76561198000000000');
      expect(sid.convertToUInt64()).toBe(76561198000000000n);
    });

    it('fromURL() 解析社区 URL', () => {
      const sid = SteamID.fromURL('https://steamcommunity.com/profiles/76561198000000000');
      expect(sid).not.toBeNull();
      expect(sid!.convertToUInt64()).toBe(76561198000000000n);
    });

    it('fromURL() 对无效 URL 返回 null', () => {
      expect(SteamID.fromURL('https://example.com')).toBeNull();
    });

    it('parse() 通用解析 - URL', () => {
      const sid = SteamID.parse('https://steamcommunity.com/profiles/76561198000000000');
      expect(sid.convertToUInt64()).toBe(76561198000000000n);
    });

    it('parse() 通用解析 - Steam3 格式', () => {
      const sid = SteamID.parse('[U:1:24691357]');
      expect(sid.accountId).toBe(24691357);
    });
  });

  // ---- Steam2/Steam3 往返转换 ----
  describe('roundtrip conversion', () => {
    it('Steam2 → Steam3 → Steam2 保持一致', () => {
      const original = 'STEAM_1:1:12345678';
      const sid = new SteamID(original);
      const steam3 = sid.renderSteam3();
      const sid2 = new SteamID(steam3);
      expect(sid2.renderSteam2()).toBe(original);
    });

    it('Steam3 → UInt64 → Steam3 保持一致', () => {
      const original = '[U:1:24691357]';
      const sid = new SteamID(original);
      const u64 = sid.convertToUInt64();
      const sid2 = SteamID.fromUInt64(u64);
      expect(sid2.renderSteam3()).toBe(original);
    });
  });
});

// ============================================================
// GameID 测试
// ============================================================
describe('GameID', () => {
  // ---- 构造函数 ----
  describe('constructor', () => {
    it('无参数构造应创建无效 GameID', () => {
      const gid = new GameID();
      expect(gid.appId).toBe(0);
      expect(gid.isValid()).toBe(false);
    });

    it('从 bigint 构造', () => {
      const gid = new GameID(730n);
      expect(gid.appId).toBe(730);
    });

    it('从纯 AppID 构造', () => {
      const gid = new GameID(730);
      expect(gid.appId).toBe(730);
      expect(gid.type).toBe(EGameIDType.App);
    });

    it('从 AppID + type 构造', () => {
      const gid = new GameID(730, EGameIDType.GameMod, 100);
      expect(gid.appId).toBe(730);
      expect(gid.type).toBe(EGameIDType.GameMod);
      expect(gid.modId).toBe(100);
    });
  });

  // ---- 属性 ----
  describe('properties', () => {
    it('appId 可读写', () => {
      const gid = new GameID(730);
      expect(gid.appId).toBe(730);
      gid.appId = 440;
      expect(gid.appId).toBe(440);
    });

    it('type 可读写', () => {
      const gid = new GameID(730);
      expect(gid.type).toBe(EGameIDType.App);
      gid.type = EGameIDType.Shortcut;
      expect(gid.type).toBe(EGameIDType.Shortcut);
    });

    it('modId 可读写', () => {
      const gid = new GameID(730, EGameIDType.GameMod, 100);
      expect(gid.modId).toBe(100);
      gid.modId = 200;
      expect(gid.modId).toBe(200);
    });
  });

  // ---- 类型检查 ----
  describe('type checks', () => {
    it('isApp() 对 App 类型返回 true', () => {
      const gid = new GameID(730);
      expect(gid.isApp()).toBe(true);
      expect(gid.isMod()).toBe(false);
      expect(gid.isShortcut()).toBe(false);
    });

    it('isMod() 对 GameMod 类型返回 true', () => {
      const gid = new GameID(730, EGameIDType.GameMod);
      expect(gid.isMod()).toBe(true);
      expect(gid.isApp()).toBe(false);
    });

    it('isShortcut() 对 Shortcut 类型返回 true', () => {
      const gid = new GameID(0, EGameIDType.Shortcut);
      expect(gid.isShortcut()).toBe(true);
    });

    it('getTypeName() 返回可读类型名', () => {
      expect(new GameID(730).getTypeName()).toBe('Game');
      expect(new GameID(730, EGameIDType.GameMod).getTypeName()).toBe('Game Mod');
      expect(new GameID(0, EGameIDType.Shortcut).getTypeName()).toBe('Shortcut');
    });
  });

  // ---- URL 生成 ----
  describe('URL generation', () => {
    it('getStoreURL() 生成商店链接', () => {
      const gid = new GameID(730);
      expect(gid.getStoreURL()).toBe('https://store.steampowered.com/app/730/');
    });

    it('getStoreURL() 对 Mod 类型使用 modId', () => {
      const gid = new GameID(730, EGameIDType.GameMod, 100);
      expect(gid.getStoreURL()).toBe('https://store.steampowered.com/app/100/');
    });

    it('getStoreURL() 对非 App/Mod 返回空', () => {
      const gid = new GameID(0, EGameIDType.Shortcut);
      expect(gid.getStoreURL()).toBe('');
    });

    it('getCommunityURL() 生成社区链接', () => {
      const gid = new GameID(730);
      expect(gid.getCommunityURL()).toBe('https://steamcommunity.com/app/730/');
    });

    it('getIconURL() 生成图标链接', () => {
      const gid = new GameID(730);
      const url = gid.getIconURL('abc123');
      expect(url).toContain('/730/abc123.jpg');
    });
  });

  // ---- 序列化 ----
  describe('serialization', () => {
    it('toString() 返回可读描述', () => {
      const gid = new GameID(730);
      expect(gid.toString()).toBe('GameID(730, Game)');
    });

    it('toJSON() 返回 UInt64 字符串', () => {
      const gid = new GameID(730);
      expect(gid.toJSON()).toBe(gid.convertToUInt64().toString());
    });

    it('convertToUInt64() 返回 bigint', () => {
      const gid = new GameID(730);
      expect(typeof gid.convertToUInt64()).toBe('bigint');
    });
  });

  // ---- equals ----
  describe('equals', () => {
    it('相同值相等', () => {
      const a = new GameID(730);
      const b = new GameID(730);
      expect(a.equals(b)).toBe(true);
    });

    it('不同值不相等', () => {
      const a = new GameID(730);
      const b = new GameID(440);
      expect(a.equals(b)).toBe(false);
    });
  });

  // ---- 静态工厂 ----
  describe('static factories', () => {
    it('fromUInt64() 从 bigint 创建', () => {
      const gid = GameID.fromUInt64(730n);
      expect(gid.appId).toBe(730);
    });

    it('fromAppId() 创建纯 App GameID', () => {
      const gid = GameID.fromAppId(440);
      expect(gid.appId).toBe(440);
      expect(gid.isApp()).toBe(true);
    });

    it('parseStoreURL() 解析商店 URL', () => {
      expect(GameID.parseStoreURL('https://store.steampowered.com/app/730/')).toBe(730);
      expect(GameID.parseStoreURL('https://store.steampowered.com/app/440/')).toBe(440);
      expect(GameID.parseStoreURL('https://example.com')).toBeNull();
    });

    it('parseCommunityURL() 解析社区 URL', () => {
      expect(GameID.parseCommunityURL('https://steamcommunity.com/app/730/')).toBe(730);
      expect(GameID.parseCommunityURL('https://example.com')).toBeNull();
    });
  });
});

// ============================================================
// 模块导出验证
// ============================================================
describe('identifiers module exports', () => {
  it('应导出所有预期符号', () => {
    expect(SteamID).toBeDefined();
    expect(GameID).toBeDefined();
    expect(EUniverse).toBeDefined();
    expect(EAccountType).toBeDefined();
    expect(EGameIDType).toBeDefined();
    expect(INSTANCE_ALL).toBe(0);
    expect(INSTANCE_DESKTOP).toBe(1);
    expect(INSTANCE_CONSOLE).toBe(2);
    expect(INSTANCE_WEB).toBe(4);
  });

  it('EUniverse 枚举值正确', () => {
    expect(EUniverse.Public).toBe(1);
    expect(EUniverse.Beta).toBe(2);
    expect(EUniverse.Internal).toBe(3);
  });

  it('EAccountType 枚举值正确', () => {
    expect(EAccountType.Individual).toBe(1);
    expect(EAccountType.Clan).toBe(7);
    expect(EAccountType.GameServer).toBe(3);
  });

  it('EGameIDType 枚举值正确', () => {
    expect(EGameIDType.App).toBe(0);
    expect(EGameIDType.GameMod).toBe(1);
    expect(EGameIDType.Shortcut).toBe(2);
    expect(EGameIDType.P2P).toBe(3);
  });
});
