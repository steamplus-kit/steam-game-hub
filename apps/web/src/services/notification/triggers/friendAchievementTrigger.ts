/**
 * 好友成就解锁触发器（事件型）
 *
 * 订阅 FriendAchievementMonitor 的成就变更事件，
 * 产出「好友解锁新成就」通知。
 *
 * 借鉴 astrbot_plugin_steam_status_monitor 的 notify_new_achievements：
 * - 检测到新解锁成就时推送通知
 * - 通知内容包含游戏名、新成就名称
 *
 * onlyFavorites 配置由触发器内部判断。
 */

import type { EventTrigger, TriggerPayload } from '@/types/notification';
import type { FriendAchievementProvider } from '../providers';
import type { AchievementChangeEvent } from '@/services/friend-achievement-monitor';

export interface FriendAchievementTriggerDeps {
  friendAchievementProvider: FriendAchievementProvider;
  /** 判断好友是否为收藏（默认从 Dexie friends 表读取 favorite 字段） */
  isFavorite?: (steamId: string) => Promise<boolean>;
}

export function createFriendAchievementTrigger(
  deps: FriendAchievementTriggerDeps,
): EventTrigger {
  return {
    kind: 'event',
    id: 'friend-achievement',
    type: 'friend-achievement',
    name: '好友成就解锁',
    description: '好友解锁新游戏成就时通知',
    enabled: true,

    subscribe(emit: (payload: TriggerPayload) => void): () => void {
      const unsubscribe = deps.friendAchievementProvider.subscribe(
        async (events: AchievementChangeEvent[]) => {
          for (const evt of events) {
            const steamId = evt.steamId;
            if (!steamId) continue;

            // onlyFavorites 过滤
            if (deps.isFavorite) {
              const fav = await deps.isFavorite(steamId);
              if (!fav) continue;
            }

            const achievementNames = evt.newUnlocks.map((a) => a.name).join('、');
            const unlockCount = evt.newUnlocks.length;

            emit({
              type: 'friend-achievement',
              priority: 'normal',
              scopeKey: `steamId:${steamId}:appId:${evt.appId}`,
              title: `好友解锁成就 · ${evt.friendName ?? '好友'}`,
              body: `${evt.friendName ?? '好友'} 在 ${evt.gameName || `App ${evt.appId}`} 中解锁了 ${unlockCount} 个成就：${achievementNames}`,
              actionUrl: `steam://run/${evt.appId}`,
              metadata: {
                steamId,
                personaName: evt.friendName,
                appId: evt.appId,
                appName: evt.gameName,
                achievementCount: unlockCount,
                achievements: evt.newUnlocks.map((a) => ({ name: a.name, icon: a.icon })),
              },
            });
          }
        },
      );

      return unsubscribe;
    },
  };
}
