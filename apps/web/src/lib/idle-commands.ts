/**
 * 挂卡控制命令封装
 *
 * 所有命令均通过 Tauri invoke 调用 Rust 后端。
 * 非 Tauri 环境下统一抛出明确错误，供上层 Hook 捕获。
 */

import { isTauri } from './tauri.js';
import type {
  IdleResponse,
  BatchIdleResponse,
  IdleStatus,
} from '../types/idle.js';

const NOT_TAURI_ERROR = '此功能仅在桌面应用中可用';

type InvokeFn = <T>(
  cmd: string,
  args?: Record<string, unknown>,
) => Promise<T>;

export interface StartBatchIdleOptions {
  steamId?: string;
  apiKey?: string;
}

/** 缓存的 invoke 函数，避免重复动态导入 */
let cachedInvoke: InvokeFn | null = null;

async function ensureTauriInvoke(): Promise<InvokeFn> {
  if (!isTauri()) {
    throw new Error(NOT_TAURI_ERROR);
  }
  if (cachedInvoke) {
    return cachedInvoke;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  cachedInvoke = invoke as InvokeFn;
  return cachedInvoke;
}

/** 启动单个游戏挂卡 */
export async function startIdle(appid: number): Promise<IdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleResponse>('start_idle', { appid });
}

/** 停止单个游戏挂卡 */
export async function stopIdle(appid: number): Promise<IdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleResponse>('stop_idle', { appid });
}

/** 启动批量挂卡 */
export async function startBatchIdle(
  appids: number[],
  options: StartBatchIdleOptions = {},
): Promise<BatchIdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<BatchIdleResponse>('start_batch_idle', {
    appids,
    ...options,
  });
}

/** 停止所有挂卡任务 */
export async function stopAllIdle(): Promise<IdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleResponse>('stop_all_idle');
}

/** 暂停批量挂卡调度（需 Rust 端实现 `pause_batch_idle`） */
export async function pauseBatchIdle(): Promise<IdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleResponse>('pause_batch_idle');
}

/** 恢复批量挂卡调度（需 Rust 端实现 `resume_batch_idle`） */
export async function resumeBatchIdle(): Promise<IdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleResponse>('resume_batch_idle');
}

/** 取消批量挂卡调度（需 Rust 端实现 `cancel_batch_idle`） */
export async function cancelBatchIdle(): Promise<IdleResponse> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleResponse>('cancel_batch_idle');
}

/** 获取调度引擎当前状态（需 Rust 端实现 `get_idle_status`） */
export async function getIdleStatus(): Promise<IdleStatus> {
  const invoke = await ensureTauriInvoke();
  return invoke<IdleStatus>('get_idle_status');
}
