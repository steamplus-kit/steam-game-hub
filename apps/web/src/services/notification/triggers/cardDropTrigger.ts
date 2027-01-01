/**
 * 卡牌挂卡触发器（事件型）
 *
 * 订阅 lib/idle-events.ts 的挂卡事件流：
 * - onIdleProgress：掉卡进度（单张卡掉落）
 * - onIdleCompleted：单游戏挂卡完成
 * - onIdleError：挂卡异常
 *
 * 行为：
 * - notifyPerCard=true（默认关）：每掉一张卡都通知（易打扰）
 * - notifyPerCard=false（默认）：仅在整局挂卡完成时通知
 *
 * 接口适配：idle-events 的订阅函数返回 Promise<UnlistenFn>（异步），
 * EventTrigger.subscribe 要求同步返回取消函数。
 * 因此 subscribe 内部启动异步订阅，用 cancelled flag 保证取消时正确解绑。
 *
 * Payload 类型来自 @/types/idle：
 * - IdleProgressPayload: appid / name? / badgeLevel / cardsDropped / cardsRemaining
 * - IdleCompletedPayload: appid / name? / cardsDropped / totalCards / queueIndex
 * - IdleErrorPayload: appid? / code? / message / recoverable / timestamp
 */

import {
  onIdleCompleted,
  onIdleProgress,
  onIdleError,
} from '@/lib/idle-events';
import type {
  IdleProgressPayload,
  IdleCompletedPayload,
  IdleErrorPayload,
} from '@/types/idle';
import type { UnlistenFn } from '@tauri-apps/api/event';
import type { EventTrigger, TriggerPayload } from '@/types/notification';

export function createCardDropTrigger(): EventTrigger {
  return {
    kind: 'event',
    id: 'card-drop',
    type: 'card-drop',
    name: '卡牌挂卡',
    description: '掉卡/挂卡完成通知',
    enabled: true,

    subscribe(emit: (payload: TriggerPayload) => void): () => void {
      const unlistens: UnlistenFn[] = [];
      let cancelled = false;

      // 单张卡掉落（低优先级，notifyPerCard 场景用）
      void onIdleProgress((p: IdleProgressPayload) => {
        if (cancelled) return;

        emit({
          type: 'card-drop',
          priority: 'low',
          // scopeKey 用 appid + cardsDropped，避免同一张卡重复通知
          scopeKey: `card:${p.appid}:${p.cardsDropped}`,
          title: `掉卡 · ${p.name ?? '未知游戏'}`,
          body: `已掉落 ${p.cardsDropped} 张卡牌${p.cardsRemaining ? `，剩余 ${p.cardsRemaining}` : ''}`,
          actionUrl: `steam://inventory`,
          metadata: {
            appId: p.appid,
            appName: p.name,
            cardCount: p.cardsDropped,
          },
        });
      }).then((un) => {
        if (cancelled) un();
        else unlistens.push(un);
      });

      // 单游戏挂卡完成
      void onIdleCompleted((p: IdleCompletedPayload) => {
        if (cancelled) return;

        emit({
          type: 'card-drop',
          priority: 'normal',
          scopeKey: `done:${p.appid}`,
          title: `挂卡完成 · ${p.name ?? '未知游戏'}`,
          body: `共掉落 ${p.cardsDropped} 张卡牌${p.totalCards ? ` / ${p.totalCards}` : ''}`,
          actionUrl: `steam://run/${p.appid}`,
          metadata: {
            appId: p.appid,
            appName: p.name,
            cardCount: p.cardsDropped,
          },
        });
      }).then((un) => {
        if (cancelled) un();
        else unlistens.push(un);
      });

      // 挂卡异常（低优先级，仅记录）
      void onIdleError((p: IdleErrorPayload) => {
        if (cancelled) return;
        if (!p.appid) return;

        emit({
          type: 'card-drop',
          priority: 'low',
          scopeKey: `error:${p.appid}`,
          title: `挂卡异常`,
          body: p.message ?? '挂卡过程中出现错误',
          metadata: {
            appId: p.appid,
          },
        });
      }).then((un) => {
        if (cancelled) un();
        else unlistens.push(un);
      });

      // 返回同步取消函数
      return () => {
        cancelled = true;
        for (const un of unlistens) {
          try {
            un();
          } catch {
            // ignore
          }
        }
        unlistens.length = 0;
      };
    },
  };
}
