/**
 * AI 价格预测服务
 *
 * 5 种预测模式:
 *   - seasonal:基于 Steam 官方促销日历
 *   - trend:基于历史折扣间隔 + 幅度趋势
 *   - lowest:史低突破可能性 + 时机
 *   - review:评价动量 + 折扣力度
 *   - similar:匹配相似历史片段
 */

import { safeParseAiJson } from '../lib/aiJsonParse';
import { getOrCreateTranslation } from '../lib/ai-translation-cache';
import { getAiConfig, callAiApi } from '../lib/aiClient';
import type { HistoryPriceData } from './itadHistoryPrice';

export type PredictMode = 'seasonal' | 'trend' | 'lowest' | 'review' | 'similar';

export interface PredictModeConfig {
  key: PredictMode;
  name: string;
  desc: string;
}

export const PREDICT_MODES: PredictModeConfig[] = [
  { key: 'seasonal', name: '季节性预测', desc: '基于 Steam 官方促销活动日历(夏/秋/冬/春)预测下一次折扣时机' },
  { key: 'trend', name: '趋势预测', desc: '基于历史折扣的间隔周期和幅度趋势,预测下次折扣的可能百分比和价格' },
  { key: 'lowest', name: '史低预测', desc: '预测游戏达到或突破历史最低价的可能性和时机' },
  { key: 'review', name: '评价动量', desc: '结合游戏口碑变化趋势评估未来折扣力度' },
  { key: 'similar', name: '相似历史', desc: '匹配游戏价格历史中的相似片段预测折扣模式' },
];

/** 预测模型单项 */
export interface PredictModelResult {
  mode: PredictMode;
  mode_name: string;
  prediction: string;
  discount_percent: number;
  predicted_price: number;
  currency: string;
  days_until: number;
  target_date: string;
  confidence: number;
  sale_event?: string;
  detail: string;
  indicators: Record<string, number | string>;
}

export interface BestBuy {
  recommendation: string;
  best_time: string;
  best_price: number;
  wait_days: number;
  urgency: 'low' | 'medium' | 'high';
}

export interface PricePrediction {
  models: PredictModelResult[];
  best_buy: BestBuy;
}

const FALLBACK_PREDICT_PROMPT = `# 角色
你是一位精通 Steam 平台价格分析和游戏行业趋势的数据科学家。基于游戏的历史折扣数据和 Steam 促销活动节点,使用多种预测模型对游戏价格走势进行预测分析。

# 任务
根据输入的游戏价格历史数据、折扣记录和发行信息,使用用户选定的预测模式进行分析,输出结构化的预测结果。

## 预测模式说明
用户已启用以下预测模式:
{PREDICT_MODES}

### seasonal(季节性折扣预测)
基于 Steam 官方促销活动日历(夏促 6-7 月 / 秋促 11 月底 / 冬促 12 月底 / 春促 3 月)预测下一次折扣时机。

### trend(价格趋势预测)
基于历史折扣的间隔周期和幅度趋势,预测下次折扣的可能百分比和价格。

### lowest(史低突破预测)
预测游戏达到或突破历史最低价的可能性和时机。

### review(评价动量预测)
结合游戏口碑变化趋势评估未来折扣力度。

### similar(相似历史预测)
匹配游戏价格历史中的相似片段预测折扣模式。

# 输出格式
严格按以下 JSON 格式输出,不要输出任何其他文字。

{"models":[{"mode":"seasonal","mode_name":"模式名称","prediction":"预测摘要","discount_percent":50,"predicted_price":134.00,"currency":"CNY","days_until":46,"target_date":"2026-08-27","confidence":92,"sale_event":"秋季特卖","detail":"详细分析","indicators":{}}],"best_buy":{"recommendation":"购买建议","best_time":"最佳时间","best_price":134.00,"wait_days":46,"urgency":"medium"}}

# 输入数据
- 游戏名称:{GAME_NAME}
- 应用 ID:{APP_ID}
- 发行日期:{RELEASE_DATE}
- 当前日期:{CURRENT_DATE}
- 当前价格:{CURRENT_PRICE} {CURRENCY}
- 原价:{ORIGINAL_PRICE} {CURRENCY}

## 历史折扣记录:
{DISCOUNT_RECORDS}

## 完整价格历史:
{PRICE_HISTORY}

# 注意事项
- 基于数据客观分析,不要编造数据。
- confidence 反映数据支撑程度:样本充足且规律明显时高分,不足时低分。
- best_buy 应综合所有模式给出最优建议。
- 输出必须是合法 JSON。`;

