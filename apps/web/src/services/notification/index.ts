/**
 * 通知服务对外导出
 *
 * 提供：
 * - NotificationService 单例（getNotificationService）
 * - 触发器工厂（createBuiltinTriggers）
 * - 核心类型重导出
 *
 * 使用方式：
 * ```ts
 * import { getNotificationService, createBuiltinTriggers } from '@/services/notification';
 *
 * const svc = getNotificationService();
 * svc.registerTriggers(createBuiltinTriggers({ priceProvider, ... }));
 * await svc.init(userId);
 * ```
 */

import { getNotificationService } from './core';
import { createBuiltinTriggers } from './triggers';

export { getNotificationService, resetNotificationService } from './core';
export type {
  NotificationService,
  NotificationServiceListener,
} from './core';
export { getActiveAdapter, resetActiveAdapter } from './adapters';
export { webAdapter, tauriAdapter } from './adapters';
export { createBuiltinTriggers } from './triggers';
export type { BuiltinTriggerDeps } from './triggers';
export {
  createNotificationHistoryRepository,
  resetNotificationHistoryRepository,
} from './notificationHistoryRepository';
export type { NotificationHistoryRepository } from './notificationHistoryRepository';

// 核心类型重导出（方便消费方一处导入）
export type {
  NotificationAdapter,
  NotificationConfig,
  NotificationItem,
  NotificationMetadata,
  NotificationPermission,
  NotificationPlatform,
  NotificationPriority,
  NotificationTrigger,
  NotificationType,
  PollTrigger,
  EventTrigger,
  TriggerContext,
  TriggerPayload,
  TriggerResult,
} from '@/types/notification';
export { DEFAULT_NOTIFICATION_CONFIG, NOTIFICATION_HISTORY_LIMIT } from '@/types/notification';
