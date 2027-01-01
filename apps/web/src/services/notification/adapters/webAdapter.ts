/**
 * Web 适配器
 *
 * 基于浏览器 Notifications API（window.Notification）实现。
 * 权限未授予时 send 静默返回，调度器的应用内通道仍会记录历史。
 * 点击通知唤起窗口并跳转 actionUrl（支持 steam:// 协议）。
 */

import type {
  NotificationAdapter,
  NotificationItem,
  NotificationPermission,
} from '@/types/notification';

function toPermission(p: NotificationPermission | string): NotificationPermission {
  if (p === 'granted' || p === 'denied') return p;
  return 'default';
}

export const webAdapter: NotificationAdapter = {
  name: 'web',
  platform: 'web',

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  },

  getPermission(): NotificationPermission {
    if (!this.isSupported()) return 'denied';
    return toPermission(Notification.permission);
  },

  async requestPermission(): Promise<NotificationPermission> {
    if (!this.isSupported()) return 'denied';
    try {
      const result = await Notification.requestPermission();
      return toPermission(result);
    } catch {
      return 'denied';
    }
  },

  async send(item: NotificationItem): Promise<void> {
    if (!this.isSupported()) return;
    if (Notification.permission !== 'granted') return;

    const n = new Notification(item.title, {
      body: item.body,
      icon: item.icon,
      // tag 让同一 scopeKey 的通知自动覆盖，避免堆积
      tag: item.scopeKey ?? item.type,
    });

    n.onclick = () => {
      window.focus();
      if (item.actionUrl) {
        // 浏览器会处理 steam:// 等协议，唤起外部应用
        window.location.href = item.actionUrl!;
      }
      n.close();
    };

    // 自动关闭（部分浏览器不会自动消失）
    setTimeout(() => n.close(), 8000);
  },
};
