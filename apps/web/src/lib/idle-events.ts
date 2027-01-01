/**
 * 挂卡进度事件监听封装
 *
 * 对 Tauri `listen` API 进行类型安全包装，非 Tauri 环境下返回 no-op。
 */

import { isTauri } from './tauri.js';
import type {
  IdleProgressPayload,
  IdleCompletedPayload,
  IdleErrorPayload,
  UnlistenFn,
} from '../types/idle.js';

/** 进度推送事件名 */
export const IDLE_PROGRESS_EVENT = 'idle:progress';

/** 单个/全部完成事件名 */
export const IDLE_COMPLETED_EVENT = 'idle:completed';

/** 错误事件名 */
export const IDLE_ERROR_EVENT = 'idle:error';

type ListenFn = <T>(
  event: string,
  handler: (event: { payload: T }) => void,
) => Promise<UnlistenFn>;

async function ensureTauriListen(): Promise<ListenFn> {
  if (!isTauri()) {
    // 返回一个始终解析为 no-op 的 listen 占位符
    return async () => () => {};
  }
  const { listen } = await import('@tauri-apps/api/event');
  return listen as ListenFn;
}

/** 监听挂卡进度事件 */
export async function onIdleProgress(
  callback: (payload: IdleProgressPayload) => void,
): Promise<UnlistenFn> {
  const listen = await ensureTauriListen();
  return listen<IdleProgressPayload>(IDLE_PROGRESS_EVENT, (event) =>
    callback(event.payload),
  );
}

/** 监听挂卡完成事件 */
export async function onIdleCompleted(
  callback: (payload: IdleCompletedPayload) => void,
): Promise<UnlistenFn> {
  const listen = await ensureTauriListen();
  return listen<IdleCompletedPayload>(IDLE_COMPLETED_EVENT, (event) =>
    callback(event.payload),
  );
}

/** 监听挂卡错误事件 */
export async function onIdleError(
  callback: (payload: IdleErrorPayload) => void,
): Promise<UnlistenFn> {
  const listen = await ensureTauriListen();
  return listen<IdleErrorPayload>(IDLE_ERROR_EVENT, (event) =>
    callback(event.payload),
  );
}
