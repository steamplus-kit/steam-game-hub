/**
 * node-steam-user 类型声明
 *
 * 覆盖本项目使用的核心 API，以及生产环境中常用的方法和事件。
 * 基于 steam-user v5.x 文档。
 */

declare module 'steam-user' {
  import type { EventEmitter } from 'events';

  // ═══ 登录与认证 ═══

  export interface LogOnDetails {
    accountName?: string;
    password?: string;
    refreshToken?: string;
    loginKey?: string;
    authCode?: string;
    twoFactorCode?: string;
    machineName?: string;
    clientOSOSType?: number;
    shouldRememberPassword?: boolean;
    [key: string]: unknown;
  }

  export interface AccountInfo {
    name?: string;
    country?: string;
    authedMachines?: number;
    flags?: number;
    facebookID?: string;
    facebookName?: string;
  }

  export interface EmailInfo {
    address: string;
    validated: boolean;
  }

  export interface AccountLimitations {
    locked: boolean;
    lockedFromIpc: boolean;
    communityBanned: boolean;
    tradingBan: boolean;
    isFreeTrialAccount: boolean;
    packageRestrictions: unknown[];
  }

  export interface SteamGuardInfo {
    steamguard_scheme: number;
    steamguard_machineID: Buffer | null;
    steamguard_offset: number;
  }

  // ═══ SteamID ═══

  export class SteamID {
    constructor(input?: string);
    getSteamID64(): string;
    getSteam2RenderedID(newFormat?: boolean): string;
    getSteam3RenderedID(): string;
    isValid(): boolean;
    isGroupChat(): boolean;
    isLobby(): boolean;
    readonly type: number;
    readonly universe: number;
    readonly instance: number;
    readonly accountid: number;
  }

  // ═══ PICS (Product Information Client Service) ═══

  export interface ProductInfoApp {
    appid: number;
    changeNumber: number;
    missingToken: boolean;
    appinfo: Record<string, unknown>;
  }

  export interface ProductInfoPackage {
    packageid: number;
    changeNumber: number;
    missingToken: boolean;
    packageinfo: Record<string, unknown>;
  }

  export type ProductInfoCallback = (
    err: Error | null,
    apps: Record<number, ProductInfoApp>,
    packages: Record<number, ProductInfoPackage>,
    unknownApps?: number[],
    unknownPackages?: number[]
  ) => void;

  export interface ProductChanges {
    currentChangeNumber: number;
    appChanges: Array<{
      appid: number;
      changeNumber: number;
      needsToken: boolean;
    }>;
    packageChanges: Array<{
      packageid: number;
      changeNumber: number;
      needsToken: boolean;
    }>;
  }

  export interface ProductAccessTokens {
    appTokens: Record<number, string>;
    packageTokens: Record<number, string>;
  }

  // ═══ 游戏 ═══

  export interface GamesPlayedEntry {
    game_id?: number | string;
    game_id_alias?: string;
    game_extra_info?: string;
    [key: string]: unknown;
  }

  // ═══ 富文本 / 签名 ═══

  export interface RichPresenceEntry {
    key: string;
    value: string;
  }

  // ═══ SteamUser 主类 ═══

  export class SteamUser extends EventEmitter {
    constructor(options?: Record<string, unknown>);

    // 属性
    steamID: SteamID | null;
    publicIP: string | null;
    cellID: number | null;
    vanityURL: string | null;
    accountInfo: AccountInfo | null;
    emailInfo: EmailInfo | null;
    limitations: AccountLimitations | null;
    licenses: Array<{ packageid: number; timeCreated: Date; flags: number }> | null;
    options: Record<string, unknown>;
    users: Record<string, Record<string, unknown>>;
    _machineID: Buffer | null;

    // ── 连接与认证 ──

    logOn(details: LogOnDetails): void;
    logOff(): void;

    /**
     * 生成 Steam Guard 授权码
     * @param callback - 返回 (err, activationCode)
     */
    createAuthCode(secret: Buffer, callback: (err: Error | null, code: string) => void): void;

    /**
     * 获取 Steam Guard 详情
     */
    getSteamGuardDetails(callback: (
      err: Error | null,
      canTrade: boolean,
      isSteamGuardEnabled: boolean,
      timestampSteamGuardEnabled: Date,
      timestampMachineSteamGuardEnabled: Date,
    ) => void): void;

    /**
     * 获取 web session（用于 Web API 调用）
     * 返回 { sessionID, cookies }
     */
    webLogOn(): void;
    getWebSession(callback: (err: Error | null, sessionID: string, cookies: string[]) => void): void;

    // ── 选项 ──

