/**
 * @steam/steamkit · policy/engine
 *
 * 纯函数式 Policy Engine。
 * 不接受外部 override；不读 manifest 之外的输入。
 *
 * 规则：
 * 1. scope 缺失 → deny
 * 2. dangerous action → 永远 confirm
 * 3. 否则按 mode 决定 read/write 的处理
 *
 * @see docs/adr/0002-policy-engine.md
 */

import type {
  Action,
  ActionResource,
  Decision,
  ManifestLike,
  PolicyMode,
} from './types.js';

// ============================================================
// 硬编码危险操作清单（只能改源码）
// ============================================================

/**
 * 任何模式下都需 confirm 的危险操作。
 * 涉及：退款 / 站内信 / 加群 / 挂单 / 评分（影响账号声誉）。
 */
export const DANGEROUS_ACTIONS: ReadonlySet<ActionResource> = new Set<ActionResource>([
  'requestRefund',
  'sendMessage',
  'joinGroup',
  'createListing',
  'rateGame',
]);

/** 判断 action 是否为危险操作 */
export function isDangerous(action: ActionResource): boolean {
  return DANGEROUS_ACTIONS.has(action);
}

// ============================================================
// 决策构造器
// ============================================================

const allow = (): Decision => ({ allow: true });

const deny = (reason: string): Decision => ({
  allow: false,
  reason,
  code: 'scope-missing',
});

const requireConfirm = (reason: string, prompt: string): Decision => ({
  allow: 'confirm',
  reason,
  prompt,
  code: 'confirm-required',
});

// ============================================================
// 范围检查
// ============================================================

const hasScope = (manifest: ManifestLike, kind: Action['kind'], resource: string): boolean => {
  switch (kind) {
    case 'read': return manifest.scope.read.includes(resource as ManifestLike['scope']['read'][number]);
    case 'write': return manifest.scope.write.includes(resource as ManifestLike['scope']['write'][number]);
    case 'action': return manifest.scope.action.includes(resource as ManifestLike['scope']['action'][number]);
  }
};

// ============================================================
// 入口
// ============================================================

/**
 * 评估一个 action 是否被允许。
 *
 * @param mode - 当前 Policy 模式
 * @param manifest - 插件 manifest（必须已通过 validateManifest）
 * @param action - 要执行的操作
 */
export function evaluate(
  mode: PolicyMode,
  manifest: ManifestLike,
  action: Action,
): Decision {
  // 0. manifest 形状检查（最简兜底，正常流程上游 validateManifest 已保证）
  if (!manifest || !manifest.scope || typeof manifest.id !== 'string') {
    return {
      allow: false,
      reason: 'manifest 形状不合法',
      code: 'invalid-manifest',
    };
  }

  // 1. scope 必须覆盖
  if (!hasScope(manifest, action.kind, action.resource)) {
    return deny(
      `插件 ${manifest.id} 的 scope.${action.kind} 未声明 ${action.resource}`,
    );
  }

  // 2. 危险 action：永远 confirm
  if (action.kind === 'action' && isDangerous(action.resource)) {
    return requireConfirm(
      'dangerous-action',
      `插件 ${manifest.id} 请求执行 ${action.resource}（${describeAction(action.resource)}），是否允许？`,
    );
  }

  // 3. 按 mode 决定
  switch (mode) {
    case 'strict':
      if (action.kind === 'read') return allow();
      return requireConfirm(
        'strict-mode',
        `严格模式下执行 ${action.kind}：${action.resource}，是否允许？`,
      );

    case 'collaborative':
      if (action.kind === 'read') return allow();
      return requireConfirm(
        'collaborative-mode',
        `${action.kind} 操作 ${action.resource} 需要确认`,
      );

    case 'autonomous':
      // autonomous: read 直接过；write 直接过（由 history 兜底）；action 已被上面 2 拦截
      return allow();

    default: {
      // 编译期 exhaustive check
      const _exhaustive: never = mode;
      return { allow: false, reason: `未知 mode: ${_exhaustive as string}`, code: 'unknown-mode' };
    }
  }
}

// ============================================================
// 提示文案
// ============================================================

const ACTION_LABELS: Record<string, string> = {
  requestRefund: '申请退款',
  sendMessage: '发送站内信',
  joinGroup: '加入群组',
  createListing: '上架市场物品',
  rateGame: '为游戏评分',
};

const describeAction = (resource: ActionResource): string =>
  ACTION_LABELS[resource] ?? resource;
