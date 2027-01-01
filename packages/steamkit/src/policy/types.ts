/**
 * @steam/steamkit · policy/types
 *
 * Policy Engine 的类型定义。
 * 故意不直接 import @steam/plugin-manifest，避免跨包循环依赖。
 * 任何具备相同 shape 的对象（duck typing）都可被 Policy Engine 评估。
 *
 * @see docs/adr/0002-policy-engine.md
 */

/**
 * Policy 模式。
 * - strict: 所有 write/action 都需 confirm（首次安装 / 高敏感数据）
 * - collaborative: write 需 confirm，dangerous action 需 confirm（日常默认）
 * - autonomous: write 直接过（走 history），dangerous action 仍 confirm（批处理）
 */
export type PolicyMode = 'strict' | 'collaborative' | 'autonomous';

/**
 * 读资源（与 plugin-manifest 同步；policy 不强约束 string 集合以便未来扩展）
 */
export type ReadResource =
  | 'games' | 'dlc' | 'achievements' | 'friends'
  | 'reviews' | 'wishlist' | 'inventory' | 'badges'
  | (string & {}); // 允许扩展（未来新增资源）

export type WriteResource =
  | 'games.notes' | 'wishlist' | 'collection'
  | 'achievements.private' | 'reviews.private'
  | (string & {});

export type ActionResource =
  | 'sendMessage' | 'rateGame' | 'requestRefund'
  | 'joinGroup' | 'createListing'
  | (string & {});

/**
 * Manifest 最小必要结构（duck typing 兼容 @steam/plugin-manifest）
 */
export interface ManifestLike {
  id: string;
  scope: {
    read: ReadResource[];
    write: WriteResource[];
    action: ActionResource[];
  };
}

/**
 * Action 三类：读 / 写 / 危险操作
 */
export type Action =
  | { kind: 'read'; resource: ReadResource; target?: string }
  | { kind: 'write'; resource: WriteResource; target?: string }
  | { kind: 'action'; resource: ActionResource; target?: string };

/**
 * Policy 决策结果
 */
export type Decision =
  | { allow: true }
  | { allow: false; reason: string; code: PolicyErrorCode }
  | { allow: 'confirm'; reason: string; prompt: string; code: 'confirm-required' };

export type PolicyErrorCode =
  | 'scope-missing' // scope 未覆盖
  | 'unknown-mode' // 未知模式（理论不应触发）
  | 'invalid-manifest'; // manifest 不合法
