/**
 * Friend Achievement Monitor — 好友成就变更监控服务
 *
 * 参考 astrbot_plugin_steam_status_monitor 的成就监控机制实现：
 * - 开始游戏时获取首次成就快照（achievement_snapshots）
 * - 周期检查（默认 20 分钟）对比快照，发现新解锁成就时产出事件
 * - 游戏退出后执行一次冗余检查（兜底，确保不遗漏）
 * - 失败保护：当日同一游戏失败累计超阈值自动加入黑名单，跳过后续查询
 *
 * 核心数据结构：
 * - achievementSnapshots: Map<key, AchievementSnapshot> 成就快照
 * - achievementBlacklist: Map<key, BlacklistEntry> 失败黑名单
 *
 * 与 FriendStatusMonitor 解耦：
 * - FriendStatusMonitor 负责"状态变更检测"（开始/结束游戏）
 * - 本服务负责"成就变更检测"，由 friendMonitorStore 在状态变更时调用入口方法
 */

import type { StatusChangeEvent } from './friend-status-monitor';
import { getSteamClient } from './index';

// ═══ 常量 ═══

/** 成就周期检查间隔（ms），参考 astrbot 的 20 分钟 */
const ACHIEVEMENT_CHECK_INTERVAL = 20 * 60 * 1000;

/** 游戏退出后冗余检查延迟（ms），参考 astrbot 的 5 分钟 */
const ACHIEVEMENT_FINAL_CHECK_DELAY = 5 * 60 * 1000;

/** 当日失败次数阈值，超过后加入黑名单（参考 astrbot 的 10 次） */
const FAILURE_THRESHOLD = 10;

/** 黑名单条目存活时间（ms），超过后允许重试 */
const BLACKLIST_TTL = 24 * 60 * 60 * 1000;

/** 本地存储 key */
const STORAGE_KEY_BLACKLIST = 'friend_achievement_blacklist';

/** 快照 key 生成 */
function snapshotKey(steamId: string, appId: number): string {
  return `${steamId}:${appId}`;
}

// ═══ 类型定义 ═══

/** 成就快照（已解锁的成就 API 名称集合 + 解锁时间） */
export interface AchievementSnapshot {
  steamId: string;
  appId: number;
  /** 已解锁的成就 API 名称集合 */
  unlockedApiNames: Set<string>;
  /** 已解锁的成就详情（名称+图标，用于通知） */
  unlockedDetails: Map<string, { name: string; icon?: string }>;
  /** 快照建立时间 */
  createdAt: number;
  /** 上次检查时间 */
  lastCheckedAt: number;
}

/** 成就变更事件 */
export interface AchievementChangeEvent {
  steamId: string;
  friendName: string;
  appId: number;
  gameName: string;
  /** 新解锁的成就列表 */
  newUnlocks: Array<{
    apiName: string;
    name: string;
    icon?: string;
  }>;
  /** 当前已解锁总数 */
  totalUnlocked: number;
  /** 成就总数 */
  totalAchievements: number;
  timestamp: number;
}

/** 黑名单条目 */
interface BlacklistEntry {
  key: string;
  /** 当日失败次数 */
  failedCount: number;
  /** 上次失败时间 */
  lastFailedAt: number;
  /** 加入黑名单时间（null 表示尚未加入黑名单，仅累计失败次数） */
  blacklistedAt: number | null;
}

// ═══ 本地持久化工具 ═══

function loadBlacklistFromStorage(): Map<string, BlacklistEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BLACKLIST);
    if (!raw) return new Map();
    const obj = JSON.parse(raw) as Record<string, BlacklistEntry>;
    const map = new Map<string, BlacklistEntry>();
    const now = Date.now();
    for (const [key, entry] of Object.entries(obj)) {
      // 清理过期黑名单
      if (entry.blacklistedAt && now - entry.blacklistedAt > BLACKLIST_TTL) {
        continue;
      }
      map.set(key, entry);
    }
    return map;
  } catch {
    return new Map();
  }
}

function saveBlacklistToStorage(map: Map<string, BlacklistEntry>): void {
  try {
    const obj = Object.fromEntries(map);
    localStorage.setItem(STORAGE_KEY_BLACKLIST, JSON.stringify(obj));
  } catch (err) {
    console.warn('[FriendAchievementMonitor] 保存黑名单失败:', err);
  }
}

