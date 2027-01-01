/**
 * 好友结束游戏触发器（事件型）
 *
 * 订阅 FriendStatusMonitor 的状态变更事件，过滤 end_game / change_game 类型，
 * 产出「好友结束游戏」通知（含本次游玩时长）。
 *
 * 借鉴 astrbot_plugin_steam_status_monitor 的 enable_game_end_notify 设计：
 * - 退出游戏时计算游玩时长并推送
 * - 切换游戏视为"结束旧游戏 + 开始新游戏"，本触发器处理结束部分
 *
 * 防抖策略：
 * 1. FriendStatusMonitor 已有 3 分钟防抖降噪（短暂离线不触发退出通知）
 * 2. 触发器用 scopeKey = steamId:gameId 按会话去重（调度器当日去重）
 *
 * onlyFavorites 配置由触发器内部判断。
 */

import type { EventTrigger, TriggerPayload } from '@/types/notification';
import type { FriendStatusProvider } from '../providers';
import type { StatusChangeEvent } from '@/services/friend-status-monitor';
import { formatPlayDuration } from '@/services/friend-status-monitor';

export interface FriendGameEndTriggerDeps {
  friendStatusProvider: FriendStatusProvider;
  /** 判断好友是否为收藏（默认从 Dexie friends 表读取 favorite 字段） */
  isFavorite?: (steamId: string) => Promise<boolean>;
}

export function createFriendGameEndTrigger(
  deps: FriendGameEndTriggerDeps,
): EventTrigger {
  return {
    kind: 'event',
    id: 'friend-game-end',
    type: 'friend-game-end',
    name: '好友结束游戏',
    description: '好友结束游戏或切换游戏时通知（含游玩时长）',
    enabled: true,

    subscribe(emit: (payload: TriggerPayload) => void): () => void {
      const unsubscribe = deps.friendStatusProvider.subscribe(
        async (events: StatusChangeEvent[]) => {
          for (const evt of events) {
            // 只关注「结束游戏」和「切换游戏」事件
            if (evt.eventType !== 'end_game' && evt.eventType !== 'change_game') continue;
            // change_game 事件本身代表"切换到新游戏"，结束旧游戏的部分由
            // FriendStatusMonitor 在 detectStatusChanges 中拆分为 end_game 事件，
            // 此处仅处理纯 end_game 事件（change_game 的结束部分已通过 end_game 推送）
            if (evt.eventType === 'change_game') continue;

            const steamId = evt.steamId;
            if (!steamId || !evt.gameId) continue;

            // onlyFavorites 过滤
            if (deps.isFavorite) {
              const fav = await deps.isFavorite(steamId);
              if (!fav) continue;
            }

            const durationText = evt.playDuration
              ? formatPlayDuration(evt.playDuration)
              : '';
            const gameIdNum = Number(evt.gameId);

            emit({
              type: 'friend-game-end',
              priority: 'low',
              scopeKey: `steamId:${steamId}:gameId:${evt.gameId}`,
              title: `好友结束游戏 · ${evt.friendName ?? '好友'}`,
              body: evt.gameName
                ? `${evt.friendName ?? '好友'} 退出了 ${evt.gameName}${durationText ? `（游玩 ${durationText}）` : ''}`
                : `${evt.friendName ?? '好友'} 结束了游戏${durationText ? `（游玩 ${durationText}）` : ''}`,
              actionUrl: Number.isFinite(gameIdNum)
                ? `steam://run/${gameIdNum}`
                : `steam://open/friends`,
              metadata: {
                steamId,
                personaName: evt.friendName,
                appId: Number.isFinite(gameIdNum) ? gameIdNum : undefined,
                appName: evt.gameName,
                playDuration: evt.playDuration,
              },
            });
          }
        },
      );

      return unsubscribe;
    },
  };
}
