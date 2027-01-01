/**
 * @steam/steamkit · policy 模块
 *
 * Plugin Policy Engine 入口。
 * 详见 ADR-0002。
 *
 * 用法：
 *   import { evaluate, isDangerous, DANGEROUS_ACTIONS } from '@steam/steamkit/policy';
 *
 *   const decision = evaluate('collaborative', manifest, {
 *     kind: 'read',
 *     resource: 'games',
 *   });
 */

export {
  evaluate,
  isDangerous,
  DANGEROUS_ACTIONS,
} from './engine.js';

export type {
  Action,
  ActionResource,
  Decision,
  ManifestLike,
  PolicyErrorCode,
  PolicyMode,
  ReadResource,
  WriteResource,
} from './types.js';
