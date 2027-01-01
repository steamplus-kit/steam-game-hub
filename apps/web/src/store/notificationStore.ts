/**
 * 通知服务 Zustand Store
 *
 * 作为 NotificationService 单例的 React 镜像层：
 * - 启动时通过 addListener 把 service 的 config/history 状态同步到内存
 * - UI 通过 store action 读写配置，store 内部委托 service 持久化
 * - 保证「UI 改 → store 更新 → service 持久化」单向数据流
 *
 * 与项目其他 store（settingsStore 等）一致：内存状态为权威源，
 * service 负责持久化与触发器调度。
 */

import { create } from 'zustand';
import {
  getNotificationService,
  type NotificationService,
} from '../services/notification/core';
import type {
  NotificationConfig,
  NotificationItem,
  NotificationPermission,
  NotificationType,
} from '@/types/notification';
import { DEFAULT_NOTIFICATION_CONFIG } from '@/types/notification';

export interface NotificationStoreState {
  /** 当前配置（镜像 service） */
  config: NotificationConfig;
  /** 通知历史（镜像 service，最新在前） */
  history: NotificationItem[];
  /** 是否已初始化（触发器已启动） */
  initialized: boolean;
  /** 未读数 */
  unreadCount: number;

  /** 初始化服务（加载配置 + 启动触发器），应在登录态就绪后调用 */
  init: (activeUserId?: string) => Promise<void>;
  /** 销毁服务（登出时调用） */
  destroy: () => void;
  /** 切换总开关 */
  setEnabled: (enabled: boolean) => Promise<void>;
  /** 切换单个通知类型开关 */
  setTypeEnabled: (type: NotificationType, enabled: boolean) => Promise<void>;
  /** 更新配置（浅合并） */
  updateConfig: (partial: Partial<NotificationConfig>) => Promise<void>;
  /** 请求通知权限 */
  requestPermission: () => Promise<NotificationPermission>;
  /** 标记单条已读 */
  markRead: (id: string) => void;
  /** 全部标记已读 */
  markAllRead: () => void;
  /** 删除单条通知 */
  deleteNotification: (id: string) => void;
  /** 清空历史 */
  clearHistory: () => void;
  /** 手动发送一条通知（供调试/系统通知使用） */
  send: (payload: {
    type: NotificationType;
    title: string;
    body: string;
    priority?: import('@/types/notification').NotificationPriority;
    scopeKey?: string;
    actionUrl?: string;
    icon?: string;
    metadata?: import('@/types/notification').NotificationMetadata;
  }) => Promise<void>;
}

let _service: NotificationService | null = null;
let _unlisten: (() => void) | null = null;

/** 获取 service 单例并挂载 listener 同步到 store */
function ensureService(): NotificationService {
  if (!_service) {
    _service = getNotificationService();
    // 挂载 listener：service 状态变更 → 同步到 store 内存
    _unlisten = _service.addListener({
      onConfigChange: (config) => {
        useNotificationStore.setState({ config });
      },
      onHistoryChange: (history) => {
        useNotificationStore.setState({
          history: [...history],
          unreadCount: history.filter((i) => !i.read).length,
        });
      },
    });
  }
  return _service;
}

export const useNotificationStore = create<NotificationStoreState>((set, _get) => ({
  config: { ...DEFAULT_NOTIFICATION_CONFIG },
  history: [],
  initialized: false,
  unreadCount: 0,

  init: async (activeUserId) => {
    const svc = ensureService();
    await svc.init(activeUserId);

    // 迁移旧的 ui.lowPriceAlert 设置到通知配置（仅执行一次）
    try {
      const { useSettingsStore } = await import('./settingsStore');
      const oldLowPriceAlert = useSettingsStore.getState().settings.ui.lowPriceAlert;
      await svc.migrateFromLowPriceAlert(oldLowPriceAlert);
    } catch {
      // 迁移失败不阻断初始化
    }

    // init 内部 loadConfig 会触发 onConfigChange listener，自动同步 store
    set({
      initialized: true,
      config: svc.getConfig(),
      history: [...svc.getHistory()],
      unreadCount: svc.unreadCount(),
    });
  },

  destroy: () => {
    const svc = _service;
    if (svc) {
      svc.destroy();
    }
    set({ initialized: false });
  },

  setEnabled: async (enabled) => {
    const svc = ensureService();
    await svc.setEnabled(enabled);
  },

  setTypeEnabled: async (type, enabled) => {
    const svc = ensureService();
    await svc.setTypeEnabled(type, enabled);
  },

  updateConfig: async (partial) => {
    const svc = ensureService();
    await svc.updateConfig(partial);
  },

  requestPermission: async () => {
    const svc = ensureService();
    return svc.requestPermission();
  },

  markRead: (id) => {
    const svc = ensureService();
    svc.markRead(id);
    set({
      history: [...svc.getHistory()],
      unreadCount: svc.unreadCount(),
    });
  },

  markAllRead: () => {
    const svc = ensureService();
    svc.markAllRead();
    set({
      history: [...svc.getHistory()],
      unreadCount: svc.unreadCount(),
    });
  },

  deleteNotification: (id) => {
    const svc = ensureService();
    svc.deleteNotification(id);
    set({
      history: [...svc.getHistory()],
      unreadCount: svc.unreadCount(),
    });
  },

  clearHistory: () => {
    const svc = ensureService();
    svc.clearHistory();
    set({ history: [], unreadCount: 0 });
  },

  send: async (payload) => {
    const svc = ensureService();
    await svc.send({
      type: payload.type,
      title: payload.title,
      body: payload.body,
      priority: payload.priority ?? 'normal',
      scopeKey: payload.scopeKey,
      actionUrl: payload.actionUrl,
      icon: payload.icon,
      metadata: payload.metadata,
    });
  },
}));

/**
 * 重置 store 与 service（仅测试用）
 */
export function resetNotificationStore(): void {
  if (_unlisten) {
    _unlisten();
    _unlisten = null;
  }
  _service = null;
  useNotificationStore.setState({
    config: { ...DEFAULT_NOTIFICATION_CONFIG },
    history: [],
    initialized: false,
    unreadCount: 0,
  });
}
