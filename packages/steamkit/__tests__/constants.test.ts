/**
 * @steam/steamkit/constants 模块测试
 *
 * 测试 API 常量、枚举值、接口/方法列表
 */
import { describe, it, expect } from 'vitest';
import {
  STEAM_WEB_API_BASE,
  STEAM_STORE_API_BASE,
  STEAM_COMMUNITY_BASE,
  STEAM_CDN_BASE,
  STEAM_INTERFACES,
  STEAM_METHODS,
  EPersonaState,
  PERSONA_STATE_NAMES,
  EFriendRelationship,
  FRIEND_RELATIONSHIP_NAMES,
  GAME_LANGUAGES,
  getLanguageName,
} from '../src/constants/steam.js';

// ============================================================
// API 基础地址
// ============================================================
describe('API base URLs', () => {
  it('STEAM_WEB_API_BASE 指向 api.steampowered.com', () => {
    expect(STEAM_WEB_API_BASE).toBe('https://api.steampowered.com');
  });

  it('STEAM_STORE_API_BASE 指向 store.steampowered.com', () => {
    expect(STEAM_STORE_API_BASE).toBe('https://store.steampowered.com');
  });

  it('STEAM_COMMUNITY_BASE 指向 steamcommunity.com', () => {
    expect(STEAM_COMMUNITY_BASE).toBe('https://steamcommunity.com');
  });

  it('STEAM_CDN_BASE 指向 CDN 地址', () => {
    expect(STEAM_CDN_BASE).toContain('cdn');
    expect(STEAM_CDN_BASE).toContain('steamstatic.com');
  });
});

// ============================================================
// Steam 接口列表
// ============================================================
describe('STEAM_INTERFACES', () => {
  it('包含所有核心接口', () => {
    expect(STEAM_INTERFACES.STEAM_USER).toBe('ISteamUser');
    expect(STEAM_INTERFACES.PLAYER_SERVICE).toBe('IPlayerService');
    expect(STEAM_INTERFACES.USER_STATS).toBe('ISteamUserStats');
    expect(STEAM_INTERFACES.STEAM_APPS).toBe('ISteamApps');
    expect(STEAM_INTERFACES.STEAM_NEWS).toBe('ISteamNews');
    expect(STEAM_INTERFACES.STEAM_CHARTS).toBe('ISteamChartsService');
  });

  it('as const 确保类型安全', () => {
    expect(STEAM_INTERFACES.STEAM_USER).toBe('ISteamUser');
    expect(STEAM_INTERFACES.MATCHMAKING).toBe('ISteamMatchmaking');
    expect(STEAM_INTERFACES.ECONOMY).toBe('ISteamEconomy');
  });

  it('接口名不少于 20 个', () => {
    expect(Object.keys(STEAM_INTERFACES).length).toBeGreaterThanOrEqual(20);
  });
});

// ============================================================
// Steam 方法列表
// ============================================================
describe('STEAM_METHODS', () => {
  it('包含核心方法名', () => {
    expect(STEAM_METHODS.GET_PLAYER_SUMMARIES).toBe('GetPlayerSummaries');
    expect(STEAM_METHODS.GET_OWNED_GAMES).toBe('GetOwnedGames');
    expect(STEAM_METHODS.GET_FRIEND_LIST).toBe('GetFriendList');
    expect(STEAM_METHODS.GET_STEAM_LEVEL).toBe('GetSteamLevel');
    expect(STEAM_METHODS.GET_BADGES).toBe('GetBadges');
    expect(STEAM_METHODS.GET_PLAYER_ACHIEVEMENTS).toBe('GetPlayerAchievements');
  });

  it('方法名不少于 15 个', () => {
    expect(Object.keys(STEAM_METHODS).length).toBeGreaterThanOrEqual(15);
  });
});

