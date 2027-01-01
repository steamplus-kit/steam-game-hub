/**
 * @steam/auth-service - Steam 认证服务
 *
 * 提供本地 HTTP + WebSocket 服务，实现 Steam 认证状态同步
 */

// 导出服务器
export { SteamAuthService, createAuthService } from './server/index.js';

// 导出存储
export { FileStorage, createFileStorage } from './storage/index.js';
export type { FileStorageConfig } from './storage/index.js';

// 导出类型
export type {
  AuthStatus,
  WebCookies,
  LoginRequest,
  LoginResponse,
  WsMessageType,
  WsMessage,
  AuthServiceConfig,
  StoredAuthData,
  ApiResponse,
} from './types.js';
