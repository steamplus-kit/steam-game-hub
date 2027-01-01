/**
 * Steam 认证服务 - HTTP + WebSocket 服务器
 *
 * 提供本地认证 API 和实时状态推送
 */

import express, { Request, Response, NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import cors from 'cors';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import {
  createSteamAuthenticator,
  createSteamOAuthClient,
  SteamOAuthClient,
  SteamAuthenticator,
} from '@steam/steam-client/auth';
import { FileStorage, createFileStorage } from '../storage/index.js';
import {
  AuthServiceConfig,
  AuthStatus,
  WebCookies,
  LoginRequest,
  LoginResponse,
  WsMessage,
  ApiResponse,
  StoredAuthData,
} from '../types.js';

/** 默认配置 */
const DEFAULT_CONFIG: AuthServiceConfig = {
  port: 9876,
  wsPort: 9877,
  host: '127.0.0.1',
  storageDir: './steam-auth-data',
  enableCors: true,
  allowedOrigins: [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    // Tauri 2 生产环境 WebView 的 Origin
    'tauri://localhost',
    'http://tauri.localhost',
    'https://tauri.localhost',
  ],
  enableLogging: true,
};

/**
 * Steam 认证服务类
 */
export class SteamAuthService {
  private config: AuthServiceConfig;
  private app: express.Application;
  private httpServer: http.Server | null = null;
  private wsServer: WebSocketServer | null = null;
  private storage: FileStorage;
  private authenticator: SteamAuthenticator | null = null;
  private oauthClient: SteamOAuthClient | null = null;
  private wsClients: Set<WebSocket> = new Set();
  private guardCodeTimer: ReturnType<typeof setInterval> | null = null;
  private currentGuardCode: string | null = null;
  private guardCodeRemaining: number = 0;
  /** 本机 API Token（用于敏感接口鉴权） */
  private apiToken: string = '';
  /** refresh token 刷新互斥（Steam refresh token 一次性，并发刷新会互相作废） */
  private refreshInFlight: Promise<{ success: boolean; error?: string }> | null = null;

  constructor(config?: Partial<AuthServiceConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.app = express();
    this.storage = createFileStorage({
      storageDir: this.config.storageDir,
      encryptionKey: this.config.encryptionKey,
      allowPlaintext: this.config.allowPlaintext,
    });

    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * 启动服务
   */
  async start(): Promise<void> {
    // 初始化存储
    await this.storage.initialize();

    // 初始化本机 API Token
    await this.initializeApiToken();

    // 尝试加载已保存的认证数据
    await this.loadSavedAuth();

    // 启动 HTTP 服务器
    this.httpServer = http.createServer(this.app);
    this.httpServer.listen(this.config.port, this.config.host, () => {
      this.log(`HTTP 服务已启动: http://${this.config.host}:${this.config.port}`);
    });

    // 启动 WebSocket 服务器（握手阶段校验 Origin / Token）
    this.wsServer = new WebSocketServer({
      port: this.config.wsPort,
      host: this.config.host,
      verifyClient: (info, callback) => {
        const origin = info.origin;
        const token = this.extractTokenFromUrl(info.req.url);
        const originAllowed = !!origin && this.config.allowedOrigins.includes(origin);
        const tokenAllowed = !!token && this.safeEqual(token, this.apiToken);
        if (originAllowed || tokenAllowed) {
          callback(true);
        } else {
          this.log(`WebSocket 连接被拒绝 (origin=${origin ?? 'none'})`);
          callback(false, 403, 'Forbidden');
        }
      },
    });
    this.setupWebSocket();
    this.log(`WebSocket 服务已启动: ws://${this.config.host}:${this.config.wsPort}`);

    // 启动验证码刷新定时器
    this.startGuardCodeTimer();
  }

  /**
   * 停止服务
   */
  async stop(): Promise<void> {
    this.stopGuardCodeTimer();

    // 关闭 WebSocket 连接
    for (const client of this.wsClients) {
      client.close();
    }
    this.wsClients.clear();

    if (this.wsServer) {
      this.wsServer.close();
      this.wsServer = null;
    }

    if (this.httpServer) {
      this.httpServer.close();
      this.httpServer = null;
    }

    this.log('服务已停止');
  }

  // ==================== 中间件设置 ====================

  /** 初始化本机 API Token（显式配置优先，否则生成并写入 0600 文件） */
  private async initializeApiToken(): Promise<void> {
    if (this.config.apiToken) {
      this.apiToken = this.config.apiToken;
      return;
    }

    const tokenFile = path.join(this.config.storageDir, 'api-token');
    try {
      const existing = (await fs.readFile(tokenFile, 'utf-8')).trim();
      if (existing) {
        this.apiToken = existing;
        return;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    const generated = crypto.randomBytes(24).toString('hex');
    await fs.writeFile(tokenFile, generated, { encoding: 'utf-8', mode: 0o600 });
    try {
      await fs.chmod(tokenFile, 0o600);
    } catch {
      // 平台不支持时忽略
    }
    this.apiToken = generated;
  }

  /** 从 URL query 中提取 token（WebSocket 握手无法自定义请求头） */
  private extractTokenFromUrl(url: string | undefined): string | null {
    if (!url) return null;
    try {
      const parsed = new URL(url, 'http://127.0.0.1');
      return parsed.searchParams.get('token');
    } catch {
      return null;
    }
  }

  /** 恒定时间字符串比较，避免时序侧信道 */
  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  /**
   * 敏感接口的本机鉴权：
   * - 携带正确的 X-Auth-Token，或
   * - 来自允许列表中的 Origin（浏览器前端）
   * 本地脚本/恶意网页默认都会被拒绝。
   */
  private requireLocalAuth(req: Request, res: Response, next: NextFunction): void {
    const token = req.header('x-auth-token');
    if (token && this.apiToken && this.safeEqual(token, this.apiToken)) {
      next();
      return;
    }

    const origin = req.header('origin');
    if (origin && this.config.allowedOrigins.includes(origin)) {
      next();
      return;
    }

    res.status(401).json({ success: false, error: '未授权：缺少有效的本机 Token 或可信 Origin' });
  }

  private setupMiddleware(): void {
    // Host 头白名单：只接受本机回环地址（阻断 DNS rebinding）
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      const rawHost = req.headers.host || '';
      const host = rawHost.startsWith('[')
        ? rawHost.slice(0, rawHost.indexOf(']') + 1)
        : rawHost.split(':')[0];
      const allowedHosts = ['127.0.0.1', 'localhost', '[::1]', '::1'];
      if (!allowedHosts.includes(host)) {
        res.status(403).json({ success: false, error: '非法的 Host 头' });
        return;
      }
      next();
    });

    // CORS：拒绝无 Origin 的请求，只放行允许列表
    if (this.config.enableCors) {
      this.app.use(
        cors({
          origin: (origin, callback) => {
            if (origin && this.config.allowedOrigins.includes(origin)) {
              callback(null, true);
            } else {
              callback(new Error('CORS 不允许'));
            }
          },
          credentials: true,
        })
      );
    }

    // JSON 解析
    this.app.use(express.json());

    // 请求日志
    if (this.config.enableLogging) {
      this.app.use((req: Request, _res: Response, next: NextFunction) => {
        this.log(`${req.method} ${req.path}`);
        next();
      });
    }
  }

  // ==================== 路由设置 ====================

  private setupRoutes(): void {
    // 健康检查
    this.app.get('/api/health', (_req: Request, res: Response) => {
      this.sendResponse(res, { status: 'ok', version: '1.0.0' });
    });

    // 获取认证状态
    this.app.get('/api/auth/status', async (_req: Request, res: Response) => {
      try {
        const status = await this.getAuthStatus();
        this.sendResponse(res, status);
      } catch (error) {
        this.sendError(res, error);
      }
    });

    // 登录
    this.app.post('/api/auth/login', async (req: Request, res: Response) => {
      try {
        const result = await this.handleLogin(req.body as LoginRequest);
        res.json(result);
      } catch (error) {
        this.sendError(res, error);
      }
    });

    // 登出
    this.app.post('/api/auth/logout', this.requireLocalAuth.bind(this), async (_req: Request, res: Response) => {
      try {
        await this.handleLogout();
        this.sendResponse(res, { message: '已登出' });
      } catch (error) {
        this.sendError(res, error);
      }
    });

    // 获取 Web Cookie（敏感：需本机 Token 或可信 Origin）
    this.app.get('/api/auth/cookies', this.requireLocalAuth.bind(this), async (_req: Request, res: Response) => {
      try {
        const cookies = await this.getWebCookies();
        if (cookies) {
          this.sendResponse(res, cookies);
        } else {
          res.status(401).json({ success: false, error: '未登录' });
        }
      } catch (error) {
        this.sendError(res, error);
      }
    });

    // 获取当前验证码（敏感：需本机 Token 或可信 Origin）
    this.app.get('/api/auth/guard-code', this.requireLocalAuth.bind(this), async (_req: Request, res: Response) => {
      try {
        const code = await this.getCurrentGuardCode();
        if (code) {
          this.sendResponse(res, code);
        } else {
          res.status(400).json({ success: false, error: '未配置 SharedSecret' });
        }
      } catch (error) {
        this.sendError(res, error);
      }
    });

    // 刷新 Token
    this.app.post('/api/auth/refresh', this.requireLocalAuth.bind(this), async (_req: Request, res: Response) => {
      try {
        const result = await this.refreshTokens();
        this.sendResponse(res, result);
      } catch (error) {
        this.sendError(res, error);
      }
    });

    // Steam Web API 代理（自动注入 access_token）
    this.app.all('/api/proxy/steamweb/*', async (req: Request, res: Response) => {
      try {
        const cookies = await this.getWebCookies();
        if (!cookies) {
          return res.status(401).json({ success: false, error: '未登录，请先登录 Steam' });
        }

        // 构建目标 URL（去掉 /api/proxy/steamweb 前缀）
        const targetPath = req.originalUrl.replace('/api/proxy/steamweb', '');
        const targetUrl = `https://api.steampowered.com${targetPath}`;

        // 构建请求头
        const headers: Record<string, string> = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': '*/*',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        };

        // 处理请求体
        let body: string | undefined;
        if (req.method === 'POST') {
          // 获取 access_token 并替换 body 中的占位符
          const accessToken = await this.getAccessToken();
          if (!accessToken) {
            return res.status(401).json({ success: false, error: '无法获取 access_token' });
          }

          // 读取原始 body 并替换 access_token
          const rawBody = typeof req.body === 'object' ? new URLSearchParams(req.body).toString() : String(req.body || '');
          const params = new URLSearchParams(rawBody);
          params.set('access_token', accessToken);
          body = params.toString();
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }

        // 发起代理请求
        const fetchOptions: RequestInit = {
          method: req.method,
          headers,
        };
        if (body) {
          fetchOptions.body = body;
        }

        const response = await fetch(targetUrl, fetchOptions);

        // 透传响应
        const contentType = response.headers.get('content-type') || 'application/octet-stream';
        res.status(response.status).set('Content-Type', contentType);
        const responseBuffer = Buffer.from(await response.arrayBuffer());
        res.send(responseBuffer);
      } catch (error) {
        const message = error instanceof Error ? error.message : '代理请求失败';
        this.log(`Steam Web API 代理错误: ${message}`);
        res.status(502).json({ success: false, error: `代理错误: ${message}` });
      }
    });

    // Steam Store 代理（自动注入 Cookie）
    this.app.all('/api/proxy/store/*', async (req: Request, res: Response) => {
      try {
        const cookies = await this.getWebCookies();
        if (!cookies) {
          return res.status(401).json({ success: false, error: '未登录，请先登录 Steam' });
        }

        // 构建目标 URL（去掉 /api/proxy/store 前缀）
        const targetPath = req.originalUrl.replace('/api/proxy/store', '');
        const targetUrl = `https://store.steampowered.com${targetPath}`;

        // 获取 steamCountry
        const steamCountry = await this.getSteamCountry();

        // 构建请求头（注入 Cookie）
        const headers: Record<string, string> = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': '*/*',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          'Cookie': `steamLoginSecure=${cookies.steamLoginSecure}; sessionid=${cookies.sessionid}; steamCountry=${steamCountry}`,
        };

        // 处理请求体
        let body: string | undefined;
        if (req.method === 'POST') {
          const rawBody = typeof req.body === 'object' ? new URLSearchParams(req.body).toString() : String(req.body || '');
          const params = new URLSearchParams(rawBody);
          // 自动添加 sessionid 到 body（如果不存在）
          if (!params.has('sessionid')) {
            params.set('sessionid', cookies.sessionid);
          }
          body = params.toString();
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }

        // 发起代理请求
        const fetchOptions: RequestInit = {
          method: req.method,
          headers,
        };
        if (body) {
          fetchOptions.body = body;
        }

        const response = await fetch(targetUrl, fetchOptions);

        // 透传响应
        const contentType = response.headers.get('content-type') || 'application/octet-stream';
        res.status(response.status).set('Content-Type', contentType);
        const responseBuffer = Buffer.from(await response.arrayBuffer());
        res.send(responseBuffer);
      } catch (error) {
        const message = error instanceof Error ? error.message : '代理请求失败';
        this.log(`Steam Store 代理错误: ${message}`);
        res.status(502).json({ success: false, error: `代理错误: ${message}` });
      }
    });

    // Steam Community 代理（自动注入 Cookie）
    this.app.all('/api/proxy/community/*', async (req: Request, res: Response) => {
      try {
        const cookies = await this.getWebCookies();
        if (!cookies) {
          return res.status(401).json({ success: false, error: '未登录，请先登录 Steam' });
        }

        // 构建目标 URL（去掉 /api/proxy/community 前缀）
        const targetPath = req.originalUrl.replace('/api/proxy/community', '');
        const targetUrl = `https://steamcommunity.com${targetPath}`;

        // 构建请求头（注入 Cookie）
        const headers: Record<string, string> = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': '*/*',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          'Cookie': `steamLoginSecure=${cookies.steamLoginSecure}; sessionid=${cookies.sessionid}`,
        };

        // 处理请求体
        let body: string | undefined;
        if (req.method === 'POST') {
          const rawBody = typeof req.body === 'object' ? new URLSearchParams(req.body).toString() : String(req.body || '');
          const params = new URLSearchParams(rawBody);
          // 自动添加 sessionid 到 body（如果不存在）
          if (!params.has('sessionid')) {
            params.set('sessionid', cookies.sessionid);
          }
          body = params.toString();
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }

        // 发起代理请求
        const fetchOptions: RequestInit = {
          method: req.method,
          headers,
        };
        if (body) {
          fetchOptions.body = body;
        }

        const response = await fetch(targetUrl, fetchOptions);

        // 透传响应
        const contentType = response.headers.get('content-type') || 'application/octet-stream';
        res.status(response.status).set('Content-Type', contentType);
        const responseBuffer = Buffer.from(await response.arrayBuffer());
        res.send(responseBuffer);
      } catch (error) {
        const message = error instanceof Error ? error.message : '代理请求失败';
        this.log(`Steam Community 代理错误: ${message}`);
        res.status(502).json({ success: false, error: `代理错误: ${message}` });
      }
    });

    // 错误处理
    this.app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
      this.log(`错误: ${err.message}`);
      res.status(500).json({ success: false, error: err.message });
    });
  }

  // ==================== WebSocket 设置 ====================

  private setupWebSocket(): void {
    if (!this.wsServer) return;

    this.wsServer.on('connection', (ws: WebSocket) => {
      this.wsClients.add(ws);
      this.log(`WebSocket 客户端连接 (总数: ${this.wsClients.size})`);

      // 发送连接确认
      this.sendWsMessage(ws, {
        type: 'connected',
        data: { message: '已连接到 Steam 认证服务' },
        timestamp: Date.now(),
      });

      // 处理消息
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString()) as { type: string };
          if (message.type === 'ping') {
            this.sendWsMessage(ws, { type: 'pong', timestamp: Date.now() });
          }
        } catch {
          // 忽略无效消息
        }
      });

      // 断开连接
      ws.on('close', () => {
        this.wsClients.delete(ws);
        this.log(`WebSocket 客户端断开 (剩余: ${this.wsClients.size})`);
      });

      ws.on('error', (error: Error) => {
        this.log(`WebSocket 错误: ${error.message}`);
        this.wsClients.delete(ws);
      });
    });
  }

  // ==================== 认证逻辑 ====================

  /**
   * 加载已保存的认证数据
   */
  private async loadSavedAuth(): Promise<void> {
    const data = await this.storage.load();
    if (data && data.sharedSecret) {
      this.authenticator = createSteamAuthenticator({
        sharedSecret: data.sharedSecret,
        identitySecret: data.identitySecret,
        steamId: data.steamId,
        deviceId: data.deviceId,
      });
      this.oauthClient = createSteamOAuthClient(this.authenticator);
      this.log(`已加载认证数据: ${data.accountName}`);
    }
  }

  /**
   * 获取认证状态
   */
  private async getAuthStatus(): Promise<AuthStatus> {
    const data = await this.storage.load();

    if (!data) {
      return {
        isLoggedIn: false,
        isAccessTokenValid: false,
      };
    }

    const isAccessTokenValid = !SteamOAuthClient.isTokenExpired(data.accessToken);
    const isRefreshTokenValid = !SteamOAuthClient.isTokenExpired(data.refreshToken);

    let accessTokenRemaining: number | undefined;
    let refreshTokenRemaining: number | undefined;

    try {
      const accessParts = data.accessToken.split('.');
      if (accessParts.length >= 2) {
        let payload = accessParts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padding = 4 - (payload.length % 4);
        if (padding !== 4) payload += '='.repeat(padding);
        const payloadData = JSON.parse(Buffer.from(payload, 'base64').toString('utf-8'));
        accessTokenRemaining = Math.max(0, (payloadData.exp ?? 0) - Math.floor(Date.now() / 1000));
      }

      const refreshParts = data.refreshToken.split('.');
      if (refreshParts.length >= 2) {
        let payload = refreshParts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padding = 4 - (payload.length % 4);
        if (padding !== 4) payload += '='.repeat(padding);
        const payloadData = JSON.parse(Buffer.from(payload, 'base64').toString('utf-8'));
        refreshTokenRemaining = Math.max(0, (payloadData.exp ?? 0) - Math.floor(Date.now() / 1000));
      }
    } catch {
      // 忽略解析错误
    }

    return {
      isLoggedIn: isRefreshTokenValid,
      steamId: data.steamId,
      accountName: data.accountName,
      isAccessTokenValid,
      accessTokenRemaining,
      refreshTokenRemaining,
      lastUpdated: data.updatedAt,
      guardCode: this.currentGuardCode ?? undefined,
      guardCodeRemaining: this.guardCodeRemaining,
    };
  }

  /**
   * 处理登录
   */
  private async handleLogin(request: LoginRequest): Promise<LoginResponse> {
    const { username, password, sharedSecret, rememberLogin } = request;

    // 创建认证器
    if (sharedSecret) {
      this.authenticator = createSteamAuthenticator({ sharedSecret });
    }
    this.oauthClient = createSteamOAuthClient(this.authenticator ?? undefined);

    // 执行登录
    const result = await this.oauthClient.login({
      username,
      password,
      sharedSecret,
      rememberLogin,
    });

    if (!result.success) {
      return {
        success: false,
        error: result.error,
        needTwoFactor: result.needTwoFactor,
      };
    }

    if (!result.accessToken || !result.refreshToken || !result.steamId) {
      return { success: false, error: '登录响应数据不完整' };
    }

    // 保存认证数据
    const authData: StoredAuthData = {
      version: 1,
      steamId: result.steamId,
      accountName: username,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      sharedSecret,
      deviceId: result.steamId
        ? SteamAuthenticator.generateDeviceId(result.steamId)
        : undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await this.storage.save(authData);

    // 更新认证器配置
    if (sharedSecret && this.authenticator) {
      this.authenticator.updateConfig({
        sharedSecret,
        steamId: result.steamId,
        deviceId: authData.deviceId,
      });
    }

    // 通知 WebSocket 客户端
    this.broadcastAuthStateChanged();

    const status = await this.getAuthStatus();
    return { success: true, authStatus: status };
  }

  /**
   * 处理登出
   */
  private async handleLogout(): Promise<void> {
    await this.storage.clear();
    this.authenticator = null;
    this.oauthClient = null;
    this.currentGuardCode = null;
    this.guardCodeRemaining = 0;

    this.broadcastAuthStateChanged();
  }

  /**
   * 获取 Web Cookie
   */
  private async getWebCookies(): Promise<WebCookies | null> {
    const data = await this.storage.load();
    if (!data) return null;

    const isRefreshTokenValid = !SteamOAuthClient.isTokenExpired(data.refreshToken);
    if (!isRefreshTokenValid) return null;

    let accessToken = data.accessToken;

    // 如果 AccessToken 过期，尝试刷新
    if (SteamOAuthClient.isTokenExpired(accessToken)) {
      const refreshed = await this.refreshTokens();
      if (!refreshed.success) return null;
      const updatedData = await this.storage.load();
      if (!updatedData) return null;
      accessToken = updatedData.accessToken;
    }

    return SteamOAuthClient.generateWebCookies(data.steamId, accessToken);
  }

  /**
   * 获取当前验证码
   */
  private async getCurrentGuardCode(): Promise<{
    code: string;
    remaining: number;
  } | null> {
    if (!this.authenticator) return null;

    try {
      const code = await this.authenticator.generateSteamGuardCode();
      const remaining = await this.authenticator.getCodeTimeRemaining();

      this.currentGuardCode = code;
      this.guardCodeRemaining = remaining;

      return { code, remaining };
    } catch {
      return null;
    }
  }

  /**
   * 刷新 Token
   *
   * Steam refresh token 是一次性的：并发刷新会让后一个请求作废前一个的结果，
   * 这里用 in-flight Promise 去重，保证同一时刻只有一个刷新请求。
   */
  private refreshTokens(): Promise<{ success: boolean; error?: string }> {
    if (this.refreshInFlight) return this.refreshInFlight;

    this.refreshInFlight = this.doRefreshTokens().finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private async doRefreshTokens(): Promise<{ success: boolean; error?: string }> {
    const data = await this.storage.load();
    if (!data) {
      return { success: false, error: '未登录' };
    }

    if (!this.oauthClient) {
      this.authenticator = data.sharedSecret
        ? createSteamAuthenticator({ sharedSecret: data.sharedSecret })
        : null;
      this.oauthClient = createSteamOAuthClient(this.authenticator ?? undefined);
    }

    const newAccessToken = await this.oauthClient.refreshAccessToken(
      data.refreshToken,
      data.steamId
    );

    if (!newAccessToken) {
      return { success: false, error: 'Token 刷新失败' };
    }

    data.accessToken = newAccessToken;
    data.updatedAt = Date.now();
    await this.storage.save(data);

    // 通知 WebSocket 客户端
    this.broadcastTokenRefreshed();

    return { success: true };
  }

  // ==================== 验证码定时器 ====================

  private startGuardCodeTimer(): void {
    this.guardCodeTimer = setInterval(async () => {
      if (!this.authenticator) return;

      try {
        const code = await this.authenticator.generateSteamGuardCode();
        const remaining = await this.authenticator.getCodeTimeRemaining();

        this.currentGuardCode = code;
        this.guardCodeRemaining = remaining;

        // 广播验证码更新
        this.broadcastGuardCodeUpdated(code, remaining);
      } catch {
        // 忽略错误
      }
    }, 5000); // 每 5 秒更新
  }

  private stopGuardCodeTimer(): void {
    if (this.guardCodeTimer) {
      clearInterval(this.guardCodeTimer);
      this.guardCodeTimer = null;
    }
  }

  // ==================== WebSocket 广播 ====================

  private broadcastAuthStateChanged(): void {
    this.getAuthStatus()
      .then((status) => {
        this.broadcastWsMessage({
          type: 'auth_state_changed',
          data: status,
          timestamp: Date.now(),
        });
      })
      .catch(() => {
        // 忽略错误
      });
  }

  private broadcastTokenRefreshed(): void {
    this.broadcastWsMessage({
      type: 'token_refreshed',
      data: { message: 'Token 已刷新' },
      timestamp: Date.now(),
    });
  }

  private broadcastGuardCodeUpdated(_code: string, remaining: number): void {
    // 脱敏：不通过广播通道下发验证码本体，客户端应通过受保护接口按需获取
    this.broadcastWsMessage({
      type: 'guard_code_updated',
      data: { code: null, remaining, masked: true },
      timestamp: Date.now(),
    });
  }

  private broadcastWsMessage(message: WsMessage): void {
    const data = JSON.stringify(message);
    for (const client of this.wsClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  private sendWsMessage(ws: WebSocket, message: WsMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  // ==================== 工具方法 ====================

  /**
   * 获取 access_token（如果过期则自动刷新）
   */
  private async getAccessToken(): Promise<string | null> {
    const data = await this.storage.load();
    if (!data) return null;

    let accessToken = data.accessToken;

    // 如果 AccessToken 过期，尝试刷新
    if (SteamOAuthClient.isTokenExpired(accessToken)) {
      const refreshed = await this.refreshTokens();
      if (!refreshed.success) return null;
      const updatedData = await this.storage.load();
      if (!updatedData) return null;
      accessToken = updatedData.accessToken;
    }

    return accessToken;
  }

  /**
   * 获取 steamCountry 值
   */
  private async getSteamCountry(): Promise<string> {
    return '%7Ccn%7C';
  }

  private sendResponse<T>(res: Response, data: T): void {
    const response: ApiResponse<T> = {
      success: true,
      data,
      timestamp: Date.now(),
    };
    res.json(response);
  }

  private sendError(res: Response, error: unknown): void {
    const message = error instanceof Error ? error.message : '未知错误';
    const response: ApiResponse = {
      success: false,
      error: message,
      timestamp: Date.now(),
    };
    res.status(500).json(response);
  }

  private log(message: string): void {
    if (this.config.enableLogging) {
      console.log(`[SteamAuth] ${new Date().toISOString()} - ${message}`);
    }
  }
}

/**
 * 创建并启动认证服务
 */
export async function createAuthService(config?: Partial<AuthServiceConfig>): Promise<SteamAuthService> {
  const service = new SteamAuthService(config);
  await service.start();
  return service;
}

// 如果直接运行此文件，启动服务
if (import.meta.url === `file://${process.argv[1]}`) {
  const config: Partial<AuthServiceConfig> = {
    port: parseInt(process.env.AUTH_PORT || '9876', 10),
    wsPort: parseInt(process.env.WS_PORT || '9877', 10),
    host: process.env.AUTH_HOST || '127.0.0.1',
    storageDir: process.env.STORAGE_DIR || './steam-auth-data',
  };

  createAuthService(config)
    .then(() => {
      console.log('Steam 认证服务已启动');
    })
    .catch((error) => {
      console.error('启动失败:', error);
      process.exit(1);
    });
}
