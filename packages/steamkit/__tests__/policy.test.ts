/**
 * @steam/steamkit/policy 测试
 *
 * 覆盖目标：100% 行覆盖 + 100% 分支覆盖
 * - 三档 mode × read/write/action 全组合
 * - 危险操作在任何模式下都 confirm
 * - scope 缺失的 deny 路径
 * - 边界：未知 mode、非法 manifest
 */

import { describe, it, expect } from 'vitest';
import {
  evaluate,
  isDangerous,
  DANGEROUS_ACTIONS,
} from '../src/policy/index.js';
import type { Action, ManifestLike, PolicyMode } from '../src/policy/types.js';

// ============================================================
// 公共 fixture
// ============================================================

const baseManifest: ManifestLike = {
  id: '@test/plugin',
  scope: {
    read: ['games', 'achievements', 'friends'],
    write: ['games.notes', 'wishlist'],
    action: ['sendMessage', 'rateGame', 'requestRefund', 'joinGroup', 'createListing'],
  },
};

const minimalManifest: ManifestLike = {
  id: '@test/min',
  scope: { read: [], write: [], action: [] },
};

const allModes: PolicyMode[] = ['strict', 'collaborative', 'autonomous'];

// ============================================================
// isDangerous / DANGEROUS_ACTIONS
// ============================================================

describe('isDangerous', () => {
  it('标记 5 个已知危险操作', () => {
    expect(isDangerous('requestRefund')).toBe(true);
    expect(isDangerous('sendMessage')).toBe(true);
    expect(isDangerous('joinGroup')).toBe(true);
    expect(isDangerous('createListing')).toBe(true);
    expect(isDangerous('rateGame')).toBe(true);
  });

  it('非危险操作返回 false', () => {
    expect(isDangerous('sendMessage'.replace('send', 'broadcast') as never)).toBe(false);
  });

  it('DANGEROUS_ACTIONS 是 ReadonlySet，size = 5', () => {
    expect(DANGEROUS_ACTIONS.size).toBe(5);
  });
});

// ============================================================
// read 操作
// ============================================================

describe('evaluate · read 操作', () => {
  const action: Action = { kind: 'read', resource: 'games' };

  it('strict 模式 → allow', () => {
    expect(evaluate('strict', baseManifest, action)).toEqual({ allow: true });
  });

  it('collaborative 模式 → allow', () => {
    expect(evaluate('collaborative', baseManifest, action)).toEqual({ allow: true });
  });

  it('autonomous 模式 → allow', () => {
    expect(evaluate('autonomous', baseManifest, action)).toEqual({ allow: true });
  });

  it('scope 缺失 → deny', () => {
    const action: Action = { kind: 'read', resource: 'inventory' };
    const d = evaluate('collaborative', baseManifest, action);
    expect(d.allow).toBe(false);
    if (d.allow === false) {
      expect(d.code).toBe('scope-missing');
      expect(d.reason).toContain('inventory');
    }
  });
});

// ============================================================
// write 操作
// ============================================================

describe('evaluate · write 操作', () => {
  const action: Action = { kind: 'write', resource: 'games.notes' };

  it('strict 模式 → confirm', () => {
    const d = evaluate('strict', baseManifest, action);
    expect(d.allow).toBe('confirm');
    if (d.allow === 'confirm') {
      expect(d.prompt).toContain('games.notes');
      expect(d.reason).toBe('strict-mode');
    }
  });

  it('collaborative 模式 → confirm', () => {
    const d = evaluate('collaborative', baseManifest, action);
    expect(d.allow).toBe('confirm');
    if (d.allow === 'confirm') {
      expect(d.reason).toBe('collaborative-mode');
    }
  });

  it('autonomous 模式 → allow（由 history 兜底）', () => {
    expect(evaluate('autonomous', baseManifest, action)).toEqual({ allow: true });
  });

  it('scope 缺失 → deny', () => {
    const action: Action = { kind: 'write', resource: 'collection' };
    const d = evaluate('collaborative', baseManifest, action);
    expect(d.allow).toBe(false);
  });
});

// ============================================================
// action 操作（非 dangerous）
// ============================================================

describe('evaluate · action 操作（非 dangerous）', () => {
  // 假设未来 'sendAchievement' 之类是非 dangerous 的（当前 manifest 里都是 dangerous）
  // 测一个不存在的 action 验证模式路径
  const customManifest: ManifestLike = {
    ...baseManifest,
    scope: { ...baseManifest.scope, action: ['customAction' as never] },
  };
  const action: Action = { kind: 'action', resource: 'customAction' as never };

  it('strict 模式 → confirm', () => {
    const d = evaluate('strict', customManifest, action);
    expect(d.allow).toBe('confirm');
  });

  it('collaborative 模式 → confirm', () => {
    const d = evaluate('collaborative', customManifest, action);
    expect(d.allow).toBe('confirm');
  });

  it('autonomous 模式 → allow', () => {
    expect(evaluate('autonomous', customManifest, action)).toEqual({ allow: true });
  });
});

