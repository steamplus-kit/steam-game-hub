/**
 * 好友游玩触发器（事件型）
 *
 * 订阅 FriendStatusMonitor 的状态变更事件，过滤 start_game 类型，
 * 产出「好友开始游戏」通知。
 *
 * 防抖策略（双层保护）：
 * 1. FriendStatusMonitor 已有 3 分钟防抖降噪（短暂离线不触发退出通知）
 * 2. 触发器用 scopeKey = steamId 按会话去重（调度器当日去重）
 *
 * onlyFavorites 配置由触发器内部判断：通过 isFavorite 回调判断，
 * 仅通知收藏好友。该判断在 emit 前完成，避免无效通知进入去重集合。
 *
 * StatusChangeEvent 字段：steamId / friendName / eventType / gameId? / gameName?
 */

import type { EventTrigger, TriggerPayload } from '@/types/notification';
import type { FriendStatusProvider } from '../providers';
import type { StatusChangeEvent } from '@/services/friend-status-monitor';

export interface FriendPlayingTriggerDeps {
  friendStatusProvider: FriendStatusProvider;
  /** 判断好友是否为收藏（默认从 Dexie friends 表读取 favorite 字段） */
  isFavorite?: (steamId: string) => Promise<boolean>;
}

export function createFriendPlayingTrigger(
  deps: FriendPlayingTriggerDeps,
): EventTrigger {
  return {
    kind: 'event',
    id: 'friend-playing',
    type: 'friend-playing',
    name: '好友游玩',
    description: '好友开始游戏通知',
    enabled: true,

    subscribe(emit: (payload: TriggerPayload) => void): () => void {
      const unsubscribe = deps.friendStatusProvider.subscribe(
        async (events: StatusChangeEvent[]) => {
          for (const evt of events) {
            // 只关注「开始游戏」事件
            if (evt.eventType !== 'start_game') continue;
            const steamId = evt.steamId;
            if (!steamId) continue;

            // onlyFavorites 过滤：若 isFavorite 提供则调用
            if (deps.isFavorite) {
              const fav = await deps.isFavorite(steamId);
              if (!fav) continue;
            }

            // gameId 在 StatusChangeEvent 中为 string，转 number 用于 actionUrl
            const gameIdNum = evt.gameId ? Number(evt.gameId) : undefined;

            emit({
              type: 'friend-playing',
              priority: 'normal',
              scopeKey: `steamId:${steamId}`,
              title: `好友开始游戏 · ${evt.friendName ?? '好友'}`,
              body: evt.gameName
                ? `${evt.friendName ?? '好友'} 正在玩 ${evt.gameName}`
                : `${evt.friendName ?? '好友'} 开始了游戏`,
              actionUrl: gameIdNum
                ? `steam://run/${gameIdNum}`
                : `steam://open/friends`,
              metadata: {
                steamId,
                personaName: evt.friendName,
                appId: gameIdNum,
                appName: evt.gameName,
              },
            });
          }
        },
      );

      return unsubscribe;
    },
  };
}
