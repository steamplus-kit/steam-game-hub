import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameRecord, ReviewRecord } from '../../db/types';
import { usePriceStore, useReviewStore } from '../../store';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  Clock,
  Star,
  DollarSign,
  ExternalLink,
  Play,
  ThumbsUp,
  Tag,
  Building2,
  Calendar,
  Gamepad2,
  Loader2,
} from 'lucide-react';

// ── 评分等级映射（

/** Steam review_score (0-9) -> 中文描述 */
const REVIEW_SCORE_MAP: Record<number, string> = {
  0: '暂无评测', 1: '差评如潮', 2: '多半差评', 3: '褒贬不一', 4: '褒贬不一',
  5: '多半好评', 6: '好评如潮', 7: '特别好评', 8: '特别好评', 9: '好评如潮',
};

/** 英文评分描述 -> 中文映射 */
const SCORE_DESC_CN_MAP: Record<string, string> = {
  'Overwhelmingly Positive': '好评如潮',
  'Very Positive': '特别好评',
  'Mostly Positive': '多半好评',
  'Positive': '好评',
  'Mixed': '褒贬不一',
  'Mostly Negative': '多半差评',
  'Negative': '差评',
  'Very Negative': '差评如潮',
  'Overwhelmingly Negative': '差评如潮',
  'No user reviews': '暂无评测',
};

// ── Reviews API 内存缓存 + 请求去重 ──

const reviewFetchCache = new Map<number, ReviewRecord>();
const pendingReviewRequests = new Map<number, Promise<ReviewRecord | null>>();

/**
 * 通过 Steam Reviews API 获取游戏评测数据
 *
 *
 * Web 形态走 Vite proxy (/api/steamstore -> store.steampowered.com)。
 * Tauri 形态下同样走 proxy（由 Vite dev server 或构建后的静态资源代理处理）。
 *
 * @param appId Steam App ID
 * @returns ReviewRecord 或 null
 */
async function fetchReviewFromAPI(appId: number): Promise<ReviewRecord | null> {
  // 检查内存缓存
  const cached = reviewFetchCache.get(appId);
  if (cached) return cached;

  // 检查是否有进行中的请求（去重）
  const pending = pendingReviewRequests.get(appId);
  if (pending) return pending;

  const request = doFetchReview(appId);
  pendingReviewRequests.set(appId, request);

  try {
    return await request;
  } finally {
    pendingReviewRequests.delete(appId);
  }
}

async function doFetchReview(appId: number): Promise<ReviewRecord | null> {
  try {
    // Web 形态走 Vite proxy: /api/steamstore/appreviews/{appid}
    // Tauri 形态同样可用（Vite 内置 proxy 或 Tauri 自定义协议代理）
    const url = `/api/steamstore/appreviews/${appId}?json=1&language=all&num_per_page=1`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      console.warn(`[GameDetail] Reviews API HTTP ${response.status} for app ${appId}`);
      return null;
    }

    const data = await response.json();

    if (data.success !== 1 || !data.query_summary) {
      console.warn(`[GameDetail] Invalid reviews response for app ${appId}`);
      return null;
    }

    const qs = data.query_summary;
    const totalPositive = qs.total_positive || 0;
    const totalNegative = qs.total_negative || 0;
    const totalReviews = qs.total_reviews || (totalPositive + totalNegative);
    const positiveRate = totalReviews > 0
      ? Math.round((totalPositive / totalReviews) * 10000) / 100
      : 0;
    const desc = qs.review_score_desc || 'No user reviews';
    const score = qs.review_score ?? 0;

    const record: ReviewRecord = {
      appId,
      totalPositive,
      totalNegative,
      totalReviews,
      positiveRate,
      reviewScore: score,
      reviewScoreDesc: desc,
      reviewScoreDescCn: SCORE_DESC_CN_MAP[desc] || REVIEW_SCORE_MAP[score] || '未知',
      updatedAt: Date.now(),
      source: 'internal-api',
    };

    // 写入内存缓存
    reviewFetchCache.set(appId, record);

    return record;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    console.warn(`[GameDetail] Failed to fetch reviews for app ${appId}:`, err);
    return null;
  }
}

