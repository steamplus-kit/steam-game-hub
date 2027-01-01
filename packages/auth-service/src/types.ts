/**
 * Steam 认证服务类型定义
 */

/** 认证状态 */
export interface AuthStatus {
  /** 是否已登录 */
  isLoggedIn: boolean;
  /** Steam64 ID */
  steamId?: string;
  /** 账户名 */
  accountName?: string;
  /** Access Token 是否有效 */
  isAccessTokenValid: boolean;
  /** Access Token 剩余有效期（秒） */
  accessTokenRemaining?: number;
  /** Refresh Token 剩余有效期（秒） */
  refreshTokenRemaining?: number;
  /** 最后更新时间 */
  lastUpdated?: number;
  /** 当前 Steam Guard 验证码 */
  guardCode?: string;
  /** 验证码剩余有效秒数 */
  guardCodeRemaining?: number;
}

/** Web Cookie */
export interface WebCookies {
  /** Steam 登录安全 Cookie */
  steamLoginSecure: string;
  /** 会话 ID */
  sessionid: string;
}

/** 登录请求 */
export interface LoginRequest {
  /** 用户名 */
  username: string;
  /** 密码 */
  password: string;
  /** Steam Guard 共享密钥 (可选) */
  sharedSecret?: string;
  /** 是否记住登录 */
  rememberLogin?: boolean;
}

/** 登录响应 */
export interface LoginResponse {
  /** 是否成功 */
  success: boolean;
  /** 错误信息 */
  error?: string;
  /** 是否需要 2FA */
  needTwoFactor?: boolean;
  /** 认证状态 */
  authStatus?: AuthStatus;
}

/** WebSocket 消息类型 */
export type WsMessageType =
  | 'auth_state_changed'
  | 'token_refreshed'
  | 'guard_code_updated'
  | 'error'
  | 'connected'
  | 'pong';

/** WebSocket 消息 */
export interface WsMessage {
  /** 消息类型 */
  type: WsMessageType;
  /** 消息数据 */
  data?: unknown;
  /** 时间戳 */
  timestamp: number;
}

/** 认证服务配置 */
export interface AuthServiceConfig {
  /** HTTP 服务端口 */
  port: number;
  /** WebSocket 服务端口 */
  wsPort: number;
  /** 绑定地址 */
  host: string;
  /** Token 存储目录 */
  storageDir: string;
  /** 是否启用 CORS */
  enableCors: boolean;
  /** 允许的 Origin 列表 */
  allowedOrigins: string[];
  /** 是否启用日志 */
  enableLogging: boolean;
  /**
   * 本机 API Token（可选）。
   * 未配置时会在启动时自动生成并写入 `{storageDir}/api-token`（权限 0600），
   * 客户端需通过 `X-Auth-Token` 请求头携带，或从允许的 Origin 发起来源请求。
   */
  apiToken?: string;
  /** 显式指定的加密密钥（可选，默认使用本机密钥文件） */
  encryptionKey?: string;
  /** 是否允许凭据明文落盘（默认 false，仅用于显式 opt-out） */
  allowPlaintext?: boolean;
}

/** 存储的认证数据 */
export interface StoredAuthData {
  /** 版本 */
  version: number;
  /** Steam64 ID */
  steamId: string;
  /** 账户名 */
  accountName: string;
  /** Access Token */
  accessToken: string;
  /** Refresh Token */
  refreshToken: string;
  /** 共享密钥 (可选) */
  sharedSecret?: string;
  /** 身份密钥 (可选) */
  identitySecret?: string;
  /** 设备 ID */
  deviceId?: string;
  /** 创建时间 */
  createdAt: number;
  /** 最后更新时间 */
  updatedAt: number;
}

/** API 响应包装 */
export interface ApiResponse<T = unknown> {
  /** 是否成功 */
  success: boolean;
  /** 数据 */
  data?: T;
  /** 错误信息 */
  error?: string;
  /** 时间戳 */
  timestamp: number;
}