    setOption(option: string, value: unknown): void;
    setOptions(options: Record<string, unknown>): void;

    // ── 游戏 ──

    /**
     * 向 Steam 服务器报告正在运行的游戏
     * 空数组 = 停止所有游戏
     */
    gamesPlayed(games: (number | string | GamesPlayedEntry)[]): void;

    /**
     * 设置 Rich Presence（游戏内状态）
     */
    richPresence(appid: number, entries: RichPresenceEntry[]): void;

    // ── PICS ──

    /**
     * 获取产品信息（应用/包）
     */
    getProductInfo(
      apps: number[],
      packages: number[],
      callback: ProductInfoCallback
    ): void;
    getProductInfo(
      apps: number[],
      packages: number[],
      inclTokens: boolean,
      callback: ProductInfoCallback
    ): void;

    /**
     * 获取 PICS 变更列表
     * @param sinceChangeNumber - 从哪个变更号开始（0 = 最新）
     * @param wantFullResponse - 是否需要完整响应
     */
    getProductChanges(
      sinceChangeNumber: number,
      wantFullResponse: boolean,
      callback: (err: Error | null, result: ProductChanges) => void
    ): void;

    /**
     * 获取 PICS 访问令牌
     */
    getProductAccessTokens(
      appids: number[],
      packageids: number[],
      callback: (err: Error | null, result: ProductAccessTokens) => void
    ): void;

    // ── 事件：连接生命周期 ──

    on(event: 'loggedOn', listener: (details: Record<string, unknown>) => void): this;
    on(event: 'loggedOff', listener: (eresult: number) => void): this;
    on(event: 'error', listener: (err: Error) => void): this;
    on(event: 'disconnected', listener: (eresult: number, msg?: string) => void): this;
    on(event: 'reconnect', listener: (delay: number) => void): this;
    on(event: 'loginKey', listener: (key: string) => void): this;

    // ── 事件：Steam Guard ──

    on(event: 'steamGuard', listener: (
      domain: string | null,
      callback: (code: string) => void,
      lastCodeWrong: boolean
    ) => void): this;

    // ── 事件：游戏 ──

    on(event: 'appLaunched', listener: (appid: number) => void): this;
    on(event: 'appQuit', listener: (appid: number, code: number) => void): this;

    // ── 事件：PICS ──

    on(event: 'changelist', listener: (changeNumber: number, apps: number[], packages: number[]) => void): this;

    // ── 事件：用户信息 ──

    on(event: 'accountInfo', listener: (info: AccountInfo) => void): this;
    on(event: 'emailInfo', listener: (info: EmailInfo) => void): this;
    on(event: 'accountLimitations', listener: (limitations: AccountLimitations) => void): this;

    // ── 事件：交易 ──

    on(event: 'tradeOffers', listener: (count: number) => void): this;
    on(event: 'webSession', listener: (sessionID: string, cookies: string[]) => void): this;

    // ── 事件：通用 ──

    on(event: string, listener: (...args: unknown[]) => void): this;

    // ── once / off 重载 ──

    once(event: 'loggedOn', listener: (details: Record<string, unknown>) => void): this;
    once(event: 'loggedOff', listener: (eresult: number) => void): this;
    once(event: 'error', listener: (err: Error) => void): this;
    once(event: 'disconnected', listener: (eresult: number, msg?: string) => void): this;
    once(event: 'steamGuard', listener: (domain: string | null, callback: (code: string) => void, lastCodeWrong: boolean) => void): this;
    once(event: 'appLaunched', listener: (appid: number) => void): this;
    once(event: 'appQuit', listener: (appid: number, code: number) => void): this;
    once(event: string, listener: (...args: unknown[]) => void): this;

    off(event: 'loggedOn', listener: (details: Record<string, unknown>) => void): this;
    off(event: 'loggedOff', listener: (eresult: number) => void): this;
    off(event: 'error', listener: (err: Error) => void): this;
    off(event: 'disconnected', listener: (eresult: number, msg?: string) => void): this;
    off(event: 'steamGuard', listener: (domain: string | null, callback: (code: string) => void, lastCodeWrong: boolean) => void): this;
    off(event: 'appLaunched', listener: (appid: number) => void): this;
    off(event: 'appQuit', listener: (appid: number, code: number) => void): this;
    off(event: string, listener: (...args: unknown[]) => void): this;

    removeListener(event: string | symbol, listener: (...args: unknown[]) => void): this;
    removeAllListeners(event?: string | symbol): this;
    emit(event: string | symbol, ...args: unknown[]): boolean;
  }

  export default SteamUser;
}
