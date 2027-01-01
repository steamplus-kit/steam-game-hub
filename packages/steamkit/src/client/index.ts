/**
 * 客户端模块
 * 导出 Web API 客户端、Internal API 客户端、错误类、重试工具
 */

export { WebAPIClient, createWebAPIClient, DEFAULT_WEB_API_BASE } from './WebAPIClient.js';
export type { WebAPIClientConfig, WebAPIResponse, InterfaceInfo, MethodInfo, ParameterInfo } from './WebAPIClient.js';

export {
  InternalWebAPIClient,
  createInternalWebAPIClient,
  DEFAULT_INTERNAL_STORE_BASE,
} from './internal/index.js';
export type {
  InternalWebAPIClientConfig,
  InternalFallbackFactory,
} from './internal/index.js';

export { SteamWebAPIError, isRetryableNetworkError } from './errors.js';

export {
  fetchWithRetry,
  fetchWithTimeout,
  sleep,
  calculateRetryDelay,
  isRetryableStatus,
  DEFAULT_TIMEOUT,
  DEFAULT_MAX_RETRIES,
} from './retry.js';