/** 调用 AI 价格预测 */
export async function callAiPricePredict(
  historyData: HistoryPriceData,
  gameName: string,
  appId: string | number,
  currentPrice?: number,
  originalPrice?: number,
  enabledModes: PredictMode[] = ['seasonal', 'trend', 'lowest'],
): Promise<PricePrediction> {
  const ai = await getAiConfig();
  const apiKey = ai.openaiApiKey || ai.geminiApiKey;
  if (!apiKey) throw new Error('未配置 AI API Key,请在设置中配置');

  let prompt = FALLBACK_PREDICT_PROMPT;

  // 启用的模式说明
  const modesText = enabledModes
    .map((m) => PREDICT_MODES.find((p) => p.key === m))
    .filter(Boolean)
    .map((m) => `- ${m!.key}(${m!.name}):${m!.desc}`)
    .join('\n');

  // 折扣记录文本
  const discounts = historyData.discounts || [];
  const discountRecords = discounts
    .map((d) => {
      const dateStr = d.date ? new Date(d.date).toLocaleDateString('zh-CN') : '—';
      const daysStr = d.daysFromRelease != null ? `距发行 ${d.daysFromRelease} 天` : '';
      return `- ${dateStr} | -${d.cut}% | ${d.currency}${d.price.toFixed(2)} | 原价 ${d.currency}${d.regular.toFixed(2)} | ${daysStr}`;
    })
    .join('\n') || '无折扣记录';

  // 价格历史
  const history = historyData.history || [];
  const priceHistory = history
    .slice(0, 20)
    .map((h) => {
      const dateStr = h.date ? new Date(h.date).toLocaleDateString('zh-CN') : '—';
      return `- ${dateStr} | ${h.cut > 0 ? '-' + h.cut + '%' : '原价'} | ${h.currency}${h.price.toFixed(2)} | 原价 ${h.currency}${h.regular.toFixed(2)}`;
    })
    .join('\n') || '无价格历史';

  // 填充
  const currentDate = new Date().toISOString().split('T')[0];
  const currency = (history[0] || discounts[0] || {}).currency || 'CNY';
  prompt = prompt
    .replace(/\{PREDICT_MODES\}/g, modesText || '- seasonal(季节性预测)')
    .replace(/\{GAME_NAME\}/g, gameName || historyData.gameTitle || '未知游戏')
    .replace(/\{APP_ID\}/g, String(appId || ''))
    .replace(/\{RELEASE_DATE\}/g, historyData.releaseDate || '未知')
    .replace(/\{CURRENT_DATE\}/g, currentDate)
    .replace(/\{CURRENT_PRICE\}/g, String(currentPrice || '—'))
    .replace(/\{ORIGINAL_PRICE\}/g, String(originalPrice || '—'))
    .replace(/\{CURRENCY\}/g, currency)
    .replace(/\{DISCOUNT_RECORDS\}/g, discountRecords)
    .replace(/\{PRICE_HISTORY\}/g, priceHistory);

  // 缓存键(基于数据快照)
  const cacheSource = `predict:${appId}:${enabledModes.join(',')}:${discounts.length}:${history.length}:${currentDate}`;
  const targetLang = 'zh-CN';

  const translatedText = await getOrCreateTranslation(
    cacheSource,
    targetLang,
    ai.modelName || 'unknown',
    async () => {
      const content = await callAiApi(prompt, ai, apiKey as string, { temperature: 0.4, maxTokens: 3000 });
      const parsed = safeParseAiJson<PricePrediction>(content, '{');
      if (!parsed) throw new Error('AI 返回格式无法解析');
      return JSON.stringify(parsed);
    },
  );

  try {
    return JSON.parse(translatedText) as PricePrediction;
  } catch {
    throw new Error('缓存内容损坏');
  }
}


