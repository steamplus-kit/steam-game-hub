/**
 * @tauri-apps/plugin-notification 测试桩模块
 *
 * 仅在 vitest 环境下通过 test.alias 引用，避免测试因缺少真实 Tauri 插件而失败。
 * 生产构建（vite build）不受影响，仍使用真实包。
 */

export async function sendNotification(_options: {
  title: string;
  body: string;
  icon?: string;
}): Promise<void> {
  // no-op：测试环境不实际发送通知
}

export async function isPermissionGranted(): Promise<boolean> {
  return true;
}

export async function requestPermission(): Promise<string> {
  return 'granted';
}
