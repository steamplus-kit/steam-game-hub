/**
 * API 传输层抽象
 *
 * 提供统一的 API 调用接口，支持 Web 形态（fetch + Vite proxy）和
 * Tauri 形态（Rust HTTP 请求）双形态运行。
 *
 * 架构：
 * - ApiTransport 接口：定义统一调用契约
 * - WebApiTransport：浏览器环境下通过 fetch + Vite proxy 调用
 * - TauriApiTransport：桌面环境下通过 invoke 调用 Rust 后端
 * - createApiTransport()：工厂函数，根据环境自动选择实现
 */

import { isTauri, getTauriInvoke } from './tauri.js';

// ============================================================
// 错误类型定义
// ============================================================

/** API 传输层错误码 */
export type ApiTransportErrorCode =
  | 'NETWORK_ERROR'
  | 'API_KEY_MISSING'
  | 'INVOKE_FAILED'
  | 'HTTP_ERROR'
  | 'TIMEOUT'
  | 'UNKNOWN';

/** API 传输层统一错误 */
export class ApiTransportError extends Error {
  constructor(
    message: string,
    public readonly code: ApiTransportErrorCode,
    public readonly status?: number,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'ApiTransportError';
  }
}

// ============================================================
// 类型契约：Rust invoke 命令参数和响应
// ============================================================

/** Rust steam_api_request 命令参数 */
export interface SteamApiRequestParams {
  /** 接口名称，如 'IPlayerService' */
  interface: string;
  /** 方法名称，如 'GetOwnedGames' */
  method: string;
  /** 方法版本，如 1 */
  version: number;
  /** 请求参数 */
  params: Record<string, unknown>;
  /** Steam API Key */
  apiKey: string;
}

/** Rust steam_api_request 命令响应 */
export interface SteamApiResponse<T = Record<string, unknown>> {
  /** 响应数据 */
  response: T;
}

// ============================================================
// 传输层接口定义
// ============================================================

/**
 * API 传输层统一接口
 *
 * 所有 Steam Web API 调用都通过此接口进行，
 * 上层业务代码无需关心底层实现细节。
 */
export interface ApiTransport {
  /**
   * 发起 GET 请求
   *
   * @param endpoint API 端点路径，如 '/IPlayerService/GetOwnedGames/v0001/'
   * @param params 请求参数（不含 apiKey，由传输层自动注入）
   * @returns 解析后的响应数据
   */
  get<T>(endpoint: string, params: Record<string, unknown>): Promise<T>;

  /**
   * 发起 POST 请求
   *
   * @param endpoint API 端点路径
   * @param params 请求参数
   * @returns 解析后的响应数据
   */
  post<T>(endpoint: string, params: Record<string, unknown>): Promise<T>;

  /**
   * 发起 Internal Steam Store API GET 请求
   *
   * 用于 store.steampowered.com 的非官方公开端点（如 /api/appdetails、/appreviews/:appid）。
   * Web 形态走 Vite proxy /api/steamstore，Tauri 形态走 WebView 直接 fetch。
   *
   * @param endpointPath Internal 端点路径，如 '/api/appdetails'
   * @param searchParams URL 查询参数
   * @returns 解析后的响应数据
   */
  internalGet<T>(endpointPath: string, searchParams?: URLSearchParams): Promise<T>;
}

// ============================================================
// Web 形态实现
// ============================================================

/** Vite proxy 路径前缀（与 vite.config.ts 中 /api/steam 代理对应） */
const VITE_PROXY_PREFIX = '/api/steam';

/** Vite proxy 路径前缀（与 vite.config.ts 中 /api/steamstore 代理对应） */
const VITE_INTERNAL_PROXY_PREFIX = '/api/steamstore';

/** Internal API 直连基础 URL（Tauri 形态使用） */
const INTERNAL_STORE_BASE_URL = 'https://store.steampowered.com';