// ============================================================
// dangerous action（任何 mode 都 confirm）
// ============================================================

describe('evaluate · dangerous action（任何 mode 都 confirm）', () => {
  const dangerous: ActionResource[] = ['requestRefund', 'sendMessage', 'joinGroup', 'createListing', 'rateGame'];

  it.each(dangerous)('%s 在 strict 模式 → confirm', (resource) => {
    const action: Action = { kind: 'action', resource };
    const d = evaluate('strict', baseManifest, action);
    expect(d.allow).toBe('confirm');
    if (d.allow === 'confirm') {
      expect(d.reason).toBe('dangerous-action');
      expect(d.prompt).toContain('@test/plugin');
    }
  });

  it.each(dangerous)('%s 在 collaborative 模式 → confirm', (resource) => {
    const action: Action = { kind: 'action', resource };
    expect(evaluate('collaborative', baseManifest, action).allow).toBe('confirm');
  });

  it.each(dangerous)('%s 在 autonomous 模式也 confirm（不可绕过）', (resource) => {
    const action: Action = { kind: 'action', resource };
    expect(evaluate('autonomous', baseManifest, action).allow).toBe('confirm');
  });

  it('危险 action scope 缺失优先 deny（短路）', () => {
    const m: ManifestLike = {
      ...baseManifest,
      scope: { ...baseManifest.scope, action: [] },
    };
    const d = evaluate('collaborative', m, { kind: 'action', resource: 'requestRefund' });
    expect(d.allow).toBe(false);
  });
});

// ============================================================
// 边界 / 异常
// ============================================================

describe('evaluate · 边界', () => {
  it('null manifest → invalid-manifest', () => {
    const d = evaluate('collaborative', null as never, { kind: 'read', resource: 'games' });
    expect(d.allow).toBe(false);
    if (d.allow === false) {
      expect(d.code).toBe('invalid-manifest');
    }
  });

  it('undefined manifest → invalid-manifest', () => {
    const d = evaluate('collaborative', undefined as never, { kind: 'read', resource: 'games' });
    expect(d.allow).toBe(false);
  });

  it('manifest 无 scope → invalid-manifest', () => {
    const d = evaluate('collaborative', { id: 'foo' } as never, { kind: 'read', resource: 'games' });
    expect(d.allow).toBe(false);
  });

  it('minimalManifest（空 scope）所有 action 都 deny', () => {
    expect(evaluate('collaborative', minimalManifest, { kind: 'read', resource: 'games' }).allow).toBe(false);
    expect(evaluate('collaborative', minimalManifest, { kind: 'write', resource: 'games.notes' }).allow).toBe(false);
    expect(evaluate('collaborative', minimalManifest, { kind: 'action', resource: 'rateGame' }).allow).toBe(false);
  });

  it('全 mode × 全 kind × 全 resource 不会抛异常', () => {
    const resources = {
      read: ['games', 'friends', 'achievements'] as const,
      write: ['games.notes', 'wishlist'] as const,
      action: ['rateGame', 'sendMessage'] as const,
    };
    for (const mode of allModes) {
      for (const r of resources.read) {
        expect(() => evaluate(mode, baseManifest, { kind: 'read', resource: r })).not.toThrow();
      }
      for (const w of resources.write) {
        expect(() => evaluate(mode, baseManifest, { kind: 'write', resource: w })).not.toThrow();
      }
      for (const a of resources.action) {
        expect(() => evaluate(mode, baseManifest, { kind: 'action', resource: a })).not.toThrow();
      }
    }
  });
});

// ============================================================
// Decision 不可变
// ============================================================

describe('Decision 结构', () => {
  it('allow=true 决策只有 allow 字段', () => {
    const d = evaluate('collaborative', baseManifest, { kind: 'read', resource: 'games' });
    expect(d).toEqual({ allow: true });
    expect(Object.keys(d)).toEqual(['allow']);
  });

  it('deny 决策包含 allow / reason / code', () => {
    const d = evaluate('collaborative', baseManifest, { kind: 'read', resource: 'inventory' });
    if (d.allow === false) {
      expect(d).toHaveProperty('allow', false);
      expect(d).toHaveProperty('reason');
      expect(d).toHaveProperty('code', 'scope-missing');
    } else {
      throw new Error('expected deny');
    }
  });

  it('confirm 决策包含 allow / reason / prompt / code', () => {
    const d = evaluate('collaborative', baseManifest, { kind: 'write', resource: 'games.notes' });
    if (d.allow === 'confirm') {
      expect(d).toHaveProperty('allow', 'confirm');
      expect(d).toHaveProperty('reason');
      expect(d).toHaveProperty('prompt');
      expect(d).toHaveProperty('code', 'confirm-required');
    } else {
      throw new Error('expected confirm');
    }
  });
});
