/**
 * AI 价格预测面板
 *
 * 解开 LowPricePage 第 351 行 TODO：
 *   - 从低价游戏列表中取性价比最高的游戏（或用户选择）
 *   - 调用 fetchHistoryPrices（已集成 CheapShark 免 Key fallback）
 *   - 调用 callAiPricePredict 获取 AI 预测
 *   - 展示预测模型结果 + 购买建议
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { ScrollReveal } from '@/components/animations';
import { HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import { fetchHistoryPrices, type HistoryPriceData } from '@/services/itadHistoryPrice';
import {
  callAiPricePredict,
  type PredictMode,
  type PricePrediction,
  type PredictModelResult,
} from '@/services/aiPricePredict';
import {
  Brain,
  Sparkles,
  TrendingUp,
  Calendar,
  Target,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Clock,
  Zap,
} from 'lucide-react';

interface AiPricePredictPanelProps {
  /** 候选游戏列表（已排序，第一个为最佳性价比） */
  games: Array<{
    appId: number;
    name: string;
    currentPrice: number;
    discount: number;
    historicalLow: number | null;
    valueScore: number;
  }>;
}

const URGENCY_CONFIG = {
  low: { color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/20', label: '不急', icon: Clock },
  medium: { color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/20', label: '可等', icon: Calendar },
  high: { color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', label: '速入', icon: Zap },
};

const MODE_ICONS: Record<string, typeof TrendingUp> = {
  seasonal: Calendar,
  trend: TrendingUp,
  lowest: Target,
  review: Sparkles,
  similar: Brain,
};

export function AiPricePredictPanel({ games }: AiPricePredictPanelProps) {
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<PricePrediction | null>(null);
  const [historyData, setHistoryData] = useState<HistoryPriceData | null>(null);
  const [expandedModel, setExpandedModel] = useState<string | null>(null);
  const [enabledModes] = useState<PredictMode[]>(['seasonal', 'trend', 'lowest']);

  // ── 请求取消 & 卸载保护 ──
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  // 默认选性价比最高的游戏
  useEffect(() => {
    if (games.length > 0 && selectedAppId === null) {
      setSelectedAppId(games[0].appId);
    }
  }, [games, selectedAppId]);

  const selectedGame = games.find((g) => g.appId === selectedAppId) || null;

  const handlePredict = useCallback(async () => {
    if (!selectedGame) return;
    // 取消上一个请求
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 60000);

    setLoading(true);
    setError(null);
    setPrediction(null);
    setHistoryData(null);

    try {
      // 1. 获取历史价格（ITAD → CheapShark → AugmentedSteam fallback 链）
      const history = await fetchHistoryPrices(selectedGame.appId);
      if (controller.signal.aborted) return;
      if (mountedRef.current) setHistoryData(history);

      // 2. 调用 AI 预测
      const originalPrice = selectedGame.currentPrice > 0 && selectedGame.discount > 0
        ? selectedGame.currentPrice / (1 - selectedGame.discount / 100)
        : selectedGame.currentPrice;

      const result = await callAiPricePredict(
        history,
        selectedGame.name,
        selectedGame.appId,
        selectedGame.currentPrice,
        originalPrice,
        enabledModes,
      );
      if (controller.signal.aborted) return;
      if (mountedRef.current) setPrediction(result);
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) return;
      const msg = err instanceof Error
        ? (err.name === 'AbortError' ? '请求已取消或超时' : err.message)
        : '未知错误';
      if (mountedRef.current) setError(msg);
    } finally {
      clearTimeout(timeout);
      if (mountedRef.current) setLoading(false);
    }
  }, [selectedGame, enabledModes]);

  if (games.length === 0) return null;

  return (
    <ScrollReveal delay={0.08}>
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        {/* ── 标题栏 ── */}
        <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-violet-500/5 to-transparent px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-violet">
              <Brain size={18} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold">AI 价格预测</h2>
              <p className="text-xs text-muted-foreground">
                基于历史价格数据预测最佳购买时机
              </p>
            </div>
          </div>
          {historyData && (
            <span className={cn(
              'rounded-full px-2.5 py-1 text-xs font-medium border',
              historyData.source === 'itad' && 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
              historyData.source === 'cheapshark' && 'bg-sky-500/10 text-sky-400 border-sky-500/20',
              historyData.source === 'aug' && 'bg-amber-500/10 text-amber-400 border-amber-500/20',
              historyData.source === 'error' && 'bg-rose-500/10 text-rose-400 border-rose-500/20',
            )}>
              数据源: {historyData.source === 'itad' ? 'ITAD' : historyData.source === 'cheapshark' ? 'CheapShark' : historyData.source === 'aug' ? 'AugmentedSteam' : '错误'}
            </span>
          )}
        </div>

        {/* ── 游戏选择 + 预测按钮 ── */}
        <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex-1">
            <label className="mb-1.5 block text-xs text-muted-foreground">选择游戏</label>
            <select
              value={selectedAppId ?? ''}
              onChange={(e) => {
                setSelectedAppId(Number(e.target.value));
                setPrediction(null);
                setHistoryData(null);
                setError(null);
              }}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary transition-colors"
            >
              {games.slice(0, 20).map((g) => (
                <option key={g.appId} value={g.appId}>
                  {g.name} (¥{g.currentPrice.toFixed(0)} / -{g.discount}% / 评分 {g.valueScore})
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={handlePredict}
            disabled={loading || !selectedGame}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all',
              loading
                ? 'cursor-not-allowed bg-muted text-muted-foreground'
                : 'bg-violet-600 text-white hover:bg-violet-700 active:scale-95',
            )}
          >
            {loading ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                分析中...
              </>
            ) : (
              <>
                <Sparkles size={14} />
                获取 AI 预测
              </>
            )}
          </button>
        </div>

        {/* ── 错误提示 ── */}
        {error && (
          <div className="mx-5 mb-4 flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2.5">
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-rose-400" />
            <div>
              <p className="text-sm font-medium text-rose-400">预测失败</p>
              <p className="text-xs text-muted-foreground">{error}</p>
            </div>
          </div>
        )}

        {/* ── 历史数据摘要 ── */}
        {historyData && historyData.lowest && (
          <div className="mx-5 mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <HoverCard glowColor="rgba(139,92,246,0.10)">
              <div className="p-3 text-center">
                <p className="text-xs text-muted-foreground">历史最低</p>
                <p className="mt-1 text-lg font-bold text-emerald-400">
                  ¥{historyData.lowest.price.toFixed(2)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {historyData.lowest.date ? new Date(historyData.lowest.date).toLocaleDateString('zh-CN') : '—'}
                </p>
              </div>
            </HoverCard>
            <HoverCard glowColor="rgba(139,92,246,0.10)">
              <div className="p-3 text-center">
                <p className="text-xs text-muted-foreground">折扣记录</p>
                <p className="mt-1 text-lg font-bold">
                  {historyData.discounts.length}
                </p>
                <p className="text-xs text-muted-foreground">次</p>
              </div>
            </HoverCard>
            <HoverCard glowColor="rgba(139,92,246,0.10)">
              <div className="p-3 text-center">
                <p className="text-xs text-muted-foreground">价格序列</p>
                <p className="mt-1 text-lg font-bold">
                  {historyData.history.length}
                </p>
                <p className="text-xs text-muted-foreground">个数据点</p>
              </div>
            </HoverCard>
            <HoverCard glowColor="rgba(139,92,246,0.10)">
              <div className="p-3 text-center">
                <p className="text-xs text-muted-foreground">当前 vs 史低</p>
                <p className="mt-1 text-lg font-bold">
                  {selectedGame?.historicalLow && selectedGame.historicalLow > 0
                    ? `${(((selectedGame.currentPrice - historyData.lowest.price) / historyData.lowest.price) * 100).toFixed(0)}%`
                    : '—'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedGame && historyData.lowest.price > 0 && selectedGame.currentPrice <= historyData.lowest.price
                    ? '已达史低'
                    : '高于史低'}
                </p>
              </div>
            </HoverCard>
          </div>
        )}

        {/* ── 预测结果 ── */}
        {prediction && (
          <div className="space-y-4 px-5 pb-5">
            {/* 最佳购买建议 */}
            {prediction.best_buy && (
              <div className={cn(
                'rounded-xl border p-4',
                URGENCY_CONFIG[prediction.best_buy.urgency].bg,
                URGENCY_CONFIG[prediction.best_buy.urgency].border,
              )}>
                <div className="flex items-start gap-3">
                  <div className={cn(
                    'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg',
                    URGENCY_CONFIG[prediction.best_buy.urgency].bg,
                  )}>
                    {(() => {
                      const Icon = URGENCY_CONFIG[prediction.best_buy.urgency].icon;
                      return <Icon size={16} className={URGENCY_CONFIG[prediction.best_buy.urgency].color} />;
                    })()}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-bold',
                        URGENCY_CONFIG[prediction.best_buy.urgency].bg,
                        URGENCY_CONFIG[prediction.best_buy.urgency].color,
                      )}>
                        {URGENCY_CONFIG[prediction.best_buy.urgency].label}
                      </span>
                      <span className="text-sm font-bold">购买建议</span>
                    </div>
                    <p className="mt-1.5 text-sm">{prediction.best_buy.recommendation}</p>
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                      <span>最佳时机: {prediction.best_buy.best_time}</span>
                      {prediction.best_buy.best_price > 0 && (
                        <span>预期价格: ¥{prediction.best_buy.best_price.toFixed(2)}</span>
                      )}
                      {prediction.best_buy.wait_days > 0 && (
                        <span>建议等待: {prediction.best_buy.wait_days} 天</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 预测模型列表 */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                预测模型 ({prediction.models.length})
              </p>
              {prediction.models.map((model) => (
                <ModelResultCard
                  key={model.mode}
                  model={model}
                  expanded={expandedModel === model.mode}
                  onToggle={() => setExpandedModel(
                    expandedModel === model.mode ? null : model.mode,
                  )}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── 空状态提示 ── */}
        {!prediction && !loading && !error && (
          <div className="px-5 pb-5 text-center text-sm text-muted-foreground">
            <Brain size={32} className="mx-auto mb-2 opacity-30" />
            选择一款游戏并点击「获取 AI 预测」
            <br />
            系统将基于历史价格数据分析最佳购买时机
          </div>
        )}
      </div>
    </ScrollReveal>
  );
}

/* ══════════════════════════════════════════════════════════
   子组件:单个预测模型结果卡片
   ══════════════════════════════════════════════════════════ */

function ModelResultCard({
  model,
  expanded,
  onToggle,
}: {
  model: PredictModelResult;
  expanded: boolean;
  onToggle: () => void;
}) {
  const Icon = MODE_ICONS[model.mode] || Brain;
  const confidenceColor =
    model.confidence >= 70 ? 'text-emerald-400' :
    model.confidence >= 40 ? 'text-amber-400' :
    'text-rose-400';

  return (
    <div className="rounded-lg border border-border bg-background/50 overflow-hidden">
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/30"
      >
        <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-violet-500/10">
          <Icon size={14} className="text-violet-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{model.mode_name}</span>
            <span className={cn('text-xs font-bold', confidenceColor)}>
              {model.confidence}%
            </span>
          </div>
          <p className="truncate text-xs text-muted-foreground">{model.prediction}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-3 text-xs">
          {model.predicted_price > 0 && (
            <span className="font-bold text-emerald-400">¥{model.predicted_price.toFixed(0)}</span>
          )}
          {model.discount_percent > 0 && (
            <span className="text-muted-foreground">-{model.discount_percent}%</span>
          )}
          {model.days_until > 0 && (
            <span className="text-muted-foreground">{model.days_until}天后</span>
          )}
          {expanded ? <ChevronUp size={14} className="text-muted-foreground" /> : <ChevronDown size={14} className="text-muted-foreground" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">{model.detail}</p>
          {model.sale_event && (
            <div className="mt-2 flex items-center gap-1.5 text-xs">
              <Calendar size={12} className="text-violet-400" />
              <span className="text-muted-foreground">促销活动:</span>
              <span className="font-medium">{model.sale_event}</span>
            </div>
          )}
          {model.target_date && (
            <div className="mt-1 flex items-center gap-1.5 text-xs">
              <Target size={12} className="text-violet-400" />
              <span className="text-muted-foreground">目标日期:</span>
              <span className="font-medium">{model.target_date}</span>
            </div>
          )}
          {Object.keys(model.indicators).length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(model.indicators).map(([key, value]) => (
                <div key={key} className="rounded-md bg-muted/20 px-2.5 py-1.5">
                  <p className="text-xs text-muted-foreground">{key}</p>
                  <p className="text-sm font-medium">{String(value)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
