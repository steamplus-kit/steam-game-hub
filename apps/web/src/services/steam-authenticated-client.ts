/**
 * Steam 认证增强客户端
 *
 * 通过 auth-service 代理层访问需要登录态的 Steam 数据。
 * 支持两种认证方式：
 * - Cookie 认证：用于访问 Steam 商店 / 社区页面
 * - access_token 认证：用于调用 Steam Web API
 *
 * 使用方式：
 * ```ts
 * const client = new SteamAuthenticatedClient('http://127.0.0.1:9876');
 * await client.syncCookies();
 * const userdata = await client.getDynamicStoreUserdata();
 * ```
 */

// ═══ 类型定义 ═══

/** DynamicStoreData — /dynamicstore/userdata/ 返回的用户数据 */
export interface DynamicStoreData {
  /** 愿望单 appid 列表 */
  rgWishlist: number[];
  /** 已拥有的 package id 列表 */
  rgOwnedPackages: number[];
  /** 已拥有的 appid 列表 */
  rgOwnedApps: number[];
  /** 购物车中的 package id 列表 */
  rgPackagesInCart: number[];
  /** 购物车中的 appid 列表 */
  rgAppsInCart: number[];
  /** 推荐的 appid 列表 */
  rgRecommendedApps: number[];
  /** 已忽略的 appid 列表 */
  rgIgnoredApps: number[];
  /** 已忽略的 package id 列表 */
  rgIgnoredPackages: number[];
}

/** 购买历史中的单条交易记录 */
export interface Transaction {
  /** 交易 ID */
  txnid: string;
  /** 交易日期 */
  date: string;
  /** 交易物品描述 */
  items: string;
  /** 交易金额 */
  amount: string;
  /** 交易类型 */
  type: string;
  /** 支付方式 */
  paymentMethod: string;
}

/** 购买历史响应 */
export interface PurchaseHistory {
  /** 交易记录列表 */
  transactions: Transaction[];
  /** 分页游标，null 表示没有更多 */
  cursor: { time: number; ldate: string } | null;
  /** 是否还有更多记录 */
  hasMore: boolean;
}

/** 好友游戏库中的单个游戏 */
export interface FriendGame {
  /** 游戏 appid */
  appid: number;
  /** 游戏名称 */
  name: string;
  /** 图标 URL hash */
  icon: string;
  /** Logo URL hash */
  logo: string;
  /** 总游戏时长（分钟） */
  playtime: number;
  /** 最后游玩时间（Unix 时间戳） */
  lastPlayed: number;
}

/** 库存资产 */
export interface InventoryAsset {
  appid: number;
  contextid: number;
  assetid: string;
  amount: number;
  classid: string;
  instanceid: string;
}

/** 库存物品描述 */
export interface InventoryDescription {
  appid: number;
  classid: string;
  instanceid: string;
  name?: string;
  market_name?: string;
  icon_url?: string;
  type?: string;
  marketable?: number;
  tradable?: number;
}

/** 库存响应 */
export interface InventoryResponse {
  success: boolean;
  assets: InventoryAsset[];
  descriptions: InventoryDescription[];
  total_inventory_count: number;
}

/** auth-service 返回的 Cookie 信息 */
interface CookieResponse {
  cookies: string;
  accessToken?: string;
}

// ═══ SteamAuthenticatedClient ═══

/**
 * Steam 认证增强客户端
 *
 * 通过 auth-service 代理层访问需要登录态的 Steam 数据。
 * 内部维护 Cookie 和 accessToken 缓存，支持自动重试。
 */
export class SteamAuthenticatedClient {
  private readonly authServiceUrl: string;
  private cookies: string | null = null;
  private accessToken: string | null = null;
  private sessionId: string | null = null;

  /**
   * 创建 SteamAuthenticatedClient 实例
   * @param authServiceUrl - auth-service 地址，默认 http://127.0.0.1:9876
   */
  constructor(authServiceUrl: string = 'http://127.0.0.1:9876') {
    this.authServiceUrl = authServiceUrl.replace(/\/+$/, '');
  }

  // ─── 认证管理 ───

