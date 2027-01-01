/**
 * SteamID - Steam 64位用户标识符
 * 
 * 基于 SteamKit2 的 SteamID 实现，用于前端处理 Steam 用户标识
 * 
 * SteamID 结构（64位）：
 * - 位 0-31: Account ID（用户唯一标识）
 * - 位 32-39: Account Universe（宇宙：Public/Beta/Internal/Dev）
 * - 位 40-46: Account Type（类型：Individual/GameServer/AnonGameServer等）
 * - 位 47-63: Account Instance（实例：Desktop/Console/Web）
 */

/** Steam 宇宙类型 */
export enum EUniverse {
  Invalid = 0,
  Public = 1,
  Beta = 2,
  Internal = 3,
  Dev = 4,
}

/** Steam 账户类型 */
export enum EAccountType {
  Invalid = 0,
  Individual = 1,
  Multiseat = 2,
  GameServer = 3,
  AnonGameServer = 4,
  Pending = 5,
  ContentServer = 6,
  Clan = 7,
  Chat = 8,
  ConsoleUser = 9,
  AnonUser = 10,
}

/** 账户类型字符映射 */
const ACCOUNT_TYPE_CHARS: Record<EAccountType, string> = {
  [EAccountType.Invalid]: 'I',
  [EAccountType.Individual]: 'U',
  [EAccountType.Multiseat]: 'M',
  [EAccountType.GameServer]: 'G',
  [EAccountType.AnonGameServer]: 'A',
  [EAccountType.Pending]: 'P',
  [EAccountType.ContentServer]: 'C',
  [EAccountType.Clan]: 'g',
  [EAccountType.Chat]: 'T',
  [EAccountType.ConsoleUser]: 'c',
  [EAccountType.AnonUser]: 'a',
};

/** 反向字符映射 */
const CHAR_TO_ACCOUNT_TYPE: Record<string, EAccountType> = {};
Object.entries(ACCOUNT_TYPE_CHARS).forEach(([type, char]) => {
  CHAR_TO_ACCOUNT_TYPE[char] = parseInt(type) as EAccountType;
});

/** 实例常量 */
export const INSTANCE_ALL = 0;
export const INSTANCE_DESKTOP = 1;
export const INSTANCE_CONSOLE = 2;
export const INSTANCE_WEB = 4;

/** 掩码常量 */
const ACCOUNT_ID_MASK = 0xFFFFFFFF;
const ACCOUNT_INSTANCE_MASK = 0x000FFFFF;

/**
 * SteamID 类
 * 处理 Steam 64位用户标识符的解析、转换和操作
 */
export class SteamID {
  private _value: bigint;

  /** Steam2 格式正则：STEAM_X:Y:Z */
  private static STEAM2_REGEX = /^STEAM_([0-4]):([0-1]):([0-9]+)$/i;
  
  /** Steam3 格式正则：[X:Y:Z] 或 [X:Y:Z(W)] */
  private static STEAM3_REGEX = /^\[([AGMPCgcLTIUai]):([0-4]):([0-9]+)(?::([0-9]+))?\]$/;
  
  /** Steam3 备用格式正则：[X:Y:Z(W)] */
  private static STEAM3_FALLBACK_REGEX = /^\[([AGMPCgcLTIUai]):([0-4]):([0-9]+)(?:\(([0-9]+)\))?\]$/;

