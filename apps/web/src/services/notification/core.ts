/**
 * 通知服务调度器核心
 *
 * 职责：
 * 1. 管理配置（加载/保存/更新），接入项目既有 ConfigStorage 双形态存储
 * 2. 管理通知历史（内存为权威源 + repository 持久化到 SQLite/内存）
 * 3. 注册与管理触发器（轮询型定时器 + 事件型订阅生命周期）
 * 4. 发送通知的四道过滤链：总开关 → 类型开关 → 静默时段 → 去重
 * 5. 双通道分发：OS 适配器弹窗 + 应用内历史（通过 listener 回调镜像给 store）
 *
 * 设计参考 nice-today-web-2.0 的 NotificationService，关键差异：
 * - 触发器支持 poll/event 双类型
 * - 去重键从 type 细化为 type:scopeKey
 * - 配置存储从 localStorage 改为 ConfigStorage（IndexedDB / Tauri Store）
 * - 历史持久化通过 NotificationHistoryRepository（Tauri→SQLite / Web→内存）
 * - 新增 listener 机制，把配置/历史变更镜像给 Zustand store
 */

import { createConfigStorage, type ConfigStorage } from '@/lib/config-storage';
import {
  getActivePlatformContext,
  platformSettingKey,
} from '@/store/persist';
import { getActiveAdapter } from './adapters';
import {
  createNotificationHistoryRepository,
  type NotificationHistoryRepository,
} from './notificationHistoryRepository';
import type {
  NotificationAdapter,
  NotificationConfig,
  NotificationItem,
  NotificationTrigger,
  NotificationType,
  PollTrigger,
  EventTrigger,
  TriggerContext,
  TriggerPayload,
  NotificationPermission,
} from '@/types/notification';
import {
  DEFAULT_NOTIFICATION_CONFIG,
  NOTIFICATION_HISTORY_LIMIT,
  NOTIFICATION_STORAGE_KEYS,
} from '@/types/notification';

// ============================================================
// 静默时段工具（支持跨午夜，如 23:00-08:00）
// ============================================================

