/**
 * Tauri 环境检测工具
 *
 * 提供运行时环境检测能力，判断当前是否运行在 Tauri 桌面应用中。
 * 基于 '__TAURI_INTERNALS__' in window 检测，结果在应用生命周期内不变。
 */

let _isTauri: boolean | null = null;

/**
 * 检测当前是否运行在 Tauri 桌面应用环境中
 *
 * 原理：Tauri 框架会在 window 对象上注入 `__TAURI_INTERNALS__` 属性，
 * 用于前端与 Rust 后端的 IPC 通信。
 *
 * @returns true 表示运行在 Tauri 环境，false 表示运行在浏览器环境
 */
export function isTauri(): boolean {
  if (_isTauri === null) {
    _isTauri = '__TAURI_INTERNALS__' in window;
  }
  return _isTauri;
}

/**
 * 获取 Tauri invoke 函数（动态导入）
 *
 * 在 Tauri 环境下动态导入 @tauri-apps/api/core 的 invoke 方法，
 * 避免在 Web 环境下静态导入导致打包错误。
 *
 * @returns Tauri invoke 函数，或 null（非 Tauri 环境）
 */
/** Tauri invoke 的泛型签名（与 @tauri-apps/api/core 的 invoke 兼容） */
export type TauriInvoke = <T = unknown>(
  cmd: string,
  args?: Record<string, unknown>,
) => Promise<T>;

export async function getTauriInvoke(): Promise<TauriInvoke | null> {
  if (!isTauri()) {
    return null;
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke as TauriInvoke;
  } catch {
    console.warn('[Tauri] Failed to import @tauri-apps/api/core');
    return null;
  }
}
