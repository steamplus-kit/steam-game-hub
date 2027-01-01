/**
 * 游戏详情页
 *
 * 从 URL 参数 /game/:appid 获取游戏 ID，展示丰富的游戏概览数据：
 * - 封面大图 + 游戏名 + 操作按钮
 * - 基本信息（类型/开发商/发行商/发售日/平台/标签）
 * - 价格信息（当前价格/折扣/史低/区域价格对比表）
 * - 评测概览（好评率进度条/评测数/评分等级）
 * - 游戏描述（从 Steam appdetails API 获取）
 * - 截图画廊
 *
 * 数据获取策略（遵循 async-parallel）：
 * - 游戏基础数据从 useGameStore 同步获取
 * - 评测数据从 useReviewStore 获取，缺失时走 API
 * - 价格数据从 usePriceStore 获取
 * - appdetails（描述/截图/开发商）异步并行获取，不阻塞首屏
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeft,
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
  Heart,
  Globe,
} from 'lucide-react';
import { useGameStore, usePriceStore, useReviewStore } from '../../store';
import type { GameRecord, ReviewRecord } from '../../db/types';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../lib/utils';
import { ROUTES } from '../../router';

// ── 评分等级映射 ──
const REVIEW_SCORE_MAP: Record<number, string> = {
  0: '暂无评测', 1: '差评如潮', 2: '多半差评', 3: '褒贬不一', 4: '褒贬不一',
  5: '多半好评', 6: '好评如潮', 7: '特别好评', 8: '特别好评', 9: '好评如潮',
};
const SCORE_DESC_CN_MAP: Record<string, string> = {
  'Overwhelmingly Positive': '好评如潮', 'Very Positive': '特别好评',
  'Mostly Positive': '多半好评', 'Positive': '好评', 'Mixed': '褒贬不一',
  'Mostly Negative': '多半差评', 'Negative': '差评', 'Very Negative': '差评如潮',
  'Overwhelmingly Negative': '差评如潮', 'No user reviews': '暂无评测',
};

// ── Reviews API 缓存 ──
const reviewFetchCache = new Map<number, ReviewRecord>();
const pendingReviewRequests = new Map<number, Promise<ReviewRecord | null>>();

async function fetchReviewFromAPI(appId: number): Promise<ReviewRecord | null> {
  const cached = reviewFetchCache.get(appId);
  if (cached) return cached;
  const pending = pendingReviewRequests.get(appId);
  if (pending) return pending;
  const request = (async () => {
    try {
      const url = `/api/steamstore/appreviews/${appId}?json=1&language=all&num_per_page=1`;
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) return null;
      const data = await response.json();
      if (data.success !== 1 || !data.query_summary) return null;
      const qs = data.query_summary;
      const totalPositive = qs.total_positive || 0;
      const totalNegative = qs.total_negative || 0;
      const totalReviews = qs.total_reviews || (totalPositive + totalNegative);
      const positiveRate = totalReviews > 0 ? Math.round((totalPositive / totalReviews) * 10000) / 100 : 0;
      const desc = qs.review_score_desc || 'No user reviews';
      const score = qs.review_score ?? 0;
      const record: ReviewRecord = {
        appId, totalPositive, totalNegative, totalReviews, positiveRate,
        reviewScore: score, reviewScoreDesc: desc,
        reviewScoreDescCn: SCORE_DESC_CN_MAP[desc] || REVIEW_SCORE_MAP[score] || '未知',
        updatedAt: Date.now(), source: 'internal-api',
      };
      reviewFetchCache.set(appId, record);
      return record;
    } catch {
      return null;
    }
  })();
  pendingReviewRequests.set(appId, request);
  try {
    return await request;
  } finally {
    pendingReviewRequests.delete(appId);
  }
}

// ── AppDetails 类型（从 Steam store API 获取的增强数据）──
interface AppDetailsExtra {
  shortDescription: string | null;
  developers: string[] | null;
  publishers: string[] | null;
  releaseDate: string | null;
  platforms: { windows: boolean; mac: boolean; linux: boolean } | null;
  screenshots: string[] | null;
  headerImage: string | null;
}

const appDetailsCache = new Map<number, AppDetailsExtra>();

async function fetchAppDetailsExtra(appId: number): Promise<AppDetailsExtra> {
  const cached = appDetailsCache.get(appId);
  if (cached) return cached;
  try {
    const url = `/api/steamstore/api/appdetails?appids=${appId}&l=schinese`;
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return emptyExtra();
    const data = await response.json();
    const d = data[appId]?.data;
    if (!d) return emptyExtra();
    const extra: AppDetailsExtra = {
      shortDescription: d.short_description || null,
      developers: d.developers || null,
      publishers: d.publishers || null,
      releaseDate: d.release_date?.date || null,
      platforms: d.platforms
        ? { windows: !!d.platforms.windows, mac: !!d.platforms.mac, linux: !!d.platforms.linux }
        : null,
      screenshots: d.screenshots?.map((s: { path_full?: string }) => s.path_full).slice(0, 6) || null,
      headerImage: d.header_image || null,
    };
    appDetailsCache.set(appId, extra);
    return extra;
  } catch {
    return emptyExtra();
  }
}

function emptyExtra(): AppDetailsExtra {
  return {
    shortDescription: null, developers: null, publishers: null,
    releaseDate: null, platforms: null, screenshots: null, headerImage: null,
  };
}

// ── 辅助函数 ──

function getReviewColor(positiveRate: number) {
  if (positiveRate >= 70) return { bar: 'bg-success', text: 'text-success', badge: 'success' as const };
  if (positiveRate >= 40) return { bar: 'bg-warning', text: 'text-warning', badge: 'warning' as const };
  return { bar: 'bg-danger', text: 'text-danger', badge: 'danger' as const };
}

function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '暂无';
  return `¥${price.toFixed(2)}`;
}

function formatDate(isoDate: string | undefined | null): string {
  if (!isoDate) return '未知';
  try {
    return new Date(isoDate).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    return '未知';
  }
}

function buildDisplayName(game: GameRecord): string {
  return game.name?.cn || game.name?.en || (game.appId > 0 ? `App ${game.appId}` : '未知游戏');
}

// ── 主组件 ──

export default function GameDetailPage() {
  const { appid } = useParams<{ appid: string }>();
  const navigate = useNavigate();
  const numericAppId = Number(appid) || 0;

  const games = useGameStore((s) => s.games);
  const getPriceByAppId = usePriceStore((s) => s.getPriceByAppId);
  const getReviewByAppId = useReviewStore((s) => s.getReviewByAppId);
  const upsertReview = useReviewStore((s) => s.upsertReview);
  const toggleFavorite = useGameStore((s) => s.toggleFavorite);

  // 从 store 中查找游戏
  const game = useMemo(
    () => games.find((g) => g.appId === numericAppId) || null,
    [games, numericAppId],
  );

  const gameName = game ? buildDisplayName(game) : `App ${numericAppId}`;
  const coverUrl = numericAppId > 0
    ? `https://cdn.akamai.steamstatic.com/steam/apps/${numericAppId}/capsule_616x353.jpg`
    : '';
  const storeUrl = numericAppId > 0 ? `https://store.steampowered.com/app/${numericAppId}` : '';

  const priceData = useMemo(() => getPriceByAppId(numericAppId), [getPriceByAppId, numericAppId]);
  const storeReview = useMemo(() => getReviewByAppId(numericAppId), [getReviewByAppId, numericAppId]);

  // 异步数据：评测 + appdetails
  const [fetchedReview, setFetchedReview] = useState<ReviewRecord | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [extra, setExtra] = useState<AppDetailsExtra>(emptyExtra);
  const [extraLoading, setExtraLoading] = useState(false);
  const [activeScreenshot, setActiveScreenshot] = useState(0);

  const launchLinkRef = useRef<HTMLAnchorElement>(null);
  const reviewTokenRef = useRef(0);
  const extraTokenRef = useRef(0);

  // 并行获取评测和详情
  useEffect(() => {
    if (!numericAppId) return;

    // 评测
    if (!storeReview) {
      const token = ++reviewTokenRef.current;
      setReviewLoading(true);
      setFetchedReview(null);
      fetchReviewFromAPI(numericAppId).then((result) => {
        if (token !== reviewTokenRef.current) return;
        if (result) {
          setFetchedReview(result);
          upsertReview(result);
        }
      }).finally(() => {
        if (token === reviewTokenRef.current) setReviewLoading(false);
      });
    }

    // App details
    const extraToken = ++extraTokenRef.current;
    setExtraLoading(true);
    fetchAppDetailsExtra(numericAppId).then((result) => {
      if (extraToken !== extraTokenRef.current) return;
      setExtra(result);
      setExtraLoading(false);
    });

    return () => {
      reviewTokenRef.current++;
      extraTokenRef.current++;
    };
  }, [numericAppId, storeReview, upsertReview]);

  const reviewData = storeReview ?? fetchedReview;
  const reviewColor = reviewData ? getReviewColor(reviewData.positiveRate) : null;

  // 区域价格排序
  const regionPriceList = useMemo(() => {
    if (!priceData?.regionPrices) return [];
    return Object.entries(priceData.regionPrices)
      .map(([, v]) => v)
      .filter((r) => r.price_cny !== null && r.price_cny !== undefined)
      .sort((a, b) => (a.price_cny ?? Infinity) - (b.price_cny ?? Infinity));
  }, [priceData]);

  const handleBack = useCallback(() => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(ROUTES.LIBRARY);
    }
  }, [navigate]);

  const handleLaunch = useCallback(() => {
    const link = launchLinkRef.current;
    if (link) {
      link.href = `steam://run/${numericAppId}`;
      link.click();
    } else {
      window.location.href = `steam://run/${numericAppId}`;
    }
  }, [numericAppId]);

  const handleToggleFavorite = useCallback(() => {
    if (game) toggleFavorite(game.appId);
  }, [game, toggleFavorite]);

  const screenshots = extra.screenshots || [];
  const developers = extra.developers || (game?.publisher ? [game.publisher] : []);
  const publishers = extra.publishers || (game?.publisher ? [game.publisher] : []);
  const releaseDate = extra.releaseDate || game?.metadata?.releaseDate;
  const description = extra.shortDescription;
  const genres = game?.genres || [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <a ref={launchLinkRef} className="hidden" aria-hidden="true" />

      {/* 返回按钮 */}
      <button
        onClick={handleBack}
        className="mb-4 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ArrowLeft size={16} />
        返回
      </button>

      {/* ── 封面 + 标题 + 操作 ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
      >
        <div className="relative h-56 w-full overflow-hidden sm:h-72">
          {coverUrl ? (
            <img src={coverUrl} alt={gameName} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-muted">
              <Gamepad2 size={48} className="opacity-30" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/50 to-transparent" />
          <div className="absolute bottom-0 left-0 w-full px-6 pb-4">
            <h1 className="text-2xl font-bold leading-tight text-foreground drop-shadow-lg sm:text-3xl">
              {gameName}
            </h1>
            <div className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
              <span>AppID: {numericAppId}</span>
              {game?.type && <span>· {game.type}</span>}
            </div>
          </div>
        </div>

        {/* 操作按钮栏 */}
        <div className="flex items-center gap-3 border-t border-border px-6 py-4">
          <button
            onClick={() => window.open(storeUrl, '_blank', 'noopener,noreferrer')}
            className="flex items-center gap-2 rounded-xl border border-border bg-secondary/50 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary"
          >
            <ExternalLink size={16} />
            商店页面
          </button>
          {game && (
            <button
              onClick={handleLaunch}
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-md transition-all hover:brightness-110 active:scale-[0.98]"
            >
              <Play size={16} fill="currentColor" />
              启动游戏
            </button>
          )}
          {game && (
            <button
              onClick={handleToggleFavorite}
              className={cn(
                'flex h-10 w-10 items-center justify-center rounded-xl border transition-all',
                game.isFavorite
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                  : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground',
              )}
              title={game.isFavorite ? '取消收藏' : '添加收藏'}
            >
              <Heart size={18} fill={game.isFavorite ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>
      </motion.div>

      {/* ── Quick Stats 三宫格 ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* 游玩时长 */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock size={14} className="text-primary" />
            游玩时长
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {game?.playtime && game.playtime > 0 ? Math.round(game.playtime / 60) : 0}
            <span className="ml-1 text-sm font-normal text-muted-foreground">小时</span>
          </div>
        </div>

        {/* 好评率 */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ThumbsUp size={14} className={reviewColor?.text || ''} />
            好评率
          </div>
          {reviewData ? (
            <>
              <div className={cn('mt-2 text-2xl font-bold', reviewColor?.text)}>
                {reviewData.positiveRate}%
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{reviewData.reviewScoreDescCn}</div>
            </>
          ) : reviewLoading ? (
            <div className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Loader2 size={14} className="animate-spin" /> 加载中...
            </div>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">暂无评测</div>
          )}
        </div>

        {/* 当前价格 */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <DollarSign size={14} className="text-primary" />
            当前价格
          </div>
          {priceData?.currentPrice !== null && priceData?.currentPrice !== undefined ? (
            priceData.currentPrice === 0 ? (
              <div className="mt-2 text-2xl font-bold text-success">免费</div>
            ) : (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-2xl font-bold text-foreground">
                  {formatPrice(priceData.currentPrice)}
                </span>
                {priceData.currentDiscount > 0 && (
                  <Badge variant="danger" className="text-xs font-bold">
                    -{priceData.currentDiscount}%
                  </Badge>
                )}
              </div>
            )
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">暂无价格</div>
          )}
        </div>
      </div>

      {/* ── 游戏描述 ── */}
      {description && (
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h2 className="mb-3 text-sm font-semibold text-foreground">游戏简介</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
      )}

      {/* ── 基本信息 ── */}
      <div className="mt-4 rounded-xl border border-border bg-card p-5">
        <h2 className="mb-3 text-sm font-semibold text-foreground">基本信息</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {developers.length > 0 && (
            <InfoRow icon={<Building2 size={14} />} label="开发商" value={developers.join(', ')} />
          )}
          {publishers.length > 0 && (
            <InfoRow icon={<Building2 size={14} />} label="发行商" value={publishers.join(', ')} />
          )}
          <InfoRow icon={<Calendar size={14} />} label="发售日期" value={formatDate(releaseDate)} />
          {game?.type && (
            <InfoRow icon={<Gamepad2 size={14} />} label="类型" value={game.type} />
          )}
          {extra.platforms && (
            <InfoRow
              icon={<Globe size={14} />}
              label="平台"
              value={[
                extra.platforms.windows && 'Windows',
                extra.platforms.mac && 'macOS',
                extra.platforms.linux && 'Linux',
              ].filter(Boolean).join(' / ')}
            />
          )}
          {game?.lastPlayed && (
            <InfoRow icon={<Clock size={14} />} label="最后游玩" value={formatDate(game.lastPlayed)} />
          )}
        </div>
        {genres.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
            <Tag size={14} className="text-muted-foreground" />
            {genres.map((g) => (
              <span key={g} className="rounded-lg bg-secondary/50 px-2.5 py-1 text-xs text-muted-foreground">
                {g}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ── 价格详情 ── */}
      {priceData && (
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
            <DollarSign size={14} className="text-primary" />
            价格信息
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-secondary/30 p-3">
              <div className="text-xs text-muted-foreground">当前价格</div>
              <div className="mt-1 text-lg font-bold text-foreground">
                {formatPrice(priceData.currentPrice)}
              </div>
              {priceData.currentDiscount > 0 && (
                <Badge variant="danger" className="mt-1 text-xs">-{priceData.currentDiscount}%</Badge>
              )}
            </div>
            <div className="rounded-lg bg-secondary/30 p-3">
              <div className="text-xs text-muted-foreground">历史低价</div>
              <div className="mt-1 text-lg font-bold text-success">
                {priceData.historicalLow !== null ? formatPrice(priceData.historicalLow) : '暂无'}
              </div>
              {priceData.historicalLowRegion && (
                <div className="text-[10px] text-muted-foreground/70">
                  {priceData.historicalLowRegion}
                  {priceData.historicalLowDate ? ` · ${formatDate(priceData.historicalLowDate)}` : ''}
                </div>
              )}
            </div>
            {priceData.currentPrice !== null && priceData.historicalLow !== null && priceData.historicalLow > 0 && (
              <div className="rounded-lg bg-secondary/30 p-3">
                <div className="text-xs text-muted-foreground">距史低</div>
                <div className="mt-1 text-lg font-bold text-warning">
                  {Math.round(((priceData.currentPrice - priceData.historicalLow) / priceData.historicalLow) * 100)}%
                </div>
              </div>
            )}
          </div>

          {/* 区域价格对比表 */}
          {regionPriceList.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-xs font-medium text-muted-foreground">区域价格对比 (CNY)</div>
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50">
                      <th className="px-3 py-2 text-left font-medium text-muted-foreground">区域</th>
                      <th className="px-3 py-2 text-right font-medium text-muted-foreground">价格</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regionPriceList.map((r, idx) => (
                      <tr key={r.code} className={cn('border-t border-border/50', idx === 0 && 'bg-success/5')}>
                        <td className="px-3 py-2 text-muted-foreground">
                          {r.code} {idx === 0 && <span className="ml-1 text-[10px] font-bold text-success">最低</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-foreground">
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
      )}

      {/* ── 评测详情 ── */}
      {reviewData && (
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Star size={14} className="text-amber" />
            用户评测
            <Badge variant={reviewColor?.badge ?? 'secondary'} className="ml-auto text-xs">
              {reviewData.reviewScoreDescCn}
            </Badge>
          </h2>
          <div className="mb-3 h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full transition-all', reviewColor?.bar)}
              style={{ width: `${reviewData.positiveRate}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <ThumbsUp size={12} className="text-success" />
              好评 {reviewData.totalPositive.toLocaleString()}
            </span>
            <span className="font-medium">{reviewData.totalReviews.toLocaleString()} 条评测</span>
            <span className="flex items-center gap-1">
              差评 {reviewData.totalNegative.toLocaleString()}
              <ThumbsUp size={12} className="rotate-180 text-danger" />
            </span>
          </div>
        </div>
      )}

      {/* ── 截图画廊 ── */}
      {screenshots.length > 0 && (
        <div className="mt-4 rounded-xl border border-border bg-card p-5">
          <h2 className="mb-3 text-sm font-semibold text-foreground">游戏截图</h2>
          <div className="overflow-hidden rounded-lg">
            <img
              src={screenshots[activeScreenshot]}
              alt={`截图 ${activeScreenshot + 1}`}
              className="h-auto w-full"
              loading="lazy"
            />
          </div>
          {screenshots.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {screenshots.map((ss, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveScreenshot(idx)}
                  className={cn(
                    'h-14 flex-shrink-0 overflow-hidden rounded border-2 transition-all',
                    idx === activeScreenshot ? 'border-primary' : 'border-transparent opacity-60 hover:opacity-100',
                  )}
                >
                  <img src={ss} alt="" className="h-full w-auto" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 加载占位 */}
      {extraLoading && !description && (
        <div className="mt-4 flex items-center justify-center rounded-xl border border-border bg-card py-8">
          <Loader2 size={20} className="animate-spin text-primary" />
          <span className="ml-2 text-sm text-muted-foreground">加载游戏详情...</span>
        </div>
      )}
    </div>
  );
}

// ── 辅助组件 ──

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-secondary/50 text-muted-foreground">
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-medium text-foreground">{value}</div>
      </div>
    </div>
  );
}
