/**
 * PICS (Product Information Client Service) 客户端
 *
 * 通过 Steam CM Protocol 获取应用和包的详细信息，包括：
 * - 游戏元数据
 * - Depot 列表
 * - Manifest 信息
 * - 启动配置
 *
 * 需要有效的 Steam 登录会话。
 */

import SteamUser from 'steam-user';
import type { PICSProductInfo, ProductInfo, PackageInfo } from '../types/index.js';
import type { ProductInfoApp, ProductInfoPackage as SteamProductInfoPackage } from 'steam-user';

export interface PICSClientOptions {
  /** 是否包含 access_token */
  includeTokens?: boolean;
  /** 超时时间（毫秒，默认 30 秒） */
  timeout?: number;
}

/**
 * PICS 客户端
 */
export class PICSClient {
  private user: SteamUser;

  constructor(user: SteamUser) {
    this.user = user;
  }

  /**
   * 获取应用详细信息
   *
   * @param appids 应用 ID 数组
   * @param options 查询选项
   * @returns 应用信息映射
   */
  async getProductInfo(
    appids: number[],
    packageids: number[] = [],
    options: PICSClientOptions = {}
  ): Promise<PICSProductInfo> {
    const { includeTokens = true, timeout = 30_000 } = options;

    return new Promise<PICSProductInfo>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`PICS 查询超时 (${timeout}ms)`));
      }, timeout);

      const callback = (
        err: Error | null,
        apps: Record<number, ProductInfoApp>,
        packages: Record<number, SteamProductInfoPackage>,
        unknownApps?: number[],
        unknownPackages?: number[]
      ) => {
        clearTimeout(timer);

        if (err) {
          reject(err);
          return;
        }

        const normalizedApps: Record<number, ProductInfo> = {};
        const normalizedPackages: Record<number, PackageInfo> = {};

        for (const [appidStr, app] of Object.entries(apps)) {
          const appid = Number(appidStr);
          normalizedApps[appid] = {
            appid,
            changeNumber: app.changeNumber ?? 0,
            missingToken: app.missingToken ?? false,
            appinfo: (app.appinfo as Record<string, unknown>) ?? {},
          };
        }

        for (const [packageidStr, pkg] of Object.entries(packages)) {
          const packageid = Number(packageidStr);
          normalizedPackages[packageid] = {
            packageid,
            changeNumber: pkg.changeNumber ?? 0,
            missingToken: pkg.missingToken ?? false,
            packageinfo: (pkg.packageinfo as Record<string, unknown>) ?? {},
          };
        }

        resolve({
          apps: normalizedApps,
          packages: normalizedPackages,
          unknownApps: unknownApps ?? [],
          unknownPackages: unknownPackages ?? [],
        });
      };

      try {
        if (includeTokens) {
          this.user.getProductInfo(appids, packageids, true, callback);
        } else {
          this.user.getProductInfo(appids, packageids, callback);
        }
      } catch (err) {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  /**
   * 获取单个应用的详细信息
   */
  async getAppInfo(appid: number, options?: PICSClientOptions): Promise<ProductInfo | null> {
    const result = await this.getProductInfo([appid], [], options);
    return result.apps[appid] ?? null;
  }

  /**
   * 获取应用的 Depot 信息
   *
   * @param appid 应用 ID
   * @returns Depot 列表，键为 depotid
   */
  async getDepots(appid: number): Promise<Record<string, Record<string, unknown>>> {
    const appInfo = await this.getAppInfo(appid);
    if (!appInfo) {
      throw new Error(`无法获取 AppID ${appid} 的 PICS 信息`);
    }

    const depots = appInfo.appinfo.depots;
    if (!depots || typeof depots !== 'object') {
      return {};
    }

    return depots as Record<string, Record<string, unknown>>;
  }

  /**
   * 获取应用关联的 package 列表
   */
  async getAppPackages(appid: number): Promise<number[]> {
    const appInfo = await this.getAppInfo(appid);
    if (!appInfo) return [];

    const packages = appInfo.appinfo.packages;
    if (!packages || typeof packages !== 'object') return [];

    return Object.keys(packages)
      .map((k) => Number(k))
      .filter((id) => !Number.isNaN(id));
  }
}