// ═══ 主服务类 ═══

export class FriendAchievementMonitor {
  /** 成就快照 Map（steamId:appId -> snapshot） */
  private snapshots: Map<string, AchievementSnapshot> = new Map();

  /** 失败黑名单 */
  private blacklist: Map<string, BlacklistEntry> = loadBlacklistFromStorage();

  /** 周期检查定时器 */
  private checkTimer: ReturnType<typeof setInterval> | null = null;

  /** 是否正在运行 */
  private _running = false;

  /** 成就变更回调 */
  private onAchievementChange: ((events: AchievementChangeEvent[]) => void) | null = null;

  /** 脏标志 */
  private _dirty = false;

  /** 持久化定时器 */
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  /** 待执行的冗余检查（timeoutId -> key） */
  private pendingFinalChecks: Map<ReturnType<typeof setTimeout>, string> = new Map();

  /** 是否启用成就监控 */
  private _enabled = true;

  get running(): boolean {
    return this._running;
  }

  /** 设置成就变更回调 */
  setOnAchievementChange(callback: ((events: AchievementChangeEvent[]) => void) | null): void {
    this.onAchievementChange = callback;
  }

  /** 启用/禁用成就监控 */
  setEnabled(enabled: boolean): void {
    this._enabled = enabled;
    if (!enabled) {
      this.clearAllSnapshots();
    }
  }

  // ═══ 状态变更入口（由 friendMonitorStore 调用） ═══

  /**
   * 处理 FriendStatusMonitor 的状态变更事件
   *
   * - start_game: 建立成就快照（首次拉取）
   * - end_game / change_game: 触发冗余检查（延迟 5 分钟）
   */
  async handleStatusChanges(events: StatusChangeEvent[]): Promise<void> {
    if (!this._enabled) return;

    for (const evt of events) {
      if (evt.eventType === 'start_game' && evt.gameId) {
        const appId = Number(evt.gameId);
        if (!Number.isFinite(appId)) continue;
        await this.initializeSnapshot(evt.steamId, appId, evt.gameName ?? '', evt.friendName ?? '');
      } else if ((evt.eventType === 'end_game' || evt.eventType === 'change_game') && evt.gameId) {
        const appId = Number(evt.gameId);
        if (!Number.isFinite(appId)) continue;
        this.scheduleFinalCheck(evt.steamId, appId, evt.gameName ?? '', evt.friendName ?? '');
      }
    }
  }

  // ═══ 快照管理 ═══

  /**
   * 初始化成就快照
   *
   * 参考 astrbot 的 achievement_monitor.get_player_achievements：
   * 开始游戏时获取首次成就列表，存入 achievement_snapshots。
   */
  async initializeSnapshot(
    steamId: string,
    appId: number,
    gameName: string,
    friendName: string,
  ): Promise<void> {
    const key = snapshotKey(steamId, appId);

    // 已有快照则跳过（避免重复初始化）
    if (this.snapshots.has(key)) return;

    // 黑名单检查
    if (this.isBlacklisted(key)) return;

    try {
      const response = await this.fetchPlayerAchievements(steamId, appId);
      if (!response.success || !response.achievements) {
        this.recordFailure(key);
        return;
      }

      const unlockedApiNames = new Set<string>();
      const unlockedDetails = new Map<string, { name: string; icon?: string }>();

      for (const ach of response.achievements) {
        if (ach.achieved === 1) {
          unlockedApiNames.add(ach.apiname);
          unlockedDetails.set(ach.apiname, {
            name: ach.name || ach.apiname,
            icon: ach.icon,
          });
        }
      }

      const now = Date.now();
      this.snapshots.set(key, {
        steamId,
        appId,
        unlockedApiNames,
        unlockedDetails,
        createdAt: now,
        lastCheckedAt: now,
      });

      // 重置失败计数（成功后清除）
      this.blacklist.delete(key);
      this.markDirty();

      console.info(
        `[FriendAchievementMonitor] 已建立快照: ${friendName} - ${gameName} (${appId}), 已解锁 ${unlockedApiNames.size}/${response.achievements.length}`,
      );
    } catch (err) {
      console.warn(`[FriendAchievementMonitor] 初始化快照失败 ${key}:`, err);
      this.recordFailure(key);
    }
  }