// ── 组件 ──

interface GameDetailPopoverProps {
  game: GameRecord;
  open: boolean;
  onClose: () => void;
}

/** 获取评测等级对应的色值 */
function getReviewColor(positiveRate: number): { bar: string; text: string; badge: 'success' | 'warning' | 'danger' } {
  if (positiveRate >= 70) return { bar: 'bg-success', text: 'text-success', badge: 'success' };
  if (positiveRate >= 40) return { bar: 'bg-warning', text: 'text-warning', badge: 'warning' };
  return { bar: 'bg-danger', text: 'text-danger', badge: 'danger' };
}

/** 格式化价格显示 */
function formatPrice(price: number | null): string {
  if (price === null || price === undefined) return '暂无价格';
  return `¥${price.toFixed(2)}`;
}

/** 格式化日期 */
function formatDate(isoDate: string | undefined): string {
  if (!isoDate) return '未知';
  try {
    const d = new Date(isoDate);
    return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    return '未知';
  }
}

export function GameDetailPopover({ game, open, onClose }: GameDetailPopoverProps) {
  const getPriceByAppId = usePriceStore((s) => s.getPriceByAppId);
  const getReviewByAppId = useReviewStore((s) => s.getReviewByAppId);
  const upsertReview = useReviewStore((s) => s.upsertReview);

  const priceData = useMemo(() => getPriceByAppId(game.appId), [getPriceByAppId, game.appId]);

  // ── 评测数据：优先从 store 缓存读取，缺失时按需从 API 获取 ──
  const storeReview = useMemo(() => getReviewByAppId(game.appId), [getReviewByAppId, game.appId]);
  const [fetchedReview, setFetchedReview] = useState<ReviewRecord | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);

  const reviewData = storeReview ?? fetchedReview;

  useEffect(() => {
    if (!open) return;
    // 如果 store 中已有数据，跳过网络请求
    if (storeReview) return;

    let cancelled = false;
    setReviewLoading(true);
    setFetchedReview(null);

    fetchReviewFromAPI(game.appId)
      .then((result) => {
        if (cancelled || !result) return;
        setFetchedReview(result);
        // 持久化到 reviewStore（同时写入 Dexie）
        upsertReview(result);
      })
      .finally(() => {
        if (!cancelled) setReviewLoading(false);
      });

    return () => { cancelled = true; };
  }, [open, game.appId, storeReview, upsertReview]);

  const coverUrl = game.appId > 0
    ? `https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/capsule_616x353.jpg`
    : '';
  const storeUrl = game.appId > 0
    ? `https://store.steampowered.com/app/${game.appId}`
    : '';
  const gameName = game.name.cn || game.name.en || (game.appId > 0 ? `App ${game.appId}` : '未知游戏');

  const reviewColor = reviewData ? getReviewColor(reviewData.positiveRate) : null;

  // 取前 5 个最便宜区域价格
  const regionPriceList = useMemo(() => {
    if (!priceData?.regionPrices) return [];
    return Object.entries(priceData.regionPrices)
      .map(([, v]) => v)
      .filter((r) => r.price_cny !== null && r.price_cny !== undefined)
      .sort((a, b) => (a.price_cny ?? Infinity) - (b.price_cny ?? Infinity))
      .slice(0, 5);
  }, [priceData]);

  const handleStoreClick = useCallback(() => {
    if (storeUrl) {
      window.open(storeUrl, '_blank', 'noopener,noreferrer');
    }
  }, [storeUrl]);

  // ── 启动游戏：通过隐藏 <a> 元素触发 steam:// 协议，避免弹窗拦截 ──
  const launchLinkRef = useRef<HTMLAnchorElement>(null);

  const handleLaunchClick = useCallback(() => {
    // 方案 1: 优先尝试通过隐藏链接点击触发（不被 popup blocker 拦截）
    const link = launchLinkRef.current;
    if (link) {
      link.href = `steam://run/${game.appId}`;
      link.click();
      return;
    }
    // 方案 2: fallback — 直接设置 location.href
    window.location.href = `steam://run/${game.appId}`;
  }, [game.appId]);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg gap-0 p-0 overflow-hidden border-border bg-card">
        <DialogTitle className="sr-only">{gameName}</DialogTitle>
        {/* 隐藏的 steam:// 协议链接，用于触发游戏启动 */}
        <a ref={launchLinkRef} className="hidden" aria-hidden="true" />
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.25, ease: [0.25, 0.46, 0.45, 0.94] }}
            >
              {/* ====== Header: 封面图 + 渐变遮罩 + 游戏名称 ====== */}
              <div className="relative h-48 w-full overflow-hidden sm:h-56">
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt={gameName}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
                    <Gamepad2 size={48} className="opacity-30" />
                  </div>
                )}
                {/* 底部渐变遮罩 */}
                <div className="absolute inset-0 bg-gradient-to-t from-card via-card/60 to-transparent" />
                {/* 游戏名称 */}
                <div className="absolute bottom-0 left-0 w-full px-5 pb-3">
                  <h2 className="text-lg font-bold leading-tight text-foreground drop-shadow-md sm:text-xl">
                    {gameName}
                  </h2>
                </div>
              </div>

              {/* ====== Quick Stats 行 ====== */}
              <div className="flex flex-wrap items-center gap-3 px-5 py-3">
                {/* 游玩时长 */}
                {game.playtime !== undefined && game.playtime > 0 && (
                  <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Clock size={14} className="text-primary" />
                    <span>{Math.round(game.playtime / 60)} 小时</span>
                  </div>
                )}
                {/* 评分 */}
                {reviewData ? (
                  <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <ThumbsUp size={14} className={reviewColor?.text} />
                    <span className={reviewColor?.text}>{reviewData.positiveRate}%</span>
                    <span className="text-xs text-muted-foreground/70">好评率</span>
                  </div>
                ) : reviewLoading ? (
                  <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Loader2 size={14} className="animate-spin text-primary" />
                    <span className="text-xs">加载评测中...</span>
                  </div>
                ) : null}
                {/* 价格 */}
                {priceData && priceData.currentPrice !== null && (
                  <div className="flex items-center gap-1.5 text-sm">
                    <DollarSign size={14} className="text-primary" />
                    <span className="font-medium text-foreground">
                      {formatPrice(priceData.currentPrice)}
                    </span>
                    {priceData.currentDiscount > 0 && (
                      <Badge variant="danger" className="ml-1 px-1.5 py-0 text-xs font-bold">
                        -{priceData.currentDiscount}%
                      </Badge>
                    )}
                  </div>
                )}
              </div>

              {/* ====== 游戏信息 ====== */}
              <div className="px-5 pb-3">
                <div className="flex flex-wrap gap-2">
                  {game.type && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-secondary/50 px-2.5 py-1 text-xs text-muted-foreground">
                      <Gamepad2 size={12} />
                      <span>{game.type}</span>
                    </div>
                  )}
                  {game.publisher && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-secondary/50 px-2.5 py-1 text-xs text-muted-foreground">
                      <Building2 size={12} />
                      <span>{game.publisher}</span>
                    </div>
                  )}
                  {game.lastPlayed && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-secondary/50 px-2.5 py-1 text-xs text-muted-foreground">
                      <Calendar size={12} />
                      <span>最后游玩: {formatDate(game.lastPlayed)}</span>
                    </div>
                  )}
                  {game.genres && game.genres.length > 0 && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-secondary/50 px-2.5 py-1 text-xs text-muted-foreground">
                      <Tag size={12} />
                      <span>{game.genres.join(', ')}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* ====== 评测详情 ====== */}
              {reviewData ? (
                <div className="mx-5 mb-3 rounded-xl border border-border bg-secondary/30 p-4">
                  <h4 className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
                    <Star size={14} className="text-amber" />
                    用户评测
                    <Badge variant={reviewColor?.badge ?? 'secondary'} className="ml-auto text-xs">
                      {reviewData.reviewScoreDescCn}
                    </Badge>
                  </h4>
                  {/* 好评率进度条 */}
                  <div className="mb-2 h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn('h-full rounded-full transition-all', reviewColor?.bar)}
                      style={{ width: `${reviewData.positiveRate}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <ThumbsUp size={10} className="text-success" />
                      好评 {reviewData.totalPositive.toLocaleString()}
                    </span>
                    <span className="font-medium">{reviewData.totalReviews.toLocaleString()} 条评测</span>
                    <span className="flex items-center gap-1">
                      差评 {reviewData.totalNegative.toLocaleString()}
                      <ThumbsUp size={10} className="rotate-180 text-danger" />
                    </span>
                  </div>
                </div>
              ) : reviewLoading ? (
                <div className="mx-5 mb-3 rounded-xl border border-border bg-secondary/20 p-4">
                  <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 size={14} className="animate-spin text-primary" />
                    正在获取评测数据...
                  </div>
                </div>
              ) : (
                <div className="mx-5 mb-3 rounded-xl border border-dashed border-border bg-secondary/20 p-4 text-center text-xs text-muted-foreground">
                  暂无评测数据
                </div>
              )}

              {/* ====== 价格详情 ====== */}
              {priceData ? (
                <div className="mx-5 mb-3 rounded-xl border border-border bg-secondary/30 p-4">
                  <h4 className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
                    <DollarSign size={14} className="text-primary" />
                    价格信息
                  </h4>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {/* 当前价格 */}
                    <div className="rounded-lg bg-background/50 p-2.5">
                      <span className="text-muted-foreground">当前价格</span>
                      <div className="mt-1 text-base font-bold text-foreground">
                        {formatPrice(priceData.currentPrice)}
                      </div>
                    </div>
                    {/* 史低价 */}
                    <div className="rounded-lg bg-background/50 p-2.5">
                      <span className="text-muted-foreground">历史低价</span>
                      <div className="mt-1 text-base font-bold text-success">
                        {priceData.historicalLow !== null
                          ? `¥${priceData.historicalLow.toFixed(2)}`
                          : '暂无数据'}
                      </div>
                      {priceData.historicalLowRegion && (
                        <span className="text-[10px] text-muted-foreground/70">
                          ({priceData.historicalLowRegion}
                          {priceData.historicalLowDate ? ` · ${formatDate(priceData.historicalLowDate)}` : ''})
                        </span>
                      )}
                    </div>
                  </div>
                  {/* 区域价格对比 */}
                  {regionPriceList.length > 0 && (
                    <div className="mt-3">
                      <div className="mb-1.5 text-xs font-medium text-muted-foreground">区域价格对比</div>
                      <div className="overflow-hidden rounded-lg border border-border">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-muted/50">
                              <th className="px-2.5 py-1.5 text-left font-medium text-muted-foreground">区域</th>
                              <th className="px-2.5 py-1.5 text-right font-medium text-muted-foreground">价格 (CNY)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {regionPriceList.map((r) => (
                              <tr key={r.code} className="border-t border-border/50">
                                <td className="px-2.5 py-1.5 text-muted-foreground">{r.code}</td>
                                <td className="px-2.5 py-1.5 text-right font-medium text-foreground">
                                  ¥{r.price_cny!.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mx-5 mb-3 rounded-xl border border-dashed border-border bg-secondary/20 p-4 text-center text-xs text-muted-foreground">
                  暂无价格数据
                </div>
              )}

              {/* ====== 底部操作按钮 ====== */}
              <div className="flex gap-3 border-t border-border px-5 py-4">
                <button
                  onClick={handleStoreClick}
                  disabled={!storeUrl}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-secondary/50 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ExternalLink size={16} />
                  商店页面
                </button>
                <button
                  onClick={handleLaunchClick}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-md transition-all hover:brightness-110 active:scale-[0.98]"
                >
                  <Play size={16} fill="currentColor" />
                  启动游戏
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
