/**
 * @steam/shared
 * Steam Game Hub 共享工具库
 *
 * 提供跨包共享的类型定义、常量、工具函数
 */

export * from './types.js';
export * from './constants.js';
export {
  cn,
  debounce,
  formatNumber,
  formatPlaytime,
  generateId,
  getPath,
} from './lib/utils.js';

export {
  concurrentPool,
  twoPhaseFetch,
  makeThrottledProgress,
  type ConcurrentPoolOptions,
  type TwoPhaseFetchOptions,
  type PoolResult,
} from './lib/concurrent-pool.js';
