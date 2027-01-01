/**
 * 通知服务核心逻辑单元测试
 *
 * 聚焦纯逻辑验证，不依赖浏览器/Tauri 环境：
 * - 静默时段判断（含跨午夜）
 * - 配置合并（新增字段缺失时回退默认）
 * - 调度器过滤链：总开关 → 类型开关 → 静默时段 → 去重
 * - 去重键生成与当日去重
 * - 历史上限淘汰
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  NotificationService,
  isInQuietHours,
} from '../core';
import type {
  NotificationAdapter,
  NotificationConfig,
  NotificationItem,
  NotificationPermission,
} from '@/types/notification';
import { DEFAULT_NOTIFICATION_CONFIG, NOTIFICATION_HISTORY_LIMIT } from '@/types/notification';

// ============================================================
// Mock 适配器：记录所有 send 调用，便于断言
// ============================================================

function createMockAdapter(): NotificationAdapter & { sent: NotificationItem[] } {
  const sent: NotificationItem[] = [];
  return {
    name: 'mock',
    platform: 'web',
    isSupported: () => true,
    getPermission: () => 'granted' as NotificationPermission,
    requestPermission: async () => 'granted' as NotificationPermission,
    send: async (item: NotificationItem) => {
      sent.push(item);
    },
    sent,
  };
}

// ============================================================
// 静默时段测试
// ============================================================

describe('isInQuietHours', () => {
  it('同日时段：14:00 在 09:00-18:00 内为静默', () => {
    const now = new Date('2026-07-21T14:00:00');
    expect(isInQuietHours(now, { start: '09:00', end: '18:00' })).toBe(true);
  });

  it('同日时段：20:00 在 09:00-18:00 外非静默', () => {
    const now = new Date('2026-07-21T20:00:00');
    expect(isInQuietHours(now, { start: '09:00', end: '18:00' })).toBe(false);
  });

  it('跨午夜时段：23:30 在 23:00-08:00 内为静默', () => {
    const now = new Date('2026-07-21T23:30:00');
    expect(isInQuietHours(now, { start: '23:00', end: '08:00' })).toBe(true);
  });

  it('跨午夜时段：03:00 在 23:00-08:00 内为静默', () => {
    const now = new Date('2026-07-21T03:00:00');
    expect(isInQuietHours(now, { start: '23:00', end: '08:00' })).toBe(true);
  });

  it('跨午夜时段：10:00 在 23:00-08:00 外非静默', () => {
    const now = new Date('2026-07-21T10:00:00');
    expect(isInQuietHours(now, { start: '23:00', end: '08:00' })).toBe(false);
  });

  it('起止相同视为无静默', () => {
    const now = new Date('2026-07-21T12:00:00');
    expect(isInQuietHours(now, { start: '00:00', end: '00:00' })).toBe(false);
  });

  it('非法格式视为无静默', () => {
    const now = new Date('2026-07-21T12:00:00');
    expect(isInQuietHours(now, { start: 'invalid', end: '08:00' })).toBe(false);
  });
});

// ============================================================
// 调度器过滤链测试
// ============================================================

describe('NotificationService 过滤链', () => {
  let service: NotificationService;
  let mockAdapter: NotificationAdapter & { sent: NotificationItem[] };

  beforeEach(async () => {
    mockAdapter = createMockAdapter();
    // 通过构造参数注入 mock adapter 与内存 storage，避免依赖浏览器/Tauri/IndexedDB
    const memoryStore = new Map<string, unknown>();
    service = new NotificationService({
      adapter: mockAdapter,
      storage: {
        get: async <T>(key: string): Promise<T | undefined> => memoryStore.get(key) as T | undefined,
        set: async <T>(key: string, value: T): Promise<void> => {
          memoryStore.set(key, value);
        },
        delete: async (key: string): Promise<void> => {
          memoryStore.delete(key);
        },
      },
    });
    await service.loadConfig();
  });

  it('总开关关闭时不发送', async () => {
    await service.setEnabled(false);
    await service.send({
      type: 'price-drop',
      title: 'test',
      body: 'body',
      priority: 'normal',
    });
    expect(mockAdapter.sent.length).toBe(0);
  });

  it('类型开关关闭时不发送该类型', async () => {
    await service.setEnabled(true);
    await service.setTypeEnabled('friend-playing', false);
    await service.send({
      type: 'friend-playing',
      title: 'test',
      body: 'body',
      priority: 'normal',
    });
    expect(mockAdapter.sent.length).toBe(0);
  });

  it('通过过滤链时发送并写入历史', async () => {
    await service.setEnabled(true);
    await service.setTypeEnabled('price-drop', true);
    const item = await service.send({
      type: 'price-drop',
      title: '降价通知',
      body: '¥30',
      priority: 'high',
      scopeKey: 'appId:730',
    });
    expect(item).not.toBeNull();
    expect(mockAdapter.sent.length).toBe(1);
    expect(service.getHistory().length).toBe(1);
    expect(service.unreadCount()).toBe(1);
  });

  it('当日同 scopeKey 去重：第二次不发送', async () => {
    await service.setEnabled(true);
    const payload = {
      type: 'price-drop' as const,
      title: '降价',
      body: '¥30',
      priority: 'high' as const,
      scopeKey: 'appId:730',
    };
    const first = await service.send(payload);
    const second = await service.send(payload);
    expect(first).not.toBeNull();
    expect(second).toBeNull(); // 去重
    expect(mockAdapter.sent.length).toBe(1);
    expect(service.getHistory().length).toBe(1); // 去重的也不写入历史
  });

  it('不同 scopeKey 不去重', async () => {
    await service.setEnabled(true);
    await service.send({
      type: 'price-drop',
      title: '游戏A降价',
      body: '¥30',
      priority: 'high',
      scopeKey: 'appId:730',
    });
    await service.send({
      type: 'price-drop',
      title: '游戏B降价',
      body: '¥50',
      priority: 'high',
      scopeKey: 'appId:440',
    });
    expect(mockAdapter.sent.length).toBe(2);
    expect(service.getHistory().length).toBe(2);
  });

  it('静默时段 low/normal 跳过 OS 弹窗但仍记录历史', async () => {
    await service.setEnabled(true);
    // 设置静默时段覆盖当前时间
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    await service.updateConfig({
      quietHours: { start: '00:00', end: '23:59' },
    });
    void hh; void mm;

    await service.send({
      type: 'price-drop',
      title: '普通通知',
      body: 'body',
      priority: 'normal',
      scopeKey: 'appId:normal-test',
    });
    // OS 弹窗被跳过
    expect(mockAdapter.sent.length).toBe(0);
    // 但历史记录了
    expect(service.getHistory().length).toBe(1);
  });

  it('静默时段 high/urgent 仍弹 OS 通知', async () => {
    await service.setEnabled(true);
    await service.updateConfig({
      quietHours: { start: '00:00', end: '23:59' },
    });
    await service.send({
      type: 'price-drop',
      title: '紧急通知',
      body: 'body',
      priority: 'urgent',
      scopeKey: 'appId:urgent-test',
    });
    expect(mockAdapter.sent.length).toBe(1);
  });

  it('标记已读减少未读数', async () => {
    await service.setEnabled(true);
    const item = await service.send({
      type: 'system',
      title: '系统通知',
      body: 'body',
      priority: 'normal',
      scopeKey: 'sys:1',
    });
    expect(service.unreadCount()).toBe(1);
    if (item) {
      service.markRead(item.id);
      expect(service.unreadCount()).toBe(0);
    }
  });

  it('历史上限淘汰最旧', async () => {
    await service.setEnabled(true);
    // 超出上限
    const count = NOTIFICATION_HISTORY_LIMIT + 10;
    for (let i = 0; i < count; i++) {
      await service.send({
        type: 'system',
        title: `通知 ${i}`,
        body: 'body',
        priority: 'normal',
        scopeKey: `sys:limit-${i}`,
      });
    }
    expect(service.getHistory().length).toBe(NOTIFICATION_HISTORY_LIMIT);
  });

  it('清空历史', async () => {
    await service.setEnabled(true);
    await service.send({
      type: 'system',
      title: '通知',
      body: 'body',
      priority: 'normal',
      scopeKey: 'sys:clear-1',
    });
    expect(service.getHistory().length).toBe(1);
    service.clearHistory();
    expect(service.getHistory().length).toBe(0);
    expect(service.unreadCount()).toBe(0);
  });
});

// ============================================================
// 配置合并测试
// ============================================================

describe('配置合并', () => {
  it('默认配置结构完整', () => {
    const config = DEFAULT_NOTIFICATION_CONFIG;
    expect(config.enabled).toBe(false);
    expect(config.typeEnabled['price-drop']).toBe(true);
    expect(config.typeEnabled['friend-playing']).toBe(false);
    expect(config.priceDrop.minDiscountPercent).toBe(20);
    expect(config.cardDrop.notifyPerCard).toBe(false);
  });

  it('配置对象可被 JSON 序列化往返', () => {
    const config: NotificationConfig = {
      ...DEFAULT_NOTIFICATION_CONFIG,
      enabled: true,
      priceDrop: { minDiscountPercent: 30, onlyWishlist: false },
    };
    const json = JSON.stringify(config);
    const parsed = JSON.parse(json) as NotificationConfig;
    expect(parsed.enabled).toBe(true);
    expect(parsed.priceDrop.minDiscountPercent).toBe(30);
    expect(parsed.priceDrop.onlyWishlist).toBe(false);
  });
});