  constructor();
  constructor(value: bigint);
  constructor(steamIdStr: string);
  constructor(accountId: number, universe: EUniverse, accountType: EAccountType);
  constructor(accountId: number, instance: number, universe: EUniverse, accountType: EAccountType);
  constructor(
    accountIdOrStr?: number | string | bigint,
    instanceOrUniverse?: number | EUniverse,
    accountTypeOrUniverse?: EAccountType | EUniverse,
    accountType?: EAccountType
  ) {
    if (accountIdOrStr === undefined) {
      this._value = 0n;
    } else if (typeof accountIdOrStr === 'bigint') {
      this._value = accountIdOrStr;
    } else if (typeof accountIdOrStr === 'string') {
      this._value = this.parseFromString(accountIdOrStr);
    } else if (typeof accountIdOrStr === 'number' && accountType !== undefined) {
      // 4参数构造：accountId, instance, universe, accountType
      this._value = this.createFromComponents(
        accountIdOrStr,
        instanceOrUniverse as number,
        accountTypeOrUniverse as EUniverse,
        accountType
      );
    } else if (typeof accountIdOrStr === 'number' && accountTypeOrUniverse !== undefined) {
      // 3参数构造：accountId, universe, accountType
      this._value = this.createFromComponents(
        accountIdOrStr,
        INSTANCE_DESKTOP,
        instanceOrUniverse as EUniverse,
        accountTypeOrUniverse as EAccountType
      );
    } else {
      this._value = 0n;
    }
  }

  /**
   * 从各组件创建 SteamID 值
   */
  private createFromComponents(
    accountId: number,
    instance: number,
    universe: EUniverse,
    accountType: EAccountType
  ): bigint {
    let value = BigInt(accountId) & BigInt(ACCOUNT_ID_MASK);
    value |= BigInt(universe) << 32n;
    value |= BigInt(accountType) << 40n;
    value |= BigInt(instance) << 48n;
    return value;
  }

  /**
   * 从字符串解析 SteamID
   */
  private parseFromString(steamIdStr: string): bigint {
    // 尝试 Steam2 格式
    const steam2Match = steamIdStr.match(SteamID.STEAM2_REGEX);
    if (steam2Match) {
      const universe = parseInt(steam2Match[1]) as EUniverse;
      const authServer = parseInt(steam2Match[2]);
      const accountId = parseInt(steam2Match[3]);
      // Steam2 格式：account_id = Y * 2 + Z
      const fullAccountId = authServer + accountId * 2;
      return this.createFromComponents(fullAccountId, INSTANCE_DESKTOP, universe, EAccountType.Individual);
    }

    // 尝试 Steam3 格式
    const steam3Match = steamIdStr.match(SteamID.STEAM3_REGEX) || steamIdStr.match(SteamID.STEAM3_FALLBACK_REGEX);
    if (steam3Match) {
      const typeChar = steam3Match[1];
      const universe = parseInt(steam3Match[2]) as EUniverse;
      const accountId = parseInt(steam3Match[3]);
      const instance = steam3Match[4] ? parseInt(steam3Match[4]) : INSTANCE_DESKTOP;
      const accountType = CHAR_TO_ACCOUNT_TYPE[typeChar] ?? EAccountType.Invalid;
      return this.createFromComponents(accountId, instance, universe, accountType);
    }

    // 尝试纯数字格式
    if (/^\d+$/.test(steamIdStr)) {
      return BigInt(steamIdStr);
    }

    throw new Error(`Invalid SteamID format: ${steamIdStr}`);
  }

  /** 获取/设置 Account ID */
  get accountId(): number {
    return Number(this._value & BigInt(ACCOUNT_ID_MASK));
  }
  set accountId(value: number) {
    this._value = (this._value & ~BigInt(ACCOUNT_ID_MASK)) | BigInt(value & ACCOUNT_ID_MASK);
  }

  /** 获取/设置 Universe */
  get universe(): EUniverse {
    return Number((this._value >> 32n) & 0xFFn) as EUniverse;
  }
  set universe(value: EUniverse) {
    this._value = (this._value & ~(0xFFn << 32n)) | (BigInt(value) << 32n);
  }

  /** 获取/设置 Account Type */
  get accountType(): EAccountType {
    return Number((this._value >> 40n) & 0x7Fn) as EAccountType;
  }
  set accountType(value: EAccountType) {
    this._value = (this._value & ~(0x7Fn << 40n)) | (BigInt(value) << 40n);
  }

