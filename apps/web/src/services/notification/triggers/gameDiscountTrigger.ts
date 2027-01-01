/**
 * 游戏打折触发器（轮询型）
 *
 * 与 price-drop 的区别：
 * - price-drop 关注「价格数值下降」（含史低）
 * - game-discount 关注「折扣事件开始」——愿望单游戏从无折扣变为有折扣
 *
 * 数据源：PriceProvider.fetchCurrent 返回的 discountPercent。
 * 每次轮询对比上次快照，若某游戏上次 discountPercent===0 而本次 >0，
 * 即判定为「折扣开始」，产出通知。
 *
 * 每 60 分钟轮询一次，避免请求过频。
 */

import type {
  PollTrigger,
  TriggerPayload,
  TriggerResult,
} from '@/types/notification';
import type { PriceProvider } from '../providers';

export interface GameDiscountTriggerDeps {
  priceProvider: PriceProvider;
}

/** 上次折扣快照：appId -> discountPercent（内存态，应用启动周期内有效） */
const lastDiscountMap = new Map<number, number>();

export function createGameDiscountTrigger(deps: GameDiscountTriggerDeps): PollTrigger {
  return {
    kind: 'poll',
    id: 'game-discount',
    type: 'game-discount',
    name: '游戏打折',
    description: '愿望单游戏开始打折通知',
    intervalMs: 60 * 60 * 1000, // 60 分钟
    enabled: true,

    async evaluate(): Promise<TriggerResult> {
      const appIds = await deps.priceProvider.getTrackedAppIds();
      if (appIds.length === 0) return { fire: false, reason: 'no-tracked-apps' };

      const items: TriggerPayload[] = [];

      for (const appId of appIds) {
        const snap = await deps.priceProvider.fetchCurrent(appId);
        if (!snap) continue;

        const prevDiscount = lastDiscountMap.get(appId) ?? 0;
        const currDiscount = snap.discountPercent;

        // 折扣开始：上次无折扣，本次有折扣
        if (prevDiscount === 0 && currDiscount > 0) {
          items.push({
            type: 'game-discount',
            priority: 'normal',
            scopeKey: `appId:${appId}`,
            title: `开始打折 · ${snap.name}`,
            body: `-${currDiscount}% · 现 ¥${snap.final.toFixed(2)}（原 ¥${snap.initial.toFixed(2)}）`,
            actionUrl: `steam://store/${appId}`,
            icon: snap.coverUrl,
            metadata: {
              appId,
              appName: snap.name,
              oldPrice: snap.initial,
              newPrice: snap.final,
              discountPercent: currDiscount,
              currency: snap.currency,
            },
          });
        }

        // 更新快照
        lastDiscountMap.set(appId, currDiscount);
      }

      return items.length > 0 ? { fire: true, items } : { fire: false };
    },
  };
}