// ============================================================
// EPersonaState 枚举
// ============================================================
describe('EPersonaState', () => {
  it('枚举值正确', () => {
    expect(EPersonaState.Offline).toBe(0);
    expect(EPersonaState.Online).toBe(1);
    expect(EPersonaState.Busy).toBe(2);
    expect(EPersonaState.Away).toBe(3);
    expect(EPersonaState.Snooze).toBe(4);
    expect(EPersonaState.LookingToTrade).toBe(5);
    expect(EPersonaState.LookingToPlay).toBe(6);
    expect(EPersonaState.Invisible).toBe(7);
  });

  it('PERSONA_STATE_NAMES 包含所有状态的中文名', () => {
    expect(PERSONA_STATE_NAMES[EPersonaState.Offline]).toBe('离线');
    expect(PERSONA_STATE_NAMES[EPersonaState.Online]).toBe('在线');
    expect(PERSONA_STATE_NAMES[EPersonaState.Busy]).toBe('忙碌');
    expect(PERSONA_STATE_NAMES[EPersonaState.Away]).toBe('离开');
    expect(PERSONA_STATE_NAMES[EPersonaState.Snooze]).toBe('打盹');
    expect(PERSONA_STATE_NAMES[EPersonaState.LookingToTrade]).toBe('想要交易');
    expect(PERSONA_STATE_NAMES[EPersonaState.LookingToPlay]).toBe('想要游戏');
    expect(PERSONA_STATE_NAMES[EPersonaState.Invisible]).toBe('隐身');
  });
});

// ============================================================
// EFriendRelationship 枚举
// ============================================================
describe('EFriendRelationship', () => {
  it('枚举值正确', () => {
    expect(EFriendRelationship.None).toBe(0);
    expect(EFriendRelationship.Friend).toBe(3);
    expect(EFriendRelationship.Blocked).toBe(1);
  });

  it('FRIEND_RELATIONSHIP_NAMES 包含所有关系的中文名', () => {
    expect(FRIEND_RELATIONSHIP_NAMES[EFriendRelationship.None]).toBe('无');
    expect(FRIEND_RELATIONSHIP_NAMES[EFriendRelationship.Friend]).toBe('好友');
    expect(FRIEND_RELATIONSHIP_NAMES[EFriendRelationship.Blocked]).toBe('已屏蔽');
    expect(FRIEND_RELATIONSHIP_NAMES[EFriendRelationship.RequestRecipient]).toBe('待接受');
    expect(Object.keys(FRIEND_RELATIONSHIP_NAMES).length).toBeGreaterThanOrEqual(7);
  });
});

// ============================================================
// GAME_LANGUAGES
// ============================================================
describe('GAME_LANGUAGES', () => {
  it('包含常用语言', () => {
    const codes = GAME_LANGUAGES.map(l => l.code);
    expect(codes).toContain('schinese');
    expect(codes).toContain('english');
    expect(codes).toContain('japanese');
    expect(codes).toContain('koreana');
    expect(codes).toContain('tchinese');
  });

  it('每种语言有 code 和 name', () => {
    GAME_LANGUAGES.forEach(lang => {
      expect(typeof lang.code).toBe('string');
      expect(typeof lang.name).toBe('string');
      expect(lang.code.length).toBeGreaterThan(0);
      expect(lang.name.length).toBeGreaterThan(0);
    });
  });

  it('语言数量不少于 20', () => {
    expect(GAME_LANGUAGES.length).toBeGreaterThanOrEqual(20);
  });
});

// ============================================================
// getLanguageName
// ============================================================
describe('getLanguageName', () => {
  it('已知 code 返回名称', () => {
    expect(getLanguageName('schinese')).toBe('简体中文');
    expect(getLanguageName('english')).toBe('English');
    expect(getLanguageName('japanese')).toBe('日本語');
  });

  it('未知 code 返回 code 本身', () => {
    expect(getLanguageName('unknown_lang')).toBe('unknown_lang');
  });
});

// ============================================================
// 常量模块统一导出验证
// ============================================================
describe('constants module exports', () => {
  it('应从 constants/index.ts 导入所有符号', async () => {
    const mod = await import('../src/constants/index.js');
    expect(mod.STEAM_WEB_API_BASE).toBeDefined();
    expect(mod.STEAM_STORE_API_BASE).toBeDefined();
    expect(mod.STEAM_COMMUNITY_BASE).toBeDefined();
    expect(mod.STEAM_CDN_BASE).toBeDefined();
    expect(mod.STEAM_INTERFACES).toBeDefined();
    expect(mod.STEAM_METHODS).toBeDefined();
    expect(mod.EPersonaState).toBeDefined();
    expect(mod.PERSONA_STATE_NAMES).toBeDefined();
    expect(mod.EFriendRelationship).toBeDefined();
    expect(mod.FRIEND_RELATIONSHIP_NAMES).toBeDefined();
    expect(mod.GAME_LANGUAGES).toBeDefined();
    expect(mod.getLanguageName).toBeDefined();
  });
});