  /** 获取/设置 Instance */
  get instance(): number {
    return Number((this._value >> 48n) & BigInt(ACCOUNT_INSTANCE_MASK));
  }
  set instance(value: number) {
    this._value = (this._value & ~(BigInt(ACCOUNT_INSTANCE_MASK) << 48n)) | (BigInt(value) << 48n);
  }

  /**
   * 转换为 64 位无符号整数
   */
  convertToUInt64(): bigint {
    return this._value;
  }

  /**
   * 转换为 Steam2 格式字符串：STEAM_X:Y:Z
   */
  renderSteam2(): string {
    const universe = this.universe;
    const authServer = this.accountId % 2;
    const accountId = Math.floor(this.accountId / 2);
    return `STEAM_${universe}:${authServer}:${accountId}`;
  }

  /**
   * 转换为 Steam3 格式字符串：[X:Y:Z] 或 [X:Y:Z(W)]
   */
  renderSteam3(): string {
    const typeChar = ACCOUNT_TYPE_CHARS[this.accountType] ?? 'i';
    const universe = this.universe;
    const accountId = this.accountId;
    
    // 对于某些类型，不显示实例
    const hideInstance = this.accountType === EAccountType.Individual || 
                         this.accountType === EAccountType.Clan ||
                         this.accountType === EAccountType.AnonUser;
    
    if (hideInstance) {
      return `[${typeChar}:${universe}:${accountId}]`;
    }
    
    return `[${typeChar}:${universe}:${accountId}:${this.instance}]`;
  }

  /**
   * 获取静态 steamid URL
   */
  getSteamIdURL(): string {
    return `https://steamcommunity.com/profiles/${this.convertToUInt64()}`;
  }

  /**
   * 检查是否为有效的 SteamID
   */
  isValid(): boolean {
    return this.universe !== EUniverse.Invalid && 
           this.accountType !== EAccountType.Invalid &&
           this.accountId !== 0;
  }

  /**
   * 检查是否为个人用户
   */
  isIndividual(): boolean {
    return this.accountType === EAccountType.Individual && this.isValid();
  }

  /**
   * 检查是否为游戏服务器
   */
  isGameServer(): boolean {
    return this.accountType === EAccountType.GameServer && this.isValid();
  }

  /**
   * 检查是否为组/氏族
   */
  isClan(): boolean {
    return this.accountType === EAccountType.Clan && this.isValid();
  }

  /**
   * 转换为字符串
   */
  toString(): string {
    return this.renderSteam3();
  }

  /**
   * 转换为 JSON 序列化格式
   */
  toJSON(): string {
    return this.convertToUInt64().toString();
  }

  /**
   * 比较两个 SteamID 是否相等
   */
  equals(other: SteamID): boolean {
    return this._value === other._value;
  }

  /**
   * 从 Steam2 格式字符串创建 SteamID
   */
  static fromSteam2(steam2Str: string, _universe: EUniverse = EUniverse.Public): SteamID {
    return new SteamID(steam2Str);
  }

  /**
   * 从 Steam3 格式字符串创建 SteamID
   */
  static fromSteam3(steam3Str: string): SteamID {
    return new SteamID(steam3Str);
  }

  /**
   * 从 64 位整数创建 SteamID
   */
  static fromUInt64(value: bigint | string): SteamID {
    return new SteamID(BigInt(value));
  }

  /**
   * 从 Steam 社区 URL 创建 SteamID
   * 支持格式：https://steamcommunity.com/profiles/76561198000000000
   */
  static fromURL(url: string): SteamID | null {
    const match = url.match(/\/profiles\/(\d+)/);
    if (match) {
      return SteamID.fromUInt64(match[1]);
    }
    return null;
  }

  /**
   * 解析任意格式的 SteamID 字符串
   */
  static parse(input: string): SteamID {
    // 尝试 URL
    const fromUrl = SteamID.fromURL(input);
    if (fromUrl) return fromUrl;
    
    // 尝试各种格式
    return new SteamID(input);
  }
}

export default SteamID;
