/**
 * Tauri 适配器
 *
 * 基于 @tauri-apps/plugin-notification 实现桌面原生通知。
 *
 * 依赖说明：
 * - 该插件当前（P1 阶段）尚未集成到 Cargo.toml / capabilities，
 *   因此 send 采用动态导入 + try-catch 降级：插件不可用时静默返回，
 *   不影响应用内通知中心（调度器双通道的另一个通道）。
 * - P4 阶段接入 tauri-plugin-notification 后，本适配器无需改动即可工作。
 * - 桌面端点击跳转（actionUrl）需要 Rust 侧注册 open_steam_url 命令，
 *   通过 invoke 调用 shell 打开；P4 阶段实现。
 */

import { isTauri } from '@/lib/tauri';
import type {
  NotificationAdapter,
  NotificationItem,
  NotificationPermission,
} from '@/types/notification';

/**
 * 通知插件包名（P4 前不安装该依赖）。
 * 必须以 string 变量形式传给动态导入：字面量即使带 @vite-ignore，
 * Vite 8 dev 的 import-analysis 仍会尝试解析并因包不存在而报错；
 * 变量形式则原样保留到运行时，配合下方 try-catch 静默降级。
 */
const NOTIFICATION_PLUGIN_ID: string = '@tauri-apps/plugin-notification';

export const tauriAdapter: NotificationAdapter = {
  name: 'tauri',
  platform: 'tauri',

  isSupported(): boolean {
    return isTauri();
  },

  /**
   * Tauri 通知权限由 capabilities 配置声明式授予，
   * 运行时默认视为已授予。P4 接入插件后可调用 isPermissionGranted 精确判断。
   */
  getPermission(): NotificationPermission {
    return 'granted';
  },

  async requestPermission(): Promise<NotificationPermission> {
    return 'granted';
  },

  async send(item: NotificationItem): Promise<void> {
    try {
      // 动态导入：插件未安装时不会阻断打包，仅运行时降级。
      // specifier 用变量形式，Vite dev/构建均不做静态解析，原样保留到运行时。
      const mod = await import(/* @vite-ignore */ NOTIFICATION_PLUGIN_ID);
      const { sendNotification } = mod as { sendNotification: (opts: { title: string; body: string; icon?: string }) => Promise<void> };
      await sendNotification({
        title: item.title,
        body: item.body,
        // Tauri 通知图标需为本地资源路径或 data URL，远程 URL 需 P4 处理
        icon: undefined,
      });
      // actionUrl 点击跳转：P4 通过 Tauri 事件桥接实现，当前先记录到历史
    } catch (err) {
      // 插件未安装或权限未声明，静默降级（应用内通道仍会记录）
      console.debug('[tauriAdapter] 通知插件不可用，已降级到应用内通道:', err);
    }
  },
};
