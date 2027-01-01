/**
 * SteamClient Sidecar
 *
 * 作为 Tauri sidecar 运行的 Node.js 进程，通过 stdin/stdout JSON-RPC 风格
 * 与 Rust 后端通信。
 *
 * 核心设计：
 * - 请求序列化：所有请求通过 Promise 队列串行处理，避免并发异步命令竞态
 * - 事件通知：Steam 事件（状态变更、游戏启停、卡牌掉落）实时推送到 stdout
 * - 优雅退出：stdin 关闭或收到 SIGTERM 时自动 logout 并清理资源
 *
 * 启动后等待 stdin 输入命令，每行一个 JSON 对象：
 *   { "id": 1, "method": "login", "params": { ... } }
 *
 * 输出（响应）：
 *   { "id": 1, "result": { ... } }
 *   { "id": 1, "error": "..." }
 *
 * 输出（事件通知，id=0）：
 *   { "id": 0, "result": { "event": "statusChanged", "status": "loggedOn" } }
 */

import * as readline from 'node:readline';
import { SteamClient } from '../src/index.js';
import type { SteamCredentials, SteamClientOptions, CardFarmConfig } from '../src/index.js';

interface SidecarRequest {
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

interface SidecarResponse {
  id: number;
  result?: unknown;
  error?: string;
}

class SteamClientSidecar {
  private client: SteamClient | null = null;

  /**
   * 请求序列化队列
   * 所有 async 请求串行执行，防止：
   * - login 未完成时 simulate_games 已开始
   * - logout 与 get_status 并发导致读取中间状态
   * - start_farming 与 stop_farming 竞态
   */
  private requestQueue: Promise<void> = Promise.resolve();

  start(): void {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: false,
    });

    rl.on('line', (line) => {
      // 将每个请求串行加入队列
      this.requestQueue = this.requestQueue
        .then(() => this.processLine(line))
        .catch((err) => {
          // 队列级错误不应中断后续请求
          console.error('[Sidecar] Queue error:', err);
        });
    });

    rl.on('close', () => {
      // stdin 关闭 = 父进程退出，优雅清理
      this.gracefulShutdown('stdin closed');
    });

    // SIGTERM 由 Tauri 在窗口关闭时发送
    process.on('SIGTERM', () => {
      this.gracefulShutdown('SIGTERM');
    });

    // 通知父进程已就绪
    this.send({ id: 0, result: { ready: true } });
  }

  /**
   * 处理单行输入（在队列中串行执行）
   */
  private async processLine(line: string): Promise<void> {
    let request: SidecarRequest;
    try {
      request = JSON.parse(line) as SidecarRequest;
    } catch {
      this.send({ id: 0, error: 'Invalid JSON' });
      return;
    }

    const response = await this.handleRequest(request);
    this.send(response);
  }

  /**
   * 要求 client 已登录，否则抛出明确错误
   */
  private requireClient(): SteamClient {
    if (!this.client) {
      throw new Error('Client not logged in. Call "login" first.');
    }
    return this.client;
  }

  private async handleRequest(request: SidecarRequest): Promise<SidecarResponse> {
    const { id, method, params = {} } = request;

    try {
      switch (method) {
        case 'login': {
          // login 先销毁旧 client（如果有）
          if (this.client) {
            this.client.logout();
            this.client = null;
          }

          const credentials = params.credentials as SteamCredentials;
          const options = (params.options as SteamClientOptions) ?? {};

          this.client = new SteamClient({
            credentials,
            options,
            onSteamGuard: async (domain, lastCodeWrong) => {
              // 通过事件通知父进程需要 Steam Guard 验证码
              this.send({
                id: 0,
                result: {
                  event: 'steamGuardRequired',
                  domain,
                  lastCodeWrong,
                },
              });
              // 返回空字符串，让前端通过 login_with_code 重试
              return '';
            },
          });

          this.attachEventHandlers();
          const result = await this.client.login();
          return { id, result };
        }

        case 'logout': {
          this.client?.logout();
          this.client = null;
          return { id, result: { success: true } };
        }

        case 'simulate_games': {
          const client = this.requireClient();
          const appids = params.appids as number[];
          if (!appids || !Array.isArray(appids) || appids.length === 0) {
            return { id, error: 'appids array required' };
          }
          const names = params.names as Record<number, string> | undefined;
          await client.simulateGames(appids, names);
          return { id, result: { activeAppIds: client.getActiveAppIds() } };
        }

        case 'stop_games': {
          const client = this.requireClient();
          const appids = params.appids as number[] | undefined;
          client.stopGames(appids?.length ? appids : undefined);
          return { id, result: { activeAppIds: client.getActiveAppIds() } };
        }

        case 'start_farming': {
          const client = this.requireClient();
          const queue = params.queue as Array<{
            appid: number;
            name: string;
            cardsRemaining: number;
            cardsTotal: number;
            estimatedTimeRemaining: number;
          }>;
          const config = params.config as Record<string, unknown> | undefined;

          if (queue && Array.isArray(queue) && queue.length > 0) {
            client.addToFarmQueue(queue);
          }
          client.configureFarmer((config ?? {}) as CardFarmConfig);
          await client.startFarming();
          return { id, result: { success: true, farmState: client.getFarmState() } };
        }

        case 'stop_farming': {
          this.requireClient().stopFarming();
          return { id, result: { success: true } };
        }

        case 'pause_farming': {
          this.requireClient().pauseFarming();
          return { id, result: { success: true } };
        }

        case 'resume_farming': {
          this.requireClient().resumeFarming();
          return { id, result: { success: true } };
        }

        case 'get_status': {
          const client = this.client;
          return {
            id,
            result: {
              status: client?.getStatus() ?? 'disconnected',
              steamId: client?.getSteamId() ?? null,
              accountName: client?.getAccountName() ?? null,
              activeAppIds: client?.getActiveAppIds() ?? [],
              farmState: client?.getFarmState() ?? null,
            },
          };
        }

        case 'get_product_info': {
          const client = this.requireClient();
          const appids = params.appids as number[];
          if (!appids || !Array.isArray(appids) || appids.length === 0) {
            return { id, error: 'appids array required' };
          }
          const pics = client.getPICSClient();
          const info = await pics.getProductInfo(appids, []);
          return { id, result: info };
        }

        default:
          return { id, error: `Unknown method: ${method}` };
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { id, error };
    }
  }

  /**
   * 将 Steam 事件实时推送到 stdout（id=0 表示事件通知，非请求响应）
   */
  private attachEventHandlers(): void {
    if (!this.client) return;

    this.client.on('statusChanged', ({ status, error }) => {
      this.send({ id: 0, result: { event: 'statusChanged', status, error } });
    });

    this.client.on('gameStarted', ({ appid }) => {
      this.send({ id: 0, result: { event: 'gameStarted', appid } });
    });

    this.client.on('gameStopped', ({ appid }) => {
      this.send({ id: 0, result: { event: 'gameStopped', appid } });
    });

    this.client.on('farmStateChanged', (state) => {
      this.send({ id: 0, result: { event: 'farmStateChanged', ...state } });
    });

    this.client.on('cardDropped', (status) => {
      this.send({ id: 0, result: { event: 'cardDropped', ...status } });
    });
  }

  private send(response: SidecarResponse): void {
    process.stdout.write(JSON.stringify(response) + '\n');
  }

  private gracefulShutdown(reason: string): void {
    console.error(`[Sidecar] Shutting down: ${reason}`);
    this.client?.logout();
    this.client = null;
    process.exit(0);
  }
}

const sidecar = new SteamClientSidecar();
sidecar.start();
