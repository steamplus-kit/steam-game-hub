/**
 * @steam/steam-client
 *
 * Steam CM Protocol 客户端封装，基于 node-steam-user。
 *
 * 主要功能：
 * - 通过 Steam 客户端协议登录
 * - 模拟游戏运行（挂时长/挂卡）
 * - 挂卡农场队列管理
 * - PICS / Depot / Manifest 信息访问
 */

export { SteamClient } from './SteamClient.js';
export type { SteamClientConfig } from './SteamClient.js';

export { LoginManager } from './auth/LoginManager.js';
export type { LoginManagerConfig } from './auth/LoginManager.js';

export { GameSimulator, CardFarmer } from './gaming/index.js';
export type { GameSimulatorConfig, CardFarmerCallbacks } from './gaming/index.js';

export { PICSClient } from './pics/PICSClient.js';
export type { PICSClientOptions } from './pics/PICSClient.js';

export type {
  SteamCredentials,
  SteamClientOptions,
  SteamConnectionStatus,
  LoginResult,
  GameSimulationState,
  CardDropStatus,
  FarmableGame,
  CardFarmConfig,
  CardFarmState,
  ProductInfo,
  PackageInfo,
  PICSProductInfo,
  SteamClientEvents,
  SteamClientEventListener,
} from './types/index.js';