/**
 * Web 形态 API 传输层
 *
 * 通过 fetch + Vite proxy 调用 Steam Web API。
 * Vite dev server 将 /api/steam/* 代理到 https://api.steampowered.com/*
 */
class WebApiTransport implements ApiTransport {
  async get<T>(endpoint: string, params: Record<string, unknown>): Promise<T> {
    return this.request<T>('GET', endpoint, params);
  }

  async post<T>(endpoint: string, params: Record<string, unknown>): Promise<T> {
    return this.request<T>('POST', endpoint, params);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    endpoint: string,
    params: Record<string, unknown>,
  ): Promise<T> {
    const url = new URL(`${VITE_PROXY_PREFIX}${endpoint}`, window.location.origin);

    // 注入格式参数
    if (!params.format) {
      url.searchParams.append('format', 'json');
    }

    // 添加其他参数
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        if (Array.isArray(value)) {
          value.forEach((item, index) => {
            url.searchParams.append(`${key}[${index}]`, String(item));
          });
        } else {
          url.searchParams.append(key, String(value));
        }
      }
    }

    try {
      const res = await fetch(url.toString(), {
        method,
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new ApiTransportError(
          `HTTP ${res.status}: ${res.statusText}`,
          'HTTP_ERROR',
          res.status,
        );
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const text = await res.text().catch(() => '');
        throw new ApiTransportError(
          `非 JSON 响应 (Content-Type: ${contentType}): ${text.slice(0, 120)}`,
          'HTTP_ERROR',
          res.status,
        );
      }

      const data = (await res.json()) as { response?: T };
      return (data.response ?? data) as T;
    } catch (err) {
      if (err instanceof ApiTransportError) {
        throw err;
      }
      throw new ApiTransportError(
        `网络请求失败: ${err instanceof Error ? err.message : String(err)}`,
        'NETWORK_ERROR',
        undefined,
        err,
      );
    }
  }

  async internalGet<T>(endpointPath: string, searchParams?: URLSearchParams): Promise<T> {
    const url = new URL(`${VITE_INTERNAL_PROXY_PREFIX}${endpointPath}`, window.location.origin);
    if (searchParams) {
      searchParams.forEach((value, key) => {
        url.searchParams.set(key, value);
      });
    }

    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new ApiTransportError(
          `HTTP ${res.status}: ${res.statusText}`,
          'HTTP_ERROR',
          res.status,
        );
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const text = await res.text().catch(() => '');
        throw new ApiTransportError(
          `非 JSON 响应 (Content-Type: ${contentType}): ${text.slice(0, 120)}`,
          'HTTP_ERROR',
          res.status,
        );
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof ApiTransportError) {
        throw err;
      }
      throw new ApiTransportError(
        `Internal API 请求失败: ${err instanceof Error ? err.message : String(err)}`,
        'NETWORK_ERROR',
        undefined,
        err,
      );
    }
  }
}

// ============================================================
// Tauri 形态实现
// ============================================================

/**
 * Tauri 形态 API 传输层
 *
 * 通过 invoke 调用 Rust 后端的 steam_api_request 命令，
 * 由 Rust 端发起实际的 HTTP 请求。
 */
class TauriApiTransport implements ApiTransport {
  private invokeFn: ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null = null;

  private async ensureInvoke() {
    if (!this.invokeFn) {
      this.invokeFn = await getTauriInvoke();
      if (!this.invokeFn) {
        throw new ApiTransportError(
          '无法初始化 Tauri invoke 函数',
          'INVOKE_FAILED',
        );
      }
    }
    return this.invokeFn;
  }

  async get<T>(endpoint: string, params: Record<string, unknown>): Promise<T> {
    return this.request<T>(endpoint, params);
  }

  async post<T>(endpoint: string, params: Record<string, unknown>): Promise<T> {
    return this.request<T>(endpoint, params);
  }