  /**
   * 周期检查所有快照，检测新解锁的成就
   *
   * 参考 astrbot 的 achievement_periodic_check：每 20 分钟对比快照和当前成就列表。
   */
  async runPeriodicCheck(): Promise<AchievementChangeEvent[]> {
    if (!this._enabled || this.snapshots.size === 0) return [];

    const events: AchievementChangeEvent[] = [];
    const now = Date.now();

    for (const [key, snapshot] of this.snapshots) {
      // 跳过黑名单
      if (this.isBlacklisted(key)) continue;

      try {
        const response = await this.fetchPlayerAchievements(snapshot.steamId, snapshot.appId);
        if (!response.success || !response.achievements) {
          this.recordFailure(key);
          continue;
        }

        const currentUnlocked = new Set<string>();
        const currentDetails = new Map<string, { name: string; icon?: string }>();
        for (const ach of response.achievements) {
          if (ach.achieved === 1) {
            currentUnlocked.add(ach.apiname);
            currentDetails.set(ach.apiname, {
              name: ach.name || ach.apiname,
              icon: ach.icon,
            });
          }
        }

        // 检测新增解锁
        const newUnlocks: AchievementChangeEvent['newUnlocks'] = [];
        for (const apiName of currentUnlocked) {
          if (!snapshot.unlockedApiNames.has(apiName)) {
            const detail = currentDetails.get(apiName);
            newUnlocks.push({
              apiName,
              name: detail?.name || apiName,
              icon: detail?.icon,
            });
          }
        }

        if (newUnlocks.length > 0) {
          events.push({
            steamId: snapshot.steamId,
            friendName: '', // 由调用方填充
            appId: snapshot.appId,
            gameName: '',
            newUnlocks,
            totalUnlocked: currentUnlocked.size,
            totalAchievements: response.achievements.length,
            timestamp: now,
          });
        }

        // 更新快照
        snapshot.unlockedApiNames = currentUnlocked;
        snapshot.unlockedDetails = currentDetails;
        snapshot.lastCheckedAt = now;

        // 重置失败计数
        this.blacklist.delete(key);
        this.markDirty();
      } catch (err) {
        console.warn(`[FriendAchievementMonitor] 周期检查失败 ${key}:`, err);
        this.recordFailure(key);
      }
    }

    if (events.length > 0 && this.onAchievementChange) {
      this.onAchievementChange(events);
    }

    return events;
  }

  // ═══ 冗余检查（游戏退出后） ═══

  /**
   * 调度游戏退出后的冗余检查
   *
   * 参考 astrbot 的 achievement_delayed_final_check：
   * 游戏退出后 5 分钟执行一次最终检查，确保不遗漏成就解锁。
   */
  scheduleFinalCheck(
    steamId: string,
    appId: number,
    gameName: string,
    friendName: string,
  ): void {
    if (!this._enabled) return;
    const key = snapshotKey(steamId, appId);

    // 无快照则跳过
    if (!this.snapshots.has(key)) return;

    const timeoutId = setTimeout(() => {
      this.pendingFinalChecks.delete(timeoutId);
      this.runFinalCheck(steamId, appId, gameName, friendName).catch((err) => {
        console.warn(`[FriendAchievementMonitor] 冗余检查异常 ${key}:`, err);
      });
    }, ACHIEVEMENT_FINAL_CHECK_DELAY);

    this.pendingFinalChecks.set(timeoutId, key);
  }

  /** 执行冗余检查并清理快照 */
  private async runFinalCheck(
    steamId: string,
    appId: number,
    gameName: string,
    friendName: string,
  ): Promise<void> {
    const key = snapshotKey(steamId, appId);
    const snapshot = this.snapshots.get(key);
    if (!snapshot) return;

    // 复用周期检查逻辑
    const events = await this.runPeriodicCheck();
    // 填充 friendName / gameName（周期检查不包含）
    for (const evt of events) {
      if (evt.steamId === steamId && evt.appId === appId) {
        evt.friendName = friendName;
        evt.gameName = gameName;
      }
    }

    // 清理快照（游戏已结束，不再需要持续监控）
    this.snapshots.delete(key);
    this.markDirty();
  }

  // ═══ 调度 ═══

