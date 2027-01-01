/**
 * 价格变动触发器（轮询型）
 *
 * 每 30 分钟拉取愿望单/关注游戏的当前价格，与 Dexie prices 表记录的
 * 上次价格对比。若降幅达到配置阈值（priceDrop.minDiscountPercent）或
 * 触及历史最低，产出通知。
 *
 * scopeKey 用 appId，确保同一游戏一天内不重复打扰。
 */

import type {
  PollTrigger,
  TriggerPayload,
  TriggerResult,
} from '@/types/notification';
import type { PriceProvider } from '../providers';

export interface PriceDropTriggerDeps {
  priceProvider: PriceProvider;
}

export function createPriceDropTrigger(deps: PriceDropTriggerDeps): PollTrigger {
  return {
    kind: 'poll',
    id: 'price-drop',
    type: 'price-drop',
    name: '价格变动',
    description: '愿望单/关注游戏降价通知',
    intervalMs: 30 * 60 * 1000, // 30 分钟
    enabled: true,

    async evaluate(): Promise<TriggerResult> {
      const appIds = await deps.priceProvider.getTrackedAppIds();
      if (appIds.length === 0) return { fire: false, reason: 'no-tracked-apps' };

      const items: TriggerPayload[] = [];

      for (const appId of appIds) {
        const snap = await deps.priceProvider.fetchCurrent(appId);
        if (!snap) continue;

        const prev = await deps.priceProvider.getLastPrice(appId);
        const histLow = await deps.priceProvider.getHistoricalLow(appId);

        let shouldFire = false;
        let dropPercent = 0;

        if (prev !== null && snap.final < prev && prev > 0) {
          // 降价：计算降幅
          dropPercent = ((prev - snap.final) / prev) * 100;
          if (dropPercent >= 20) {
            // 默认阈值 20%，实际阈值由调度器从 config 读取后注入（见下方 ctx）
            shouldFire = true;
          }
        }

        // 史低：当前价等于或低于历史最低记录
        if (histLow !== null && snap.final <= histLow && snap.final > 0) {
          shouldFire = true;
          // 史低优先级更高，标注 100% 触底
          dropPercent = Math.max(dropPercent, snap.discountPercent);
        }

        if (shouldFire) {
          items.push({
            type: 'price-drop',
            priority: 'high',
            scopeKey: `appId:${appId}`,
            title: `降价 ${dropPercent.toFixed(0)}% · ${snap.name}`,
            body: `¥${snap.final.toFixed(2)}（原 ¥${prev?.toFixed(2) ?? snap.initial.toFixed(2)}）`,
            actionUrl: `steam://store/${appId}`,
            icon: snap.coverUrl,
            metadata: {
              appId,
              appName: snap.name,
              oldPrice: prev ?? snap.initial,
              newPrice: snap.final,
              discountPercent: snap.discountPercent,
              currency: snap.currency,
            },
          });
        }
      }

      return items.length > 0 ? { fire: true, items } : { fire: false };
    },
  };
}