  private async request<T>(endpoint: string, params: Record<string, unknown>): Promise<T> {
    const invoke = await this.ensureInvoke();

    // 从 endpoint 解析 interface/method/version
    // endpoint 格式: /IPlayerService/GetOwnedGames/v0001/
    const match = endpoint.match(/^\/(\w+)\/(\w+)\/v(\d+)\/?$/);
    if (!match) {
      throw new ApiTransportError(
        `无效的 API 端点格式: ${endpoint}`,
        'INVOKE_FAILED',
      );
    }

    const [, interfaceName, methodName, versionStr] = match;
    const version = parseInt(versionStr, 10);

    // 从 params 中提取 apiKey
    const { key: apiKey, ...restParams } = params as Record<string, unknown> & { key?: string };

    if (import.meta.env.DEV) {
      console.debug(
        `[api-transport] apiKey len=${typeof apiKey === 'string' ? apiKey.length : 'N/A'}`,
      );
    }

    if (!apiKey || typeof apiKey !== 'string') {
      throw new ApiTransportError(
        'API Key 缺失，请在设置中配置 Steam API Key',
        'API_KEY_MISSING',
      );
    }

    try {
      const invokeParams: SteamApiRequestParams = {
        interface: interfaceName,
        method: methodName,
        version,
        params: restParams,
        apiKey,
      };

      // Tauri 2 invoke: 第二个参数会作为命令参数对象展开，
      // Rust 端命令签名为 fn steam_api_request(params: SteamApiRequestParams)，
      // 因此需要将整个负载包裹在名为 `params` 的键下。
      const result = await invoke('steam_api_request', { params: invokeParams });
      // 返回原始响应数据，由调用方（callViaTransport）负责解包
      // 原因：Steam API 响应格式不统一：
      //   - GetOwnedGames 等返回 { response: {...} }
      //   - GetPlayerAchievements 等返回 { playerstats: {...} }（无 response 包装）
      // 如果在此处硬编码解包 data.response，会导致无 response 包装的 API 返回 undefined
      return result as T;
    } catch (err) {
      if (err instanceof ApiTransportError) {
        throw err;
      }
      throw new ApiTransportError(
        `Tauri invoke 调用失败: ${err instanceof Error ? err.message : String(err)}`,
        'INVOKE_FAILED',
        undefined,
        err,
      );
    }
  }

  async internalGet<T>(endpointPath: string, searchParams?: URLSearchParams): Promise<T> {
    const url = new URL(endpointPath, INTERNAL_STORE_BASE_URL);
    if (searchParams) {
      searchParams.forEach((value, key) => {
        url.searchParams.set(key, value);
      });
    }

    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new ApiTransportError(
          `HTTP ${res.status}: ${res.statusText}`,
          'HTTP_ERROR',
          res.status,
        );
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const text = await res.text().catch(() => '');
        throw new ApiTransportError(
          `非 JSON 响应 (Content-Type: ${contentType}): ${text.slice(0, 120)}`,
          'HTTP_ERROR',
          res.status,
        );
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof ApiTransportError) {
        throw err;
      }
      throw new ApiTransportError(
        `Internal API 请求失败: ${err instanceof Error ? err.message : String(err)}`,
        'NETWORK_ERROR',
        undefined,
        err,
      );
    }
  }
}

/** 传输层单例 */
let _transport: ApiTransport | null = null;

/**
 * 创建 API 传输层实例
 *
 * 根据运行环境自动选择实现：
 * - Tauri 环境：TauriApiTransport（通过 invoke 调用 Rust 后端）
 * - 浏览器环境：WebApiTransport（通过 fetch + Vite proxy）
 *
 * 结果会被缓存，应用生命周期内只创建一次。
 *
 * @returns ApiTransport 实例
 */
export function createApiTransport(): ApiTransport {
  if (_transport) {
    return _transport;
  }

  _transport = isTauri() ? new TauriApiTransport() : new WebApiTransport();
  return _transport;
}

/**
 * 重置传输层实例（用于测试）
 */
export function resetApiTransport(): void {
  _transport = null;
}