  /** 启动周期检查 */
  start(): void {
    if (this._running) return;
    this._running = true;
    this.checkTimer = setInterval(() => {
      this.runPeriodicCheck().catch((err) => {
        console.warn('[FriendAchievementMonitor] 周期检查异常:', err);
      });
    }, ACHIEVEMENT_CHECK_INTERVAL);
    console.info('[FriendAchievementMonitor] 成就监控已启动');
  }

  /** 停止周期检查 */
  stop(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
    // 清理所有待执行的冗余检查
    for (const timeoutId of this.pendingFinalChecks.keys()) {
      clearTimeout(timeoutId);
    }
    this.pendingFinalChecks.clear();
    this._running = false;
  }

  // ═══ 黑名单管理 ═══

  /** 判断是否在黑名单中 */
  private isBlacklisted(key: string): boolean {
    const entry = this.blacklist.get(key);
    if (!entry || entry.blacklistedAt === null) return false;
    // 检查 TTL
    if (Date.now() - entry.blacklistedAt > BLACKLIST_TTL) {
      this.blacklist.delete(key);
      this.markDirty();
      return false;
    }
    return true;
  }

  /** 记录失败次数，超过阈值加入黑名单 */
  private recordFailure(key: string): void {
    const now = Date.now();
    let entry = this.blacklist.get(key);
    if (!entry) {
      entry = { key, failedCount: 0, lastFailedAt: now, blacklistedAt: null };
      this.blacklist.set(key, entry);
    }

    // 清理过期的失败计数（跨天重置）
    if (now - entry.lastFailedAt > 24 * 60 * 60 * 1000) {
      entry.failedCount = 0;
      entry.blacklistedAt = null;
    }

    entry.failedCount += 1;
    entry.lastFailedAt = now;

    if (entry.failedCount >= FAILURE_THRESHOLD && entry.blacklistedAt === null) {
      entry.blacklistedAt = now;
      console.warn(
        `[FriendAchievementMonitor] ${key} 失败 ${entry.failedCount} 次，已加入黑名单（24小时内不再查询）`,
      );
      // 清理对应快照
      this.snapshots.delete(key);
    }

    this.markDirty();
  }

  /** 清理所有快照（禁用或重置时调用） */
  clearAllSnapshots(): void {
    this.snapshots.clear();
    // 清理所有待执行的冗余检查
    for (const timeoutId of this.pendingFinalChecks.keys()) {
      clearTimeout(timeoutId);
    }
    this.pendingFinalChecks.clear();
    this.markDirty();
  }

  /** 清除黑名单 */
  clearBlacklist(): void {
    this.blacklist.clear();
    this.markDirty();
  }

  /** 获取黑名单统计（用于 UI 展示） */
  getBlacklistStats(): { total: number; activeBlacklisted: number } {
    const now = Date.now();
    let active = 0;
    for (const entry of this.blacklist.values()) {
      if (entry.blacklistedAt && now - entry.blacklistedAt < BLACKLIST_TTL) {
        active++;
      }
    }
    return { total: this.blacklist.size, activeBlacklisted: active };
  }

  /** 获取当前监控中的快照数量 */
  getSnapshotCount(): number {
    return this.snapshots.size;
  }

  // ═══ 持久化 ═══

  private markDirty(): void {
    if (this._dirty) return;
    this._dirty = true;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistData();
      this._dirty = false;
    }, 5000);
  }

  private persistData(): void {
    saveBlacklistToStorage(this.blacklist);
  }

  /** 强制持久化（关闭前调用） */
  forcePersist(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistData();
    this._dirty = false;
  }

  // ═══ Steam API 调用 ═══

  private async fetchPlayerAchievements(
    steamId: string,
    appId: number,
  ): Promise<{
    success: boolean;
    achievements: Array<{
      apiname: string;
      achieved: number;
      name?: string;
      icon?: string;
    }>;
  }> {
    const client = getSteamClient();
    const response = await client.getPlayerAchievementsFor(steamId, appId);
    return {
      success: response.success,
      achievements: response.achievements || [],
    };
  }
}

// ═══ 单例导出 ═══

let _instance: FriendAchievementMonitor | null = null;

export function getFriendAchievementMonitor(): FriendAchievementMonitor {
  if (!_instance) {
    _instance = new FriendAchievementMonitor();
  }
  return _instance;
}

export function resetFriendAchievementMonitor(): void {
  if (_instance) {
    _instance.stop();
    _instance.forcePersist();
  }
  _instance = null;
}