/** 将 "HH:MM" 转为当日分钟数 */
function parseTimeToMinutes(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/**
 * 判断给定时间是否处于静默时段
 *
 * 跨午夜逻辑：若 start > end（如 23:00-08:00），
 * 则 minutes >= start 或 minutes < end 时为静默。
 */
export function isInQuietHours(
  now: Date,
  quietHours: { start: string; end: string },
): boolean {
  const startMin = parseTimeToMinutes(quietHours.start);
  const endMin = parseTimeToMinutes(quietHours.end);
  if (startMin === null || endMin === null) return false;
  if (startMin === endMin) return false; // 起止相同视为无静默

  const minutes = now.getHours() * 60 + now.getMinutes();
  if (startMin > endMin) {
    // 跨午夜
    return minutes >= startMin || minutes < endMin;
  }
  return minutes >= startMin && minutes < endMin;
}

// ============================================================
// 去重键工具
// ============================================================

/** 生成去重键：type:scopeKey（无 scopeKey 时退化为 type） */
function dedupeKey(payload: TriggerPayload): string {
  return payload.scopeKey
    ? `${payload.type}:${payload.scopeKey}`
    : payload.type;
}

/** 当日日期 key（YYYY-MM-DD） */
function todayKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ============================================================
// ID 生成（无需 uuid 依赖，crypto.randomUUID 兜底）
// ============================================================

function generateId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `n-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ============================================================
// 配置加载/保存（接入 ConfigStorage，按 platform+userId 隔离）
// ============================================================

/** 合并存储配置与默认配置，防止新增字段缺失 */
function mergeConfig(stored: Partial<NotificationConfig> | undefined): NotificationConfig {
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_NOTIFICATION_CONFIG };
  }
  const base = { ...DEFAULT_NOTIFICATION_CONFIG };
  // 浅合并顶层 + typeEnabled
  base.enabled = stored.enabled ?? base.enabled;
  base.permission = stored.permission ?? base.permission;
  base.quietHours = {
    start: stored.quietHours?.start ?? base.quietHours.start,
    end: stored.quietHours?.end ?? base.quietHours.end,
  };
  base.typeEnabled = {
    ...base.typeEnabled,
    ...(stored.typeEnabled ?? {}),
  };
  // 场景级细化配置合并
  base.priceDrop = { ...base.priceDrop, ...(stored.priceDrop ?? {}) };
  base.gameDiscount = { ...base.gameDiscount, ...(stored.gameDiscount ?? {}) };
  base.friendPlaying = { ...base.friendPlaying, ...(stored.friendPlaying ?? {}) };
  base.cardDrop = { ...base.cardDrop, ...(stored.cardDrop ?? {}) };
  return base;
}

/** 生成当前用户的通知配置存储 key */
function configStorageKey(): string {
  const ctx = getActivePlatformContext();
  if (ctx) {
    return platformSettingKey(NOTIFICATION_STORAGE_KEYS.configBase, ctx.platform, ctx.userId);
  }
  // 未登录用户使用全局 key
  return `${NOTIFICATION_STORAGE_KEYS.configBase}:global`;
}

// ============================================================
// 监听器接口（把 service 状态镜像给 Zustand store）
// ============================================================

/** service → store 的单向通知 */
export interface NotificationServiceListener {
  onConfigChange?(config: NotificationConfig): void;
  onHistoryChange?(history: NotificationItem[]): void;
  onItemSent?(item: NotificationItem): void;
}

// ============================================================
// 调度器
// ============================================================

export interface NotificationServiceOptions {
  /** 适配器（默认自动选择，测试可注入 mock） */
  adapter?: NotificationAdapter;
  /** 配置存储层（默认 createConfigStorage()，测试可注入内存实现） */
  storage?: ConfigStorage;
  /** 历史持久化仓库（默认 createNotificationHistoryRepository()，测试可注入内存实现） */
  historyRepository?: NotificationHistoryRepository;
}

export class NotificationService {
  private adapter: NotificationAdapter;
  private storage: ConfigStorage;
  private historyRepository: NotificationHistoryRepository;
  private config: NotificationConfig;
  private history: NotificationItem[] = [];

  /** 触发器注册表 */
  private triggers: Map<string, NotificationTrigger> = new Map();
  /** 轮询型触发器的定时器句柄 */
  private pollTimers: Map<string, ReturnType<typeof setInterval>> = new Map();
  /** 事件型触发器的取消订阅函数 */
  private eventUnsubs: Map<string, () => void> = new Map();

  /** 去重：dateKey -> Set<dedupeKey> */
  private firedScope: Map<string, Set<string>> = new Map();

  /** 是否已初始化（触发器已启动） */
  private initialized = false;

  /** 监听器列表 */
  private listeners: Set<NotificationServiceListener> = new Set();

  /** 当前活跃用户 ID（用于切换用户时判断是否需要重建） */
  private activeUserId: string | undefined;

  constructor(options: NotificationServiceOptions = {}) {
    this.adapter = options.adapter ?? getActiveAdapter();
    this.storage = options.storage ?? createConfigStorage();
    this.historyRepository = options.historyRepository ?? createNotificationHistoryRepository();
    this.config = { ...DEFAULT_NOTIFICATION_CONFIG };
  }

  // ─── 监听器 ───

  addListener(listener: NotificationServiceListener): () => void {
    this.listeners.add(listener);
    // 立即推送当前状态
    listener.onConfigChange?.(this.config);
    listener.onHistoryChange?.(this.history);
    return () => this.listeners.delete(listener);
  }

  private emitConfigChange(): void {
    for (const l of this.listeners) l.onConfigChange?.(this.config);
  }

  private emitHistoryChange(): void {
    for (const l of this.listeners) l.onHistoryChange?.(this.history);
  }

  private emitItemSent(item: NotificationItem): void {
    for (const l of this.listeners) l.onItemSent?.(item);
  }

  // ─── 配置 ───

  getConfig(): NotificationConfig {
    return this.config;
  }

  /** 从存储加载配置 */
  async loadConfig(): Promise<NotificationConfig> {
    try {
      const stored = await this.storage.get<Partial<NotificationConfig>>(configStorageKey());
      this.config = mergeConfig(stored);
      // 同步权限状态（Web 端可实时获取）
      const livePermission = this.adapter.getPermission();
      if (livePermission !== 'default') {
        this.config.permission = livePermission;
      }
      this.emitConfigChange();
      return this.config;
    } catch (err) {
      console.warn('[NotificationService] 加载配置失败，使用默认值:', err);
      this.config = { ...DEFAULT_NOTIFICATION_CONFIG };
      this.emitConfigChange();
      return this.config;
    }
  }

  /** 保存配置到存储 */
  async saveConfig(): Promise<void> {
    try {
      await this.storage.set(configStorageKey(), this.config);
    } catch (err) {
      console.warn('[NotificationService] 保存配置失败:', err);
    }
  }

  /** 更新配置（浅合并顶层 + 深合并嵌套）并持久化 */
  async updateConfig(partial: Partial<NotificationConfig>): Promise<void> {
    this.config = mergeConfig({ ...this.config, ...partial });
    this.emitConfigChange();
    await this.saveConfig();
  }

  /** 切换单个通知类型开关 */
  async setTypeEnabled(type: NotificationType, enabled: boolean): Promise<void> {
    this.config.typeEnabled[type] = enabled;
    this.emitConfigChange();
    await this.saveConfig();
  }

  /** 切换总开关 */
  async setEnabled(enabled: boolean): Promise<void> {
    this.config.enabled = enabled;
    this.emitConfigChange();
    await this.saveConfig();
  }

  /** 请求通知权限并更新配置 */
  async requestPermission(): Promise<NotificationPermission> {
    const permission = await this.adapter.requestPermission();
    this.config.permission = permission;
    this.emitConfigChange();
    await this.saveConfig();
    return permission;
  }

  // ─── 历史 ───

  getHistory(): NotificationItem[] {
    return this.history;
  }

  /** 从持久化仓库加载历史（init 时调用） */
  async loadHistory(): Promise<void> {
    try {
      const stored = await this.historyRepository.list(NOTIFICATION_HISTORY_LIMIT);
      this.history = stored;
      this.emitHistoryChange();
    } catch (err) {
      console.warn('[NotificationService] 加载通知历史失败，使用空历史:', err);
    }
  }

  /** 添加到历史（内存即时更新 + 异步持久化） */
  private addToHistory(item: NotificationItem): void {
    this.history.unshift(item);
    if (this.history.length > NOTIFICATION_HISTORY_LIMIT) {
      this.history.length = NOTIFICATION_HISTORY_LIMIT;
    }
    this.emitHistoryChange();
    // fire-and-forget 持久化，不阻塞 UI
    void this.historyRepository.insert(item).catch((err) =>
      console.warn('[NotificationService] 持久化通知失败:', err),
    );
    // 仅在历史达到上限时清理超限旧记录，避免每次插入都执行 DELETE
    if (this.history.length >= NOTIFICATION_HISTORY_LIMIT) {
      void this.historyRepository.trim(NOTIFICATION_HISTORY_LIMIT).catch(() => {});
    }
  }

  /** 标记单条已读 */
  markRead(id: string): void {
    const item = this.history.find((i) => i.id === id);
    if (item && !item.read) {
      item.read = true;
      this.emitHistoryChange();
      void this.historyRepository.markRead(id).catch((err) =>
        console.warn('[NotificationService] 标记已读失败:', err),
      );
    }
  }

  /** 全部标记已读 */
  markAllRead(): void {
    let changed = false;
    for (const item of this.history) {
      if (!item.read) {
        item.read = true;
        changed = true;
      }
    }
    if (changed) {
      this.emitHistoryChange();
      void this.historyRepository.markAllRead().catch((err) =>
        console.warn('[NotificationService] 全部标记已读失败:', err),
      );
    }
  }

  /** 删除单条通知 */
  deleteNotification(id: string): void {
    const idx = this.history.findIndex((i) => i.id === id);
    if (idx >= 0) {
      this.history.splice(idx, 1);
      this.emitHistoryChange();
      void this.historyRepository.delete(id).catch((err) =>
        console.warn('[NotificationService] 删除通知失败:', err),
      );
    }
  }

  /** 清空历史 */
  clearHistory(): void {
    this.history = [];
    this.emitHistoryChange();
    void this.historyRepository.clearAll().catch((err) =>
      console.warn('[NotificationService] 清空历史失败:', err),
    );
  }

  /** 未读数 */
  unreadCount(): number {
    return this.history.filter((i) => !i.read).length;
  }

  // ─── 去重 ───

  /** 清理过期的日去重集合（保留今日） */
  private cleanupFiredScope(now: Date): void {
    const today = todayKey(now);
    for (const key of this.firedScope.keys()) {
      if (key !== today) this.firedScope.delete(key);
    }
  }

  /** 记录已发送的去重键 */
  private markFired(payload: TriggerPayload, now: Date): void {
    const today = todayKey(now);
    let set = this.firedScope.get(today);
    if (!set) {
      set = new Set();
      this.firedScope.set(today, set);
    }
    set.add(dedupeKey(payload));
  }

  /** 判断是否已发送过（当日去重） */
  private hasFired(payload: TriggerPayload, now: Date): boolean {
    const set = this.firedScope.get(todayKey(now));
    if (!set) return false;
    return set.has(dedupeKey(payload));
  }

  // ─── 发送通知（四道过滤链 + 双通道分发） ───

  /**
   * 发送通知的核心方法
   *
   * 过滤链：总开关 → 类型开关 → 静默时段 → 去重
   * 通过后：写入历史（应用内通道） + 调用适配器弹窗（OS 通道）
   * 未通过静默/去重的仍写入历史（标记为已跳过），但不弹 OS 通知
   */
  async send(payload: TriggerPayload): Promise<NotificationItem | null> {
    const now = new Date();

    // 1. 总开关
    if (!this.config.enabled) return null;

    // 2. 类型开关
    if (!this.config.typeEnabled[payload.type]) return null;

    // 3. 静默时段：low/normal 跳过 OS 弹窗，high/urgent 始终弹
    const inQuiet = isInQuietHours(now, this.config.quietHours);
    const skipOs = inQuiet && (payload.priority === 'low' || payload.priority === 'normal');

    // 4. 去重：当日同 scopeKey 不重复弹（但首次仍记录历史）
    const alreadyFired = this.hasFired(payload, now);

    if (alreadyFired) return null;

    // 构造完整通知项
    const item: NotificationItem = {
      id: generateId(),
      type: payload.type,
      title: payload.title,
      body: payload.body,
      icon: payload.icon,
      actionUrl: payload.actionUrl,
      actionLabel: payload.actionLabel,
      priority: payload.priority,
      scopeKey: payload.scopeKey,
      createdAt: now.toISOString(),
      read: false,
      metadata: payload.metadata,
    };

    // 应用内通道：始终写入历史
    this.addToHistory(item);
    this.markFired(payload, now);
    this.emitItemSent(item);

    // OS 通道：非静默跳过时弹窗
    if (!skipOs) {
      try {
        await this.adapter.send(item);
      } catch (err) {
        console.warn('[NotificationService] OS 通知发送失败（应用内通道已记录）:', err);
      }
    }

    return item;
  }

  // ─── 触发器注册与生命周期 ───

  /**
   * 注册一个触发器
   *
   * 轮询型：立即启动 intervalMs 定时器，周期调用 evaluate
   * 事件型：立即调用 subscribe，持有取消函数
   * 返回取消注册函数（停止定时器/取消订阅并移除）
   */
  registerTrigger(trigger: NotificationTrigger): () => void {
    this.triggers.set(trigger.id, trigger);

    if (this.initialized && trigger.enabled) {
      this.startTrigger(trigger);
    }

    return () => this.unregisterTrigger(trigger.id);
  }

  /** 批量注册触发器 */
  registerTriggers(triggers: NotificationTrigger[]): () => void {
    const unregs = triggers.map((t) => this.registerTrigger(t));
    return () => unregs.forEach((u) => u());
  }

  /** 启动单个触发器（定时器或订阅） */
  private startTrigger(trigger: NotificationTrigger): void {
    if (trigger.kind === 'poll') {
      this.startPollTrigger(trigger);
    } else {
      this.startEventTrigger(trigger);
    }
  }

  private startPollTrigger(trigger: PollTrigger): void {
    // 避免重复启动
    if (this.pollTimers.has(trigger.id)) return;

    const run = async () => {
      if (!trigger.enabled) return;
      if (!this.config.enabled) return;
      const ctx: TriggerContext = { now: new Date(), activeUserId: this.activeUserId };
      try {
        const result = await trigger.evaluate(ctx);
        if (result.fire) {
          for (const payload of result.items) {
            await this.send(payload);
          }
        }
      } catch (err) {
        console.warn(`[NotificationService] 触发器 ${trigger.id} 评估失败:`, err);
      }
    };

    // 立即执行一次，再启动定时器
    void run();
    const timer = setInterval(() => void run(), trigger.intervalMs);
    this.pollTimers.set(trigger.id, timer);
  }

  private startEventTrigger(trigger: EventTrigger): void {
    // 避免重复订阅
    if (this.eventUnsubs.has(trigger.id)) return;

    const emit = (payload: TriggerPayload) => {
      // 事件型触发器的 emit 直接走 send（含过滤链）
      void this.send(payload);
    };

    const unsub = trigger.subscribe(emit);
    this.eventUnsubs.set(trigger.id, unsub);
  }

  /** 停止单个触发器 */
  private stopTrigger(triggerId: string): void {
    const timer = this.pollTimers.get(triggerId);
    if (timer) {
      clearInterval(timer);
      this.pollTimers.delete(triggerId);
    }
    const unsub = this.eventUnsubs.get(triggerId);
    if (unsub) {
      try {
        unsub();
      } catch (err) {
        console.warn(`[NotificationService] 触发器 ${triggerId} 取消订阅失败:`, err);
      }
      this.eventUnsubs.delete(triggerId);
    }
  }

  /** 注销触发器 */
  unregisterTrigger(triggerId: string): void {
    this.stopTrigger(triggerId);
    this.triggers.delete(triggerId);
  }

  /** 启动所有已注册触发器 */
  private startAllTriggers(): void {
    for (const trigger of this.triggers.values()) {
      if (trigger.enabled) {
        this.startTrigger(trigger);
      }
    }
  }

  /** 停止所有触发器 */
  private stopAllTriggers(): void {
    for (const id of [...this.pollTimers.keys()]) {
      this.stopTrigger(id);
    }
    for (const id of [...this.eventUnsubs.keys()]) {
      this.stopTrigger(id);
    }
  }

  // ─── 初始化与销毁 ───

  /**
   * 初始化：加载配置 → 同步权限 → 启动所有触发器
   *
   * 应在用户登录态就绪后调用（App.tsx 或路由根 useEffect）。
   * 重复调用安全：若 activeUserId 未变且已初始化，则跳过。
   */
  async init(activeUserId?: string): Promise<void> {
    // 用户切换时先销毁旧触发器，避免跨用户串数据
    if (this.initialized && this.activeUserId === activeUserId) {
      return;
    }
    if (this.initialized) {
      this.destroy();
    }

    this.activeUserId = activeUserId;
    await this.loadConfig();
    await this.loadHistory();

    // 同步权限状态
    this.config.permission = this.adapter.getPermission();
    this.emitConfigChange();

    this.initialized = true;
    this.startAllTriggers();
    this.cleanupFiredScope(new Date());
  }

  /**
   * 销毁：停止所有触发器、清理状态
   *
   * 应在用户登出时调用，避免内存泄漏与跨用户串通知。
   */
  destroy(): void {
    this.stopAllTriggers();
    this.initialized = false;
    this.activeUserId = undefined;
  }

  /** 是否已初始化 */
  isInitialized(): boolean {
    return this.initialized;
  }

  /** 获取已注册触发器列表（供设置页展示） */
  getTriggers(): NotificationTrigger[] {
    return [...this.triggers.values()];
  }

  // ─── 旧设置迁移 ───

  /**
   * 迁移旧的 ui.lowPriceAlert 设置到通知配置
   *
   * 如果已迁移过（migration flag 存在），直接返回。
   * 否则根据 lowPriceAlert 值启用相关通知类型，并设置 migration flag。
   */
  async migrateFromLowPriceAlert(lowPriceAlert: boolean): Promise<void> {
    try {
      const migrated = await this.storage.get<boolean>(
        NOTIFICATION_STORAGE_KEYS.migratedFlag,
      );
      if (migrated) return;

      if (lowPriceAlert) {
        this.config.enabled = true;
        this.config.typeEnabled['price-drop'] = true;
        this.config.typeEnabled['game-discount'] = true;
        this.emitConfigChange();
        await this.saveConfig();
      }

      await this.storage.set(NOTIFICATION_STORAGE_KEYS.migratedFlag, true);
    } catch (err) {
      console.warn('[NotificationService] 迁移 lowPriceAlert 失败:', err);
    }
  }
}

// ============================================================
// 单例
// ============================================================

let _service: NotificationService | null = null;

/** 获取通知服务单例 */
export function getNotificationService(): NotificationService {
  if (!_service) {
    _service = new NotificationService();
  }
  return _service;
}

/** 重置单例（仅测试用） */
export function resetNotificationService(): void {
  if (_service) {
    _service.destroy();
    _service = null;
  }
}