  /**
   * 从 auth-service 同步 Cookie 和 accessToken
   * @throws 当 auth-service 不可用或未登录时抛出错误
   */
  async syncCookies(): Promise<void> {
    try {
      const res = await fetch(`${this.authServiceUrl}/api/auth/cookies`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`获取 Cookie 失败: ${res.status} ${res.statusText}`);
      }

      const data: CookieResponse = await res.json();
      this.cookies = data.cookies;
      this.accessToken = data.accessToken ?? null;
      // 同步后清除缓存的 sessionId
      this.sessionId = null;
    } catch (error) {
      if (error instanceof TypeError && error.message.includes('fetch')) {
        throw new Error(`无法连接 auth-service (${this.authServiceUrl})，请确认服务已启动`);
      }
      throw error;
    }
  }

  /**
   * 检查当前是否已认证（Cookie 和 accessToken 至少有一个有效）
   * @returns 是否已认证
   */
  isAuthenticated(): boolean {
    return !!(this.cookies || this.accessToken);
  }

  /**
   * 获取当前缓存的 Cookie 字符串
   * @returns Cookie 字符串或 null
   */
  getCookies(): string | null {
    return this.cookies;
  }

  /**
   * 获取当前缓存的 accessToken
   * @returns accessToken 或 null
   */
  getAccessToken(): string | null {
    return this.accessToken;
  }

  // ─── 通用认证代理请求 ───

  /**
   * 通过 auth-service 代理发起认证请求
   * @param path - 代理路径（如 /api/proxy/store/dynamicstore/userdata/）
   * @param options - fetch 选项
   * @returns 解析后的 JSON 响应
   * @throws 未认证时抛出错误
   */
  async authenticatedFetch<T>(path: string, options?: RequestInit): Promise<T> {
    this.ensureAuthenticated();

    const url = `${this.authServiceUrl}${path}`;
    const headers: Record<string, string> = {
      ...(options?.headers as Record<string, string> ?? {}),
    };

    // 如果有 Cookie，注入到请求头
    if (this.cookies) {
      headers['X-Steam-Cookie'] = this.cookies;
    }
    // 如果有 accessToken，注入到请求头
    if (this.accessToken) {
      headers['X-Steam-Access-Token'] = this.accessToken;
    }

    try {
      const res = await fetch(url, {
        ...options,
        headers,
      });

      // 401 时自动重试一次
      if (res.status === 401) {
        await this.syncCookies();
        return this.retryAfterSync<T>(path, options);
      }

      if (!res.ok) {
        throw new Error(`请求失败: ${res.status} ${res.statusText}`);
      }

      return (await res.json()) as T;
    } catch (error) {
      // 网络错误也向上抛出，让调用方决定如何处理
      throw error;
    }
  }

  /**
   * 通过 auth-service 代理获取文本响应（用于页面抓取）
   * @param path - 代理路径
   * @param options - fetch 选项
   * @returns 文本响应内容
   * @throws 未认证时抛出错误
   */
  async authenticatedFetchText(path: string, options?: RequestInit): Promise<string> {
    this.ensureAuthenticated();

    const url = `${this.authServiceUrl}${path}`;
    const headers: Record<string, string> = {
      ...(options?.headers as Record<string, string> ?? {}),
    };

    if (this.cookies) {
      headers['X-Steam-Cookie'] = this.cookies;
    }
    if (this.accessToken) {
      headers['X-Steam-Access-Token'] = this.accessToken;
    }

    try {
      const res = await fetch(url, {
        ...options,
        headers,
      });

      // 401 时自动重试一次
      if (res.status === 401) {
        await this.syncCookies();
        return this.retryAfterSyncText(path, options);
      }

      if (!res.ok) {
        throw new Error(`请求失败: ${res.status} ${res.statusText}`);
      }

      return await res.text();
    } catch (error) {
      if (error instanceof TypeError && error.message.includes('fetch')) {
        return '';
      }
      throw error;
    }
  }

  /**
   * 通过 auth-service 代理获取 JSON 响应
   * @param path - 代理路径
   * @returns 解析后的 JSON 响应
   * @throws 未认证时抛出错误
   */
  async authenticatedFetchJson<T>(path: string): Promise<T> {
    return this.authenticatedFetch<T>(path, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // ─── Steam Web API 调用 ───

  /**
   * 调用 Steam Web API（使用 access_token）
   * @param interfaceName - 接口名（如 ISteamUser）
   * @param methodName - 方法名（如 GetPlayerSummaries）
   * @param params - 请求参数
   * @returns API 响应
   * @throws 未认证或无 accessToken 时抛出错误
   */
  async callSteamWebAPI<T>(
    interfaceName: string,
    methodName: string,
    params: Record<string, string>,
  ): Promise<T> {
    this.ensureAuthenticated();

    if (!this.accessToken) {
      throw new Error('缺少 access_token，无法调用 Steam Web API');
    }

    const path = `/api/proxy/steamweb/${interfaceName}/${methodName}/v1/`;
    const body = new URLSearchParams({
      access_token: this.accessToken,
      ...params,
    });

    return this.authenticatedFetch<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  }

  // ─── Steam Store / Community 页面请求 ───

  /**
   * 获取 store.steampowered.com 页面（使用 Cookie）
   * @param path - 商店页面路径（如 /dynamicstore/userdata/）
   * @returns 页面 HTML 文本
   */
  async fetchStorePage(path: string): Promise<string> {
    return this.authenticatedFetchText(`/api/proxy/store${path}`);
  }

  /**
   * 获取 steamcommunity.com 页面（使用 Cookie）
   * @param path - 社区页面路径（如 /profiles/76561198000000000/games/）
   * @returns 页面 HTML 文本
   */
  async fetchCommunityPage(path: string): Promise<string> {
    return this.authenticatedFetchText(`/api/proxy/community${path}`);
  }

  // ─── DynamicStoreData ───

  /**
   * 获取 DynamicStore 用户数据（愿望单、已拥有游戏等）
   * @returns DynamicStoreData 对象
   */
  async getDynamicStoreUserdata(): Promise<DynamicStoreData> {
    const html = await this.fetchStorePage('/dynamicstore/userdata/');
    return this.parseDynamicStoreData(html);
  }

  /**
   * 从 HTML 响应中解析 DynamicStoreData
   * @param html - /dynamicstore/userdata/ 返回的 HTML
   * @returns 解析后的 DynamicStoreData
   */
  private parseDynamicStoreData(html: string): DynamicStoreData {
    const defaultData: DynamicStoreData = {
      rgWishlist: [],
      rgOwnedPackages: [],
      rgOwnedApps: [],
      rgPackagesInCart: [],
      rgAppsInCart: [],
      rgRecommendedApps: [],
      rgIgnoredApps: [],
      rgIgnoredPackages: [],
    };

    try {
      // 尝试从 HTML 中提取 JavaScript 变量赋值
      const data: Partial<DynamicStoreData> = {};

      const fields: (keyof DynamicStoreData)[] = [
        'rgWishlist',
        'rgOwnedPackages',
        'rgOwnedApps',
        'rgPackagesInCart',
        'rgAppsInCart',
        'rgRecommendedApps',
        'rgIgnoredApps',
        'rgIgnoredPackages',
      ];

      for (const field of fields) {
        const regex = new RegExp(`${field}\\s*=\\s*(\\[[\\s\\S]*?\\])`, 'm');
        const match = html.match(regex);
        if (match?.[1]) {
          try {
            data[field] = JSON.parse(match[1].trim()) as number[];
          } catch {
            data[field] = [];
          }
        }
      }

      return { ...defaultData, ...data };
    } catch {
      return defaultData;
    }
  }

  // ─── 家庭组管理 ───

  /**
   * 邀请用户加入家庭组
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID
   * @returns 操作是否成功
   */
  async inviteToFamilyGroup(familyGroupId: string, steamId: string): Promise<boolean> {
    return this.callFamilyGroupAction('InviteToFamilyGroup', familyGroupId, steamId);
  }

  /**
   * 移除家庭成员
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID
   * @returns 操作是否成功
   */
  async removeFamilyMember(familyGroupId: string, steamId: string): Promise<boolean> {
    return this.callFamilyGroupAction('RemoveFamilyMember', familyGroupId, steamId);
  }

  /**
   * 修改家庭成员角色
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID
   * @param role - 新角色值
   * @returns 操作是否成功
   */
  async modifyFamilyMemberRole(
    familyGroupId: string,
    steamId: string,
    role: number,
  ): Promise<boolean> {
    return this.callFamilyGroupAction('ModifyFamilyGroupMemberRole', familyGroupId, steamId, {
      role: String(role),
    });
  }

  /**
   * 解决共享文件锁
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID
   * @returns 操作是否成功
   */
  async resolveSharedFileLocks(familyGroupId: string, steamId: string): Promise<boolean> {
    return this.callFamilyGroupAction('ResolveSharedFileLocks', familyGroupId, steamId);
  }

  /**
   * 确认加入家庭组邀请
   * @param familyGroupId - 家庭组 ID
   * @returns 操作是否成功
   */
  async confirmInviteToFamilyGroup(familyGroupId: string): Promise<boolean> {
    return this.callFamilyGroupAction('ConfirmInviteToFamilyGroup', familyGroupId);
  }

  /**
   * 取消家庭组邀请
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID
   * @returns 操作是否成功
   */
  async cancelFamilyGroupInvite(familyGroupId: string, steamId: string): Promise<boolean> {
    return this.callFamilyGroupAction('CancelFamilyGroupInvite', familyGroupId, steamId);
  }

  /**
   * 设置家庭组冷却时间覆盖
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID
   * @param cooldownTime - 冷却时间（秒）
   * @returns 操作是否成功
   */
  async setFamilyCooldownOverrides(
    familyGroupId: string,
    steamId: string,
    cooldownTime: number,
  ): Promise<boolean> {
    return this.callFamilyGroupAction('SetFamilyCooldownOverrides', familyGroupId, steamId, {
      cooldown_time: String(cooldownTime),
    });
  }

  /**
   * 调用家庭组管理 API 的通用方法
   * @param methodName - 方法名
   * @param familyGroupId - 家庭组 ID
   * @param steamId - 目标用户 Steam ID（可选）
   * @param extraParams - 额外参数
   * @returns 操作是否成功
   */
  private async callFamilyGroupAction(
    methodName: string,
    familyGroupId: string,
    steamId?: string,
    extraParams?: Record<string, string>,
  ): Promise<boolean> {
    try {
      const params: Record<string, string> = {
        family_groupid: familyGroupId,
        ...extraParams,
      };
      if (steamId) {
        params.steamid = steamId;
      }

      const result = await this.callSteamWebAPI<{ response?: { success?: boolean } }>(
        'IFamilyGroupsService',
        methodName,
        params,
      );

      return result?.response?.success === true;
    } catch {
      return false;
    }
  }

  // ─── 购买历史 ───

  /**
   * 获取购买历史记录
   * @param cursor - 分页游标，不传则获取第一页
   * @returns 购买历史数据
   */
  async getPurchaseHistory(cursor?: {
    time: number;
    ldate: string;
  }): Promise<PurchaseHistory> {
    if (cursor) {
      return this.loadMorePurchaseHistory(cursor);
    }

    const html = await this.fetchStorePage('/account/history/');
    return this.parsePurchaseHistoryPage(html);
  }

  /**
   * 加载更多购买历史（通过 AjaxLoadMoreHistory）
   * @param cursor - 分页游标
   * @returns 购买历史数据
   */
  private async loadMorePurchaseHistory(cursor: {
    time: number;
    ldate: string;
  }): Promise<PurchaseHistory> {
    try {
      const sessionid = await this.getSessionId();
      const body = new URLSearchParams({
        sessionid,
        cursor_time: String(cursor.time),
        cursor_ldate: cursor.ldate,
        ajax: '1',
      });

      const html = await this.authenticatedFetchText('/api/proxy/store/account/AjaxLoadMoreHistory/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      return this.parsePurchaseHistoryPage(html, cursor);
    } catch {
      return { transactions: [], cursor: null, hasMore: false };
    }
  }

  /**
   * 解析购买历史页面 HTML
   * @param html - 页面 HTML
   * @param prevCursor - 上一页的游标（用于判断是否为加载更多）
   * @returns 解析后的购买历史
   */
  private parsePurchaseHistoryPage(
    html: string,
    _prevCursor?: { time: number; ldate: string },
  ): PurchaseHistory {
    const transactions: Transaction[] = [];
    let nextCursor: { time: number; ldate: string } | null = null;

    try {
      // 提取交易行
      const rowRegex =
        /<tr[^>]*class="[^"]*transaction[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi;
      let rowMatch: RegExpExecArray | null;

      while ((rowMatch = rowRegex.exec(html)) !== null) {
        const rowHtml = rowMatch[1];

        const txnid = this.extractAttr(rowHtml, 'data-txnid') || '';
        const date = this.extractText(rowHtml, 'td_date') || '';
        const items = this.extractText(rowHtml, 'td_desc') || '';
        const amount = this.extractText(rowHtml, 'td_amount') || '';
        const type = this.extractAttr(rowHtml, 'data-txntype') || '';
        const paymentMethod = this.extractText(rowHtml, 'td_payment') || '';

        if (txnid) {
          transactions.push({ txnid, date, items, amount, type, paymentMethod });
        }
      }

      // 提取下一页 cursor
      const cursorMatch = html.match(
        /cursor_time["']?\s*[:=]\s*["']?(\d+)/,
      );
      const ldateMatch = html.match(
        /cursor_ldate["']?\s*[:=]\s*["']?([^"'\s,}]+)/,
      );

      if (cursorMatch?.[1] && ldateMatch?.[1]) {
        nextCursor = {
          time: parseInt(cursorMatch[1], 10),
          ldate: ldateMatch[1],
        };
      }
    } catch {
      // 解析失败返回空结果
    }

    return {
      transactions,
      cursor: nextCursor,
      hasMore: nextCursor !== null,
    };
  }

  /**
   * 从 HTML 片段中提取属性值
   * @param html - HTML 片段
   * @param attrName - 属性名
   * @returns 属性值或空字符串
   */
  private extractAttr(html: string, attrName: string): string {
    const regex = new RegExp(`${attrName}\\s*=\\s*["']([^"']*)["']`, 'i');
    const match = html.match(regex);
    return match?.[1] ?? '';
  }

  /**
   * 从 HTML 片段中提取指定 class 元素的文本内容
   * @param html - HTML 片段
   * @param className - CSS class 名
   * @returns 文本内容或空字符串
   */
  private extractText(html: string, className: string): string {
    const regex = new RegExp(
      `<[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)</`,
      'i',
    );
    const match = html.match(regex);
    if (match?.[1]) {
      return match[1].replace(/<[^>]*>/g, '').trim();
    }
    return '';
  }

  // ─── 好友游戏库 ───

  /**
   * 获取好友的完整游戏库
   * @param steamId - 好友的 Steam ID
   * @returns 好友游戏列表
   */
  async getFriendGamesFull(steamId: string): Promise<FriendGame[]> {
    try {
      const html = await this.fetchCommunityPage(
        `/profiles/${steamId}/games/?tab=all`,
      );
      return this.parseFriendGamesPage(html);
    } catch {
      return [];
    }
  }

  /**
   * 从好友游戏页面 HTML 中提取游戏列表
   * @param html - 好友游戏页面 HTML
   * @returns 好友游戏列表
   */
  private parseFriendGamesPage(html: string): FriendGame[] {
    const games: FriendGame[] = [];

    try {
      // 提取 rgGames JavaScript 变量
      const rgGamesMatch = html.match(/rgGames\s*=\s*(\[[\s\S]*?\]);/);
      if (!rgGamesMatch?.[1]) return games;

      const rgGames: Array<{ appid: number; name: string; icon: string; logo: string }> =
        JSON.parse(rgGamesMatch[1]);

      // 提取 rgAppData JavaScript 变量（包含 playtime 和 lastPlayed）
      const rgAppDataMatch = html.match(/rgAppData\s*=\s*(\{[\s\S]*?\});/);
      let rgAppData: Record<string, { playtime_forever?: number; last_played?: number }> = {};

      if (rgAppDataMatch?.[1]) {
        rgAppData = JSON.parse(rgAppDataMatch[1]);
      }

      for (const game of rgGames) {
        const appData = rgAppData[String(game.appid)];
        games.push({
          appid: game.appid,
          name: game.name,
          icon: game.icon,
          logo: game.logo,
          playtime: appData?.playtime_forever ?? 0,
          lastPlayed: appData?.last_played ?? 0,
        });
      }
    } catch {
      // 解析失败返回空数组
    }

    return games;
  }

  // ─── 库存数据 ───

  /**
   * 获取用户库存数据
   * @param appId - 应用 ID，默认 753（Steam 社区物品）
   * @param contextId - 上下文 ID，默认 1
   * @returns 库存响应数据
   */
  async getInventory(
    appId: number = 753,
    contextId: number = 1,
  ): Promise<InventoryResponse> {
    const defaultResponse: InventoryResponse = {
      success: false,
      assets: [],
      descriptions: [],
      total_inventory_count: 0,
    };

    try {
      const result = await this.authenticatedFetchJson<InventoryResponse>(
        `/api/proxy/community/inventory/${appId}/${contextId}`,
      );
      return result ?? defaultResponse;
    } catch {
      return defaultResponse;
    }
  }

  // ─── CSRF Token / Session ID ───

  /**
   * 获取 sessionid（从商店首页提取 g_sessionID，或生成随机值）
   * @returns sessionid 字符串
   */
  async getSessionId(): Promise<string> {
    if (this.sessionId) {
      return this.sessionId;
    }

    try {
      // 从商店首页提取 g_sessionID
      const html = await this.fetchStorePage('/');
      const match = html.match(/g_sessionID\s*=\s*["']([^"']+)["']/);
      if (match?.[1]) {
        this.sessionId = match[1];
        return this.sessionId!;
      }
    } catch {
      // 提取失败，生成随机值
    }

    // 生成随机 sessionid
    this.sessionId = this.generateSessionId();
    return this.sessionId;
  }

  /**
   * 生成随机 sessionid
   * @returns 随机字符串
   */
  private generateSessionId(): string {
    const chars = 'abcdef0123456789';
    const segments = [8, 4, 4, 4, 12];
    return segments
      .map((len) =>
        Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join(''),
      )
      .join('');
  }

  // ─── 内部辅助方法 ───

  /**
   * 确保已认证，否则抛出错误
   */
  private ensureAuthenticated(): void {
    if (!this.isAuthenticated()) {
      throw new Error(
        '未认证：请先调用 syncCookies() 获取 Cookie 和 accessToken',
      );
    }
  }

  /**
   * 重新同步 Cookie 后重试请求（JSON 响应）
   * @param path - 代理路径
   * @param options - fetch 选项
   * @returns 解析后的 JSON 响应
   */
  private async retryAfterSync<T>(path: string, options?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      ...(options?.headers as Record<string, string> ?? {}),
    };

    if (this.cookies) {
      headers['X-Steam-Cookie'] = this.cookies;
    }
    if (this.accessToken) {
      headers['X-Steam-Access-Token'] = this.accessToken;
    }

    const res = await fetch(`${this.authServiceUrl}${path}`, {
      ...options,
      headers,
    });

    if (!res.ok) {
      throw new Error(`重试请求失败: ${res.status} ${res.statusText}`);
    }

    return (await res.json()) as T;
  }

  /**
   * 重新同步 Cookie 后重试请求（文本响应）
   * @param path - 代理路径
   * @param options - fetch 选项
   * @returns 文本响应内容
   */
  private async retryAfterSyncText(path: string, options?: RequestInit): Promise<string> {
    const headers: Record<string, string> = {
      ...(options?.headers as Record<string, string> ?? {}),
    };

    if (this.cookies) {
      headers['X-Steam-Cookie'] = this.cookies;
    }
    if (this.accessToken) {
      headers['X-Steam-Access-Token'] = this.accessToken;
    }

    const res = await fetch(`${this.authServiceUrl}${path}`, {
      ...options,
      headers,
    });

    if (!res.ok) {
      throw new Error(`重试请求失败: ${res.status} ${res.statusText}`);
    }

    return await res.text();
  }
}
