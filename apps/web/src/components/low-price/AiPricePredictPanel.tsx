/**
 * AI 价格预测面板
 *
 * - 5 模式勾选(seasonal/trend/lowest/review/similar)
 * - 调用 AI 生成多模式预测 + best_buy 建议
 * - 模型结果卡片 + 最佳购买建议
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, CheckCircle2, AlertCircle, Target, Zap, RefreshCw } from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import {
  callAiPricePredict,
  PREDICT_MODES,
  type PredictMode,
  type PricePrediction,
  type PredictModelResult,
} from '../../services/aiPricePredict';
import type { HistoryPriceData } from '../../services/itadHistoryPrice';

interface AiPricePredictPanelProps {
  appId: number;
  gameName: string;
  historyData: HistoryPriceData;
  currentPrice?: number;
  originalPrice?: number;
  className?: string;
}

const URGENCY_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  high: { label: '高', color: 'text-red-300', bg: 'bg-red-500/20' },
  medium: { label: '中', color: 'text-amber-300', bg: 'bg-amber-500/20' },
  low: { label: '低', color: 'text-emerald-300', bg: 'bg-emerald-500/20' },
};

export function AiPricePredictPanel({
  appId,
  gameName,
  historyData,
  currentPrice,
  originalPrice,
  className,
}: AiPricePredictPanelProps) {
  const [enabledModes, setEnabledModes] = useState<PredictMode[]>(['seasonal', 'trend', 'lowest']);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PricePrediction | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggleMode(m: PredictMode) {
    setEnabledModes((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m],
    );
  }

  async function handlePredict() {
    if (loading || enabledModes.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const r = await callAiPricePredict(
        historyData,
        gameName,
        appId,
        currentPrice,
        originalPrice,
        enabledModes,
      );
      setResult(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className={cn('relative overflow-hidden p-4', className)}>
      <div className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.15)_0%,transparent_60%)]" />
      <div className="relative z-10">
        <div className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles size={14} className="text-violet-300" />
          AI 价格预测分析
        </div>

        {/* 模式选择 */}
        <div className="mb-3 space-y-1.5">
          <div className="text-[10px] font-medium text-muted-foreground">预测模式(可多选)</div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {PREDICT_MODES.map((m) => {
              const checked = enabledModes.includes(m.key);
              return (
                <button
                  key={m.key}
                  onClick={() => toggleMode(m.key)}
                  className={cn(
                    'flex items-start gap-2 rounded-md border p-2 text-left text-xs transition-all',
                    checked
                      ? 'border-violet-500/40 bg-violet-500/10 text-white'
                      : 'border-white/5 bg-white/[0.02] text-muted-foreground hover:border-white/10',
                  )}
                >
                  <div
                    className={cn(
                      'mt-0.5 h-3 w-3 shrink-0 rounded-sm border',
                      checked ? 'border-violet-400 bg-violet-500' : 'border-white/20',
                    )}
                  >
                    {checked && (
                      <CheckCircle2 size={10} className="text-white" strokeWidth={3} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{m.name}</div>
                    <div className="mt-0.5 text-[9px] leading-relaxed opacity-70">
                      {m.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 触发按钮 */}
        <Button
          onClick={handlePredict}
          disabled={loading || enabledModes.length === 0 || !historyData.history?.length}
          className="w-full gap-2 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white hover:from-violet-600 hover:to-fuchsia-600"
        >
          {loading ? (
            <>
              <div className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
              AI 分析中...
            </>
          ) : (
            <>
              <Zap size={13} />
              {result ? '重新分析' : '开始 AI 价格预测'}
            </>
          )}
        </Button>

        {(!historyData.history || historyData.history.length === 0) && (
          <div className="mt-2 text-center text-[10px] text-amber-400">
            需要先获取历史价格数据才能预测
          </div>
        )}

        {/* 错误展示 */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-3 rounded-lg border border-red-500/20 bg-red-500/5 p-2.5"
            >
              <div className="flex items-start gap-2 text-xs text-red-300">
                <AlertCircle size={12} className="mt-0.5 shrink-0" />
                <div>
                  <div className="font-medium">预测失败</div>
                  <div className="mt-0.5 text-[10px] text-red-400/80">{error}</div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 预测结果 */}
        {result && (
          <div className="mt-4 space-y-3">
            {/* 最佳购买建议 */}
            {result.best_buy && (
              <BestBuyCard buy={result.best_buy} />
            )}
            {/* 模型结果 */}
            <div className="space-y-2">
              {result.models.map((m, i) => (
                <ModelCard key={i} model={m} />
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-white/5 pt-2 text-[10px] text-muted-foreground">
              <span>由 AI 生成 · 仅供参考</span>
              <button
                onClick={handlePredict}
                disabled={loading}
                className="flex items-center gap-1 text-violet-300 hover:text-violet-200"
              >
                <RefreshCw size={9} />
                重新分析
              </button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

function BestBuyCard({ buy }: { buy: PricePrediction['best_buy'] }) {
  const cfg = URGENCY_CONFIG[buy.urgency] || URGENCY_CONFIG.medium;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg border border-violet-500/30 bg-gradient-to-br from-violet-500/[0.12] to-fuchsia-500/[0.04] p-3"
    >
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
        <Target size={12} className="text-violet-300" />
        最佳购买建议
      </div>
      <div className="text-sm font-bold text-white">{buy.recommendation}</div>
      <div className="mt-1.5 grid grid-cols-2 gap-2 text-[10px]">
        <div>
          <div className="text-muted-foreground">最佳时间</div>
          <div className="mt-0.5 font-medium text-white">{buy.best_time}</div>
        </div>
        <div>
          <div className="text-muted-foreground">预计价格</div>
          <div className="mt-0.5 font-medium text-emerald-300">¥{buy.best_price.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-muted-foreground">等待天数</div>
          <div className="mt-0.5 font-medium text-white">{buy.wait_days} 天</div>
        </div>
        <div>
          <div className="text-muted-foreground">紧急程度</div>
          <div className="mt-0.5">
            <span className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold', cfg.bg, cfg.color)}>
              {cfg.label}
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function ModelCard({ model }: { model: PredictModelResult }) {
  const conf = Math.round(model.confidence);
  const confColor = conf >= 80 ? 'text-emerald-300' : conf >= 60 ? 'text-amber-300' : 'text-slate-300';

  return (
    <motion.div
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      className="rounded-lg border border-white/5 bg-white/[0.02] p-2.5"
    >
      <div className="mb-1.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-violet-300">
            {model.mode_name}
          </span>
          {model.sale_event && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
              {model.sale_event}
            </span>
          )}
        </div>
        <span className={cn('text-[10px] font-bold tabular-nums', confColor)}>
          {conf}%
        </span>
      </div>
      <div className="mb-1 text-xs text-white">{model.prediction}</div>
      <div className="grid grid-cols-3 gap-2 text-[10px]">
        <div>
          <div className="text-muted-foreground">预测折扣</div>
          <div className="mt-0.5 font-bold text-amber-300">-{model.discount_percent}%</div>
        </div>
        <div>
          <div className="text-muted-foreground">预测价格</div>
          <div className="mt-0.5 font-bold text-emerald-300">
            {model.currency}{model.predicted_price.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-muted-foreground">等待</div>
          <div className="mt-0.5 font-medium text-white">
            {model.days_until} 天
          </div>
        </div>
      </div>
      {model.detail && (
        <div className="mt-1.5 line-clamp-3 text-[10px] leading-relaxed text-muted-foreground">
          {model.detail}
        </div>
      )}
    </motion.div>
  );
}
