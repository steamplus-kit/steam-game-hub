/**
 * 适配器选择器
 *
 * 按 Tauri > Web 优先级降级选择当前运行环境的最佳适配器。
 * 首次调用后缓存单例，后续复用。选择逻辑与项目 api-transport.ts 一致。
 */

import type { NotificationAdapter } from '@/types/notification';
import { tauriAdapter } from './tauriAdapter';
import { webAdapter } from './webAdapter';

let activeAdapter: NotificationAdapter | null = null;

/**
 * 获取当前环境的活跃通知适配器
 *
 * 优先级：Tauri 桌面端 > Web 浏览器
 * Tauri 环境下若插件未集成，send 会内部降级，不影响选择结果。
 */
export function getActiveAdapter(): NotificationAdapter {
  if (activeAdapter) return activeAdapter;
  activeAdapter = tauriAdapter.isSupported() ? tauriAdapter : webAdapter;
  return activeAdapter;
}

/** 重置缓存的适配器（仅测试用） */
export function resetActiveAdapter(): void {
  activeAdapter = null;
}

export { webAdapter, tauriAdapter };
