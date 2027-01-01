/**
 * 好友上线/下线触发器（事件型）
 *
 * 订阅 FriendStatusMonitor 的状态变更事件，过滤 online / offline 类型，
 * 产出「好友上线/下线」通知。
 *
 * 借鉴 astrbot_plugin_steam_status_monitor 的上下线检测逻辑：
 * - personastate 从 0 变为 1~4 视为上线
 * - personastate 从 1~4 变为 0 视为下线
 *
 * 防抖策略：
 * 1. FriendStatusMonitor 已过滤游戏中状态（游戏中不触发上下线事件）
 * 2. 触发器用 scopeKey = steamId:eventType 按会话去重，避免短时间内重复推送
 *
 * onlyFavorites 配置由触发器内部判断。
 */

import type { EventTrigger, TriggerPayload } from '@/types/notification';
import type { FriendStatusProvider } from '../providers';
import type { StatusChangeEvent } from '@/services/friend-status-monitor';

export interface FriendStatusChangeTriggerDeps {
  friendStatusProvider: FriendStatusProvider;
  /** 判断好友是否为收藏（默认从 Dexie friends 表读取 favorite 字段） */
  isFavorite?: (steamId: string) => Promise<boolean>;
}

export function createFriendStatusChangeTrigger(
  deps: FriendStatusChangeTriggerDeps,
): EventTrigger {
  return {
    kind: 'event',
    id: 'friend-status-change',
    type: 'friend-status',
    name: '好友上线/下线',
    description: '好友上线或下线时通知',
    enabled: true,

    subscribe(emit: (payload: TriggerPayload) => void): () => void {
      const unsubscribe = deps.friendStatusProvider.subscribe(
        async (events: StatusChangeEvent[]) => {
          for (const evt of events) {
            // 只关注「上线」和「下线」事件
            if (evt.eventType !== 'online' && evt.eventType !== 'offline') continue;

            const steamId = evt.steamId;
            if (!steamId) continue;

            // onlyFavorites 过滤
            if (deps.isFavorite) {
              const fav = await deps.isFavorite(steamId);
              if (!fav) continue;
            }

            const isOnline = evt.eventType === 'online';

            emit({
              type: 'friend-status',
              priority: 'low',
              scopeKey: `steamId:${steamId}:${evt.eventType}`,
              title: isOnline
                ? `好友上线 · ${evt.friendName ?? '好友'}`
                : `好友下线 · ${evt.friendName ?? '好友'}`,
              body: isOnline
                ? `${evt.friendName ?? '好友'} 已上线`
                : `${evt.friendName ?? '好友'} 已下线`,
              actionUrl: `steam://open/friends`,
              metadata: {
                steamId,
                personaName: evt.friendName,
                online: isOnline,
              },
            });
          }
        },
      );

      return unsubscribe;
    },
  };
}
