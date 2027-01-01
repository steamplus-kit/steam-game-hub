/**
 * GameID - Steam 游戏标识符
 * 
 * 基于 SteamKit2 的 GameID 实现，用于处理 Steam 游戏/应用标识
 * 
 * GameID 结构（64位）：
 * - 位 0-23: App ID（应用/游戏 ID）
 * - 位 24-31: App Type（类型：Game/Software/Demo 等）
 * - 位 32-63: Mod ID（Mod 标识符，0 表示基础游戏）
 */

/** 应用类型 */
export enum EGameIDType {
  App = 0,
  GameMod = 1,
  Shortcut = 2,
  P2P = 3,
}

/** 应用类型字符映射 */
const APP_TYPE_NAMES: Record<EGameIDType, string> = {
  [EGameIDType.App]: 'Game',
  [EGameIDType.GameMod]: 'Game Mod',
  [EGameIDType.Shortcut]: 'Shortcut',
  [EGameIDType.P2P]: 'P2P',
};

/** 掩码常量 */
const APP_ID_MASK = 0xFFFFFF;
const APP_TYPE_MASK = 0xFF;
const MOD_ID_MASK = 0xFFFFFFFF;

/**
 * GameID 类
 * 处理 Steam 64位游戏标识符的解析、转换和操作
 */
export class GameID {
  private _value: bigint;

  constructor();
  constructor(value: bigint);
  constructor(appId: number);
  constructor(appId: number, type: EGameIDType, modId?: number);
  constructor(appIdOrValue?: number | bigint, type?: EGameIDType, modId?: number) {
    if (appIdOrValue === undefined) {
      this._value = 0n;
    } else if (typeof appIdOrValue === 'bigint') {
      this._value = appIdOrValue;
    } else if (type !== undefined) {
      // 带类型参数的构造
      this._value = this.createFromComponents(appIdOrValue, type, modId || 0);
    } else {
      // 简单的 App ID 构造
      this._value = BigInt(appIdOrValue);
    }
  }

  /**
   * 从各组件创建 GameID 值
   */
  private createFromComponents(appId: number, type: EGameIDType, modId: number): bigint {
    let value = BigInt(appId) & BigInt(APP_ID_MASK);
    value |= BigInt(type) << 24n;
    value |= BigInt(modId) << 32n;
    return value;
  }

  /** 获取/设置 App ID */
  get appId(): number {
    return Number(this._value & BigInt(APP_ID_MASK));
  }
  set appId(value: number) {
    this._value = (this._value & ~BigInt(APP_ID_MASK)) | BigInt(value & APP_ID_MASK);
  }

  /** 获取/设置 App Type */
  get type(): EGameIDType {
    return Number((this._value >> 24n) & BigInt(APP_TYPE_MASK)) as EGameIDType;
  }
  set type(value: EGameIDType) {
    this._value = (this._value & ~(BigInt(APP_TYPE_MASK) << 24n)) | (BigInt(value) << 24n);
  }

  /** 获取/设置 Mod ID */
  get modId(): number {
    return Number((this._value >> 32n) & BigInt(MOD_ID_MASK));
  }
  set modId(value: number) {
    this._value = (this._value & ~(BigInt(MOD_ID_MASK) << 32n)) | (BigInt(value) << 32n);
  }

  /**
   * 转换为 64 位无符号整数
   */
  convertToUInt64(): bigint {
    return this._value;
  }

  /**
   * 检查是否为有效的 GameID
   */
  isValid(): boolean {
    return this.appId !== 0;
  }

  /**
   * 检查是否为游戏 Mod
   */
  isMod(): boolean {
    return this.type === EGameIDType.GameMod;
  }

  /**
   * 检查是否为基础游戏/应用
   */
  isApp(): boolean {
    return this.type === EGameIDType.App;
  }

  /**
   * 检查是否为快捷方式
   */
  isShortcut(): boolean {
    return this.type === EGameIDType.Shortcut;
  }

  /**
   * 获取类型名称
   */
  getTypeName(): string {
    return APP_TYPE_NAMES[this.type] || 'Unknown';
  }

  /**
   * 获取 Steam 商店 URL
   */
  getStoreURL(): string {
    if (this.isApp()) {
      return `https://store.steampowered.com/app/${this.appId}/`;
    }
    if (this.isMod()) {
      return `https://store.steampowered.com/app/${this.modId}/`;
    }
    return '';
  }

  /**
   * 获取 Steam 社区 URL
   */
  getCommunityURL(): string {
    return `https://steamcommunity.com/app/${this.appId}/`;
  }

  /**
   * 获取 Steam CDN 图标 URL
   */
  getIconURL(hash: string): string {
    return `https://media.steampowered.com/steamcommunity/public/images/apps/${this.appId}/${hash}.jpg`;
  }

  /**
   * 获取 Steam CDN Logo URL
   */
  getLogoURL(hash: string): string {
    return `https://media.steampowered.com/steamcommunity/public/images/apps/${this.appId}/${hash}.jpg`;
  }

  /**
   * 转换为字符串
   */
  toString(): string {
    return `GameID(${this.appId}, ${this.getTypeName()})`;
  }

  /**
   * 转换为 JSON 序列化格式
   */
  toJSON(): string {
    return this.convertToUInt64().toString();
  }

  /**
   * 比较两个 GameID 是否相等
   */
  equals(other: GameID): boolean {
    return this._value === other._value;
  }

  /**
   * 从 64 位整数创建 GameID
   */
  static fromUInt64(value: bigint | string): GameID {
    return new GameID(BigInt(value));
  }

  /**
   * 从 App ID 创建 GameID
   */
  static fromAppId(appId: number): GameID {
    return new GameID(appId);
  }

  /**
   * 解析 Steam 商店 URL 获取 App ID
   * 支持格式：https://store.steampowered.com/app/730/
   */
  static parseStoreURL(url: string): number | null {
    const match = url.match(/\/app\/(\d+)/);
    return match ? parseInt(match[1]) : null;
  }

  /**
   * 解析 Steam 社区 URL 获取 App ID
   * 支持格式：https://steamcommunity.com/app/730/
   */
  static parseCommunityURL(url: string): number | null {
    const match = url.match(/\/app\/(\d+)/);
    return match ? parseInt(match[1]) : null;
  }
}

export default GameID;
