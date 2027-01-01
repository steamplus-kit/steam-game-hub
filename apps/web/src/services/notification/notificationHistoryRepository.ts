/**
 * 通知历史持久化仓库（双形态）
 *
 * 职责：为 NotificationService 提供通知历史的持久化能力。
 * - Tauri 形态：通过 invoke 调用 Rust 端命令，写入 SQLite notification_history 表
 * - Web 形态：内存兜底（Web 端不展示通知历史 UI，无需持久化）
 *
 * 设计参考 ConfigStorage 的双形态模式：统一接口 + 工厂函数按环境选择实现。
 *
 * 数据转换：
 * - 前端 NotificationItem（camelCase） ↔ Rust InsertNotification / NotificationRecord（snake_case）
 * - metadata 字段：前端对象 ↔ Rust JSON 字符串
 */

import { isTauri, getTauriInvoke } from '@/lib/tauri';
import { getActivePlatformContext } from '@/store/persist';
import type {
  NotificationItem,
  NotificationMetadata,
  NotificationPriority,
  NotificationType,
} from '@/types/notification';
import { NOTIFICATION_HISTORY_LIMIT } from '@/types/notification';

// ============================================================
// Rust 端数据类型（与 notification_ops.rs 对应）
// ============================================================

/** Rust InsertNotification 的 JSON 形态（snake_case） */
interface InsertNotificationRaw {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  icon: string | null;
  action_url: string | null;
  action_label: string | null;
  priority: string;
  scope_key: string | null;
  created_at: string;
  metadata: string | null;
}

/** Rust NotificationRecord 的 JSON 形态（snake_case，platform/user_id 被 skip_serializing） */
interface NotificationRecordRaw {
  id: string;
  type: string;
  title: string;
  body: string;
  icon: string | null;
  action_url: string | null;
  action_label: string | null;
  priority: string;
  scope_key: string | null;
  created_at: string;
  read: boolean;
  metadata: string | null;
}

// ============================================================
// 转换工具
// ============================================================

/** NotificationItem → InsertNotificationRaw（写入时用） */
function toItemRaw(item: NotificationItem): InsertNotificationRaw {
  return {
    id: item.id,
    notification_type: item.type,
    title: item.title,
    body: item.body,
    icon: item.icon ?? null,
    action_url: item.actionUrl ?? null,
    action_label: item.actionLabel ?? null,
    priority: item.priority,
    scope_key: item.scopeKey ?? null,
    created_at: item.createdAt,
    metadata: item.metadata ? JSON.stringify(item.metadata) : null,
  };
}

/** NotificationRecordRaw → NotificationItem（读取时用） */
function fromRecordRaw(raw: NotificationRecordRaw): NotificationItem {
  let metadata: NotificationMetadata | undefined;
  if (raw.metadata) {
    try {
      metadata = JSON.parse(raw.metadata) as NotificationMetadata;
    } catch {
      // metadata 解析失败时不阻断渲染
    }
  }
  return {
    id: raw.id,
    type: raw.type as NotificationType,
    title: raw.title,
    body: raw.body,
    icon: raw.icon ?? undefined,
    actionUrl: raw.action_url ?? undefined,
    actionLabel: raw.action_label ?? undefined,
    priority: raw.priority as NotificationPriority,
    scopeKey: raw.scope_key ?? undefined,
    createdAt: raw.created_at,
    read: raw.read,
    metadata,
  };
}

// ============================================================
// 仓库接口
// ============================================================

/** 通知历史持久化接口 */
export interface NotificationHistoryRepository {
  /** 插入一条通知 */
  insert(item: NotificationItem): Promise<void>;
  /** 查询历史（按创建时间倒序） */
  list(limit?: number): Promise<NotificationItem[]>;
  /** 查询未读通知 */
  listUnread(): Promise<NotificationItem[]>;
  /** 统计未读数 */
  countUnread(): Promise<number>;
  /** 标记单条已读 */
  markRead(id: string): Promise<void>;
  /** 全部标记已读 */
  markAllRead(): Promise<void>;
  /** 删除单条 */
  delete(id: string): Promise<void>;
  /** 清空全部 */
  clearAll(): Promise<void>;
  /** 清理超出上限的旧通知 */
  trim(limit: number): Promise<void>;
}

// ============================================================
// Tauri 实现（SQLite via invoke）
// ============================================================

class TauriNotificationHistoryRepository implements NotificationHistoryRepository {
  /** 获取当前租户上下文，无上下文时返回 null */
  private getTenant(): { platform: string; userId: string } | null {
    const ctx = getActivePlatformContext();
    if (!ctx) return null;
    return { platform: ctx.platform, userId: ctx.userId };
  }

  async insert(item: NotificationItem): Promise<void> {
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    const tenant = this.getTenant();
    if (!tenant) return;
    await invoke('insert_notification', {
      platform: tenant.platform,
      userId: tenant.userId,
      notification: toItemRaw(item),
    });
  }

