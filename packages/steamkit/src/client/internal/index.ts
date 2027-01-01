/**
 * Internal Web API 客户端子模块
 *
 * 用于调用 store.steampowered.com / steamcommunity.com 的非官方公开端点。
 */

export {
  InternalWebAPIClient,
  createInternalWebAPIClient,
  DEFAULT_INTERNAL_STORE_BASE,
} from './InternalWebAPIClient.js';

export type {
  InternalWebAPIClientConfig,
  InternalFallbackFactory,
} from './InternalWebAPIClient.js';
