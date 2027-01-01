/**
 * Steam CM Protocol 客户端服务（前端层）
 *
 * 通过 Tauri IPC 调用 Rust 后端封装的 SteamClient sidecar。
 * 该服务不直接依赖 node-steam-user，因此可以在浏览器环境中类型安全地导入，
 * 但实际调用仅在 Tauri 桌面应用中可用。
 *
 * 对应后端命令：
 * - steam_cm_login
 * - steam_cm_logout
 * - steam_cm_simulate_games
 * - steam_cm_stop_games
 * - steam_cm_start_farming
 * - steam_cm_stop_farming
 * - steam_cm_get_status
 */

import { getTauriInvoke } from '../lib/tauri';
import type {
  SteamCredentials,
  SteamConnectionStatus,
  CardFarmConfig,
  CardFarmState,
  FarmableGame,
} from '@steam/steam-client/types';

const NOT_TAURI_ERROR = 'Steam CM Protocol 功能仅在 Tauri 桌面应用中可用';

/** Steam CM Client 配置 */
export interface SteamCMClientConfig {
  credentials: SteamCredentials;
  /** 数据目录（可选） */
  dataDirectory?: string;
  /** 是否自动重连 */
  autoRelogin?: boolean;
}

/** Steam CM Client 状态 */
export interface SteamCMStatus {
  status: SteamConnectionStatus;
  steamId: string | null;
  accountName: string | null;
  activeAppIds: number[];
  farmState: CardFarmState | null;
  error: string | null;
}

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function ensureTauriInvoke(): Promise<InvokeFn> {
  const invoke = await getTauriInvoke();
  if (!invoke) {
    throw new Error(NOT_TAURI_ERROR);
  }
  return invoke as InvokeFn;
}

/**
 * 登录 Steam CM Protocol
 */
export async function steamCMLogin(config: SteamCMClientConfig): Promise<{
  success: boolean;
  steamId?: string;
  error?: string;
}> {
  const invoke = await ensureTauriInvoke();
  return invoke('steam_cm_login', { config });
}

/**
 * 登出 Steam CM Protocol
 */
export async function steamCMLogout(): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_logout');
}

/**
 * 模拟运行游戏
 */
export async function steamCMSimulateGames(
  appids: number[],
  names?: Record<number, string>
): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_simulate_games', { appids, names });
}

/**
 * 停止指定游戏的模拟运行
 */
export async function steamCMStopGames(appids?: number[]): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_stop_games', { appids });
}

/**
 * 开始挂卡农场
 */
export async function steamCMStartFarming(
  queue: FarmableGame[],
  config?: CardFarmConfig
): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_start_farming', { queue, config });
}

/**
 * 停止挂卡农场
 */
export async function steamCMStopFarming(): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_stop_farming');
}

/**
 * 暂停挂卡农场
 */
export async function steamCMPauseFarming(): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_pause_farming');
}

/**
 * 恢复挂卡农场
 */
export async function steamCMResumeFarming(): Promise<void> {
  const invoke = await ensureTauriInvoke();
  await invoke('steam_cm_resume_farming');
}

/**
 * 获取当前状态
 */
export async function steamCMGetStatus(): Promise<SteamCMStatus> {
  const invoke = await ensureTauriInvoke();
  return invoke('steam_cm_get_status');
}

/**
 * 批量查询 PICS/Depot 信息
 */
export async function steamCMGetProductInfo(
  appids: number[]
): Promise<Record<number, Record<string, unknown>>> {
  const invoke = await ensureTauriInvoke();
  return invoke('steam_cm_get_product_info', { appids });
}