  async list(limit?: number): Promise<NotificationItem[]> {
    const invoke = await getTauriInvoke();
    if (!invoke) return [];
    const tenant = this.getTenant();
    if (!tenant) return [];
    const records = await invoke<NotificationRecordRaw[]>('list_notifications', {
      platform: tenant.platform,
      userId: tenant.userId,
      limit: limit ?? null,
    });
    return records.map(fromRecordRaw);
  }

  async listUnread(): Promise<NotificationItem[]> {
    const invoke = await getTauriInvoke();
    if (!invoke) return [];
    const tenant = this.getTenant();
    if (!tenant) return [];
    const records = await invoke<NotificationRecordRaw[]>('list_unread_notifications', {
      platform: tenant.platform,
      userId: tenant.userId,
    });
    return records.map(fromRecordRaw);
  }

  async countUnread(): Promise<number> {
    const invoke = await getTauriInvoke();
    if (!invoke) return 0;
    const tenant = this.getTenant();
    if (!tenant) return 0;
    const count = await invoke<number>('count_unread_notifications', {
      platform: tenant.platform,
      userId: tenant.userId,
    });
    return count;
  }

  async markRead(id: string): Promise<void> {
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    const tenant = this.getTenant();
    if (!tenant) return;
    await invoke('mark_notification_read', {
      platform: tenant.platform,
      userId: tenant.userId,
      id,
    });
  }

  async markAllRead(): Promise<void> {
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    const tenant = this.getTenant();
    if (!tenant) return;
    await invoke('mark_all_notifications_read', {
      platform: tenant.platform,
      userId: tenant.userId,
    });
  }

  async delete(id: string): Promise<void> {
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    const tenant = this.getTenant();
    if (!tenant) return;
    await invoke('delete_notification', {
      platform: tenant.platform,
      userId: tenant.userId,
      id,
    });
  }

  async clearAll(): Promise<void> {
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    const tenant = this.getTenant();
    if (!tenant) return;
    await invoke('clear_all_notifications', {
      platform: tenant.platform,
      userId: tenant.userId,
    });
  }

  async trim(limit: number): Promise<void> {
    const invoke = await getTauriInvoke();
    if (!invoke) return;
    const tenant = this.getTenant();
    if (!tenant) return;
    await invoke('trim_notifications', {
      platform: tenant.platform,
      userId: tenant.userId,
      limit,
    });
  }
}

// ============================================================
// 内存实现（Web 兜底）
// ============================================================

/**
 * 内存仓库：仅当前会话有效，不做持久化。
 *
 * Web 端不展示通知历史 UI，内存数组仅用于 service 内部去重与 listener 回调。
 * 容量与 SQLite 侧对齐（NOTIFICATION_HISTORY_LIMIT）。
 */
class MemoryNotificationHistoryRepository implements NotificationHistoryRepository {
  private items: NotificationItem[] = [];

  async insert(item: NotificationItem): Promise<void> {
    this.items.unshift(item);
    if (this.items.length > NOTIFICATION_HISTORY_LIMIT) {
      this.items.length = NOTIFICATION_HISTORY_LIMIT;
    }
  }

  async list(limit?: number): Promise<NotificationItem[]> {
    const arr = [...this.items];
    return limit ? arr.slice(0, limit) : arr;
  }

  async listUnread(): Promise<NotificationItem[]> {
    return this.items.filter((i) => !i.read);
  }

  async countUnread(): Promise<number> {
    return this.items.filter((i) => !i.read).length;
  }

  async markRead(id: string): Promise<void> {
    const item = this.items.find((i) => i.id === id);
    if (item) item.read = true;
  }

  async markAllRead(): Promise<void> {
    for (const item of this.items) item.read = true;
  }

  async delete(id: string): Promise<void> {
    this.items = this.items.filter((i) => i.id !== id);
  }

  async clearAll(): Promise<void> {
    this.items = [];
  }

  async trim(limit: number): Promise<void> {
    if (this.items.length > limit) {
      this.items.length = limit;
    }
  }
}

// ============================================================
// 工厂函数
// ============================================================

let _repository: NotificationHistoryRepository | null = null;

/**
 * 创建通知历史仓库实例
 *
 * 根据运行环境自动选择：
 * - Tauri 环境：TauriNotificationHistoryRepository（SQLite 持久化）
 * - 浏览器环境：MemoryNotificationHistoryRepository（内存兜底）
 */
export function createNotificationHistoryRepository(): NotificationHistoryRepository {
  if (_repository) return _repository;
  _repository = isTauri()
    ? new TauriNotificationHistoryRepository()
    : new MemoryNotificationHistoryRepository();
  return _repository;
}

/** 重置仓库实例（仅测试用） */
export function resetNotificationHistoryRepository(): void {
  _repository = null;
}
