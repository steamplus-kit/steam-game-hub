import { useMemo, useState, useCallback } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';
import { usePriceStore, useGameStore } from '@/store';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import { STEAM_REGIONS } from '@/lib/regionMapping';
import {
  calculateValueScore,
  classifyDealStatus,
  type DealStatus,
  type MarketStatus,
} from '@steam/data-core';
import { EnhancedGameCard, type EnhancedGameCardData } from './EnhancedGameCard';
import { PriceRanking } from './PriceRanking';
import { LowPriceTracker } from './LowPriceTracker';
import { PublisherLowPrice } from './PublisherLowPrice';
import { MultiRegionCompare } from './MultiRegionCompare';
import { AiPricePredictPanel } from './AiPricePredictPanel';
import { DashboardKPIs, MarketStatusDistribution, DealStatusBadge } from './DashboardKPIs';
import { PriceAnalysisCharts, type ChartGameData } from './PriceAnalysisCharts';
import { DiscountRadarPanel } from './DiscountRadarPanel';
import { AdvancedFilterPanel, type AdvancedFilters, DEFAULT_FILTERS } from './AdvancedFilterPanel';
import {
  TrendingDown,
  Trophy,
  Building2,
  Globe,
  Search,
  DollarSign,
  Percent,
  ShoppingBag,
  Tag,
  BarChart3,
  RefreshCw,
  Package,
  ArrowDown,
  Filter,
  X,
  LayoutDashboard,
  Radar,
  Zap,
} from 'lucide-react';

/* ══════════════════════════════════════════════════════════
   常量 & 类型
   ══════════════════════════════════════════════════════════ */

type QuickFilter = 'all' | 'lowPrice' | 'onSale' | 'proxyPurchasable';
type SortMode = 'price' | 'discount' | 'value';

const QUICK_FILTERS: { value: QuickFilter; label: string; icon: typeof Tag }[] = [
  { value: 'all', label: '全部', icon: Package },
  { value: 'lowPrice', label: '低价', icon: Tag },
  { value: 'onSale', label: '打折中', icon: Percent },
  { value: 'proxyPurchasable', label: '可代购', icon: ShoppingBag },
];

const SORT_OPTIONS: { value: SortMode; label: string; icon: typeof DollarSign }[] = [
  { value: 'price', label: '按价格', icon: DollarSign },
  { value: 'discount', label: '按折扣', icon: Percent },
  { value: 'value', label: '按性价比', icon: BarChart3 },
];

const secondaryTabs = [
  { value: 'ranking', label: '价格排行', icon: Trophy },
  { value: 'tracker', label: '低价追踪', icon: TrendingDown },
  { value: 'publisher', label: '发行商', icon: Building2 },
  { value: 'multiregion', label: '多区域比价', icon: Globe },
] as const;

/** 低价阈值 */
const LOW_PRICE_THRESHOLD = 30;

/** 性价比评分计算（fallback，带 clamp 防止低价导致分数爆炸） */
function calcValueScore(price: number, rating: number, discount: number): number {
  if (price <= 0) return 0;
  const logPrice = Math.log(price + 1);
  if (logPrice <= 0) {
    return Math.round(Math.min(100, rating * 0.4 + discount * 0.3) * 100) / 100;
  }
  const raw = (rating * 0.4 + discount * 0.3) / logPrice;
  return Math.round(Math.min(100, Math.max(0, raw)) * 100) / 100;
}

/* ══════════════════════════════════════════════════════════
   主组件
   ══════════════════════════════════════════════════════════ */

export default function LowPricePage() {
  const { prices } = usePriceStore();
  const { games, toggleFavorite } = useGameStore();

  // ── 筛选状态 ──
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegions, setSelectedRegions] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<SortMode>('price');

  // ── 高级筛选状态 ──
  const [advFilters, setAdvFilters] = useState<AdvancedFilters>(() => ({
    ...DEFAULT_FILTERS,
    marketStatuses: new Set(DEFAULT_FILTERS.marketStatuses),
    dealStatuses: new Set(DEFAULT_FILTERS.dealStatuses),
  }));

  // ── 仪表板/图表视图开关 ──
  const [showDashboard, setShowDashboard] = useState(true);
  const [showRadar, setShowRadar] = useState(false);

  // ── 切换区域选择 ──
  const toggleRegion = useCallback((code: string) => {
    setSelectedRegions((prev) => {
      const next = new Set(prev);
      if (next.has(code)) {
        next.delete(code);
      } else {
        next.add(code);
      }
      return next;
    });
  }, []);

  const clearRegions = useCallback(() => {
    setSelectedRegions(new Set());
  }, []);

  /* ── 构建价格数据映射 ── */
  const priceMap = useMemo(() => new Map(prices.map((p) => [p.appId, p])), [prices]);

  /* 页面内部数据:必含 valueScore 且 currentPrice 非 null(已 filter) */
  type LowPriceGame = EnhancedGameCardData & { valueScore: number; currentPrice: number };

  /* ── 构建增强卡片数据 ── */
  const allGameData = useMemo<LowPriceGame[]>(() => {
    return games
      .map((game): LowPriceGame | null => {
        const price = priceMap.get(game.appId);
        if (!price || price.currentPrice === null) return null;

        const currentPrice = price.currentPrice;
        const discount = price.currentDiscount ?? 0;
        const historicalLow = price.historicalLow ?? null;
        const historicalLowRegion = price.historicalLowRegion || '';
        const rating = game.rating ?? 0;
        const publisher = game.publisher || '';

        // 多区域价格分析
        const regionPrices = price.regionPrices || {};
        let cheapestRegionCode = historicalLowRegion || 'CN';
        let cheapestRegionPrice: number | null = currentPrice;

        // 从 regionPrices 中找到最低价区域
        if (Object.keys(regionPrices).length > 0) {
          let minPrice = Infinity;
          let minCode = '';
          for (const [code, info] of Object.entries(regionPrices)) {
            if (info.price_cny !== null && info.price_cny < minPrice) {
              minPrice = info.price_cny;
              minCode = code;
            }
          }
          if (minCode) {
            cheapestRegionCode = minCode;
            cheapestRegionPrice = minPrice;
          }
        }

        // 可代购：最低价区域不是 CN
        const isProxyPurchasable = cheapestRegionCode !== 'CN' && cheapestRegionPrice !== null;

        // 是否处于史低
        const isAtHistoricalLow =
          historicalLow !== null && currentPrice <= historicalLow;

        // 前五低价区域（用于旗帜展示）
        const entries = Object.entries(regionPrices) as [string, { price_cny: number | null }][];
        const topRegionPrices = entries
          .filter(([, info]) => info.price_cny !== null)
          .sort(([, a], [, b]) => (a.price_cny ?? Infinity) - (b.price_cny ?? Infinity))
          .slice(0, 5)
          .map(([code, info]) => ({ code, price_cny: info.price_cny }));

        return {
          appId: game.appId,
          name: game.name?.cn || game.name?.en || `App ${game.appId}`,
          currentPrice,
          discount,
          historicalLow,
          historicalLowRegion,
          rating,
          publisher,
          isFavorite: game.isFavorite ?? false,
          cheapestRegionCode,
          cheapestRegionPrice,
          isProxyPurchasable,
          isAtHistoricalLow,
          topRegionPrices,
          valueScore: calcValueScore(currentPrice, rating, discount),
        };
      })
      .filter((item): item is LowPriceGame => item !== null);
  }, [games, priceMap]);

  /* ── KPI 统计 ── */
  const kpiStats = useMemo(() => {
    const total = allGameData.length;
    const lowPriceCount = allGameData.filter(
      (g) => g.currentPrice < LOW_PRICE_THRESHOLD || g.discount >= 50,
    ).length;
    const onSaleCount = allGameData.filter((g) => g.discount > 0).length;
    const discountedGames = allGameData.filter((g) => g.discount > 0);
    const avgDiscount =
      discountedGames.length > 0
        ? Math.round(discountedGames.reduce((s, g) => s + g.discount, 0) / discountedGames.length)
        : 0;
    const totalSavings = allGameData.reduce((sum, g) => {
      if (g.currentPrice !== null && g.historicalLow !== null && g.currentPrice > g.historicalLow) {
        return sum + (g.currentPrice - g.historicalLow);
      }
      return sum;
    }, 0);

    return { total, lowPriceCount, onSaleCount, avgDiscount, totalSavings: Math.round(totalSavings) };
  }, [allGameData]);

  /* ── 交易状态 & 市场状态分类（基于历史低价数据） ── */
  const gameAnalysis = useMemo(() => {
    const analysisMap = new Map<
      number,
      {
        dealStatus: DealStatus;
        marketStatus: MarketStatus;
        valueScore: number;
        cv: number;
        pricePercentile: number | null;
      }
    >();

    for (const g of allGameData) {
      // 交易状态：基于历史最低价
      const dealStatus = classifyDealStatus(g.currentPrice, g.historicalLow);

      // 市场状态：基于简化的价格序列（当前价 vs 史低）
      // 当没有完整历史序列时，用史低比率推断
      let marketStatus: MarketStatus = 'UNKNOWN';
      let cv = 0;
      let pricePercentile: number | null = null;

      if (g.historicalLow && g.historicalLow > 0 && g.currentPrice > 0) {
        const ratio = g.currentPrice / g.historicalLow;
        // 简化分位：当前价相对史低的位置
        // ratio=1 → 分位0.2（接近最低），ratio=2 → 分位0.8
        pricePercentile = Math.min(1, Math.max(0, (ratio - 0.8) / 1.2));

        // 简化 CV：用价格波动范围估算
        cv = g.historicalLow > 0
          ? Math.abs(g.currentPrice - g.historicalLow) / g.currentPrice
          : 0;

        // 简化市场状态
        if (ratio < 1.02) marketStatus = 'STABLE'; // 接近史低 = 稳定可入
        else if (ratio > 1.5) marketStatus = 'RISING'; // 远高于史低 = 上行
        else if (cv > 0.3) marketStatus = 'CHAOS'; // 波动大 = 混乱
        else marketStatus = 'STABLE';
      }

      // 升级 valueScore：用量化模型
      const upgradedScore = calculateValueScore(
        {
          valid: g.historicalLow !== null && g.historicalLow > 0,
          count: 1,
          avg: g.currentPrice,
          median: g.currentPrice,
          min: g.historicalLow ?? g.currentPrice,
          max: g.currentPrice,
          stdev: 0,
          cv,
          cvThreshold: 0.06,
          cvPass: cv < 0.06,
          slope: 0,
          rSquared: 0,
          trend: 'sideways',
          ema7: g.currentPrice,
          ema30: g.currentPrice,
          bbUpper: g.currentPrice * 1.1,
          bbLower: g.historicalLow ?? g.currentPrice * 0.9,
          vwap: null,
          pricePercentile,
          recentPercentile: null,
          status: marketStatus,
          isStable: marketStatus === 'STABLE',
          reasons: [],
          dealStatus,
        },
        g.discount,
        g.currentPrice,
        g.rating,
      );

      analysisMap.set(g.appId, {
        dealStatus,
        marketStatus,
        valueScore: upgradedScore,
        cv,
        pricePercentile,
      });
    }

    return analysisMap;
  }, [allGameData]);

  /* ── 仪表板 KPI 数据 ── */
  const dashboardKPIData = useMemo(() => {
    let newLow = 0;
    let matchLow = 0;
    let stable = 0;
    let rising = 0;
    let falling = 0;
    let chaos = 0;
    let unknown = 0;
    let bestScore = 0;

    for (const g of allGameData) {
      const a = gameAnalysis.get(g.appId);
      if (!a) continue;
      if (a.dealStatus === 'NEW_LOW') newLow++;
      else if (a.dealStatus === 'MATCH_LOW') matchLow++;

      switch (a.marketStatus) {
        case 'STABLE': stable++; break;
        case 'RISING': rising++; break;
        case 'FALLING': falling++; break;
        case 'CHAOS': chaos++; break;
        default: unknown++; break;
      }

      if (a.valueScore > bestScore) bestScore = a.valueScore;
    }

    return {
      totalOnSale: kpiStats.onSaleCount,
      newLowCount: newLow,
      matchLowCount: matchLow,
      avgDiscount: kpiStats.avgDiscount,
      totalSavings: kpiStats.totalSavings,
      bestValueScore: bestScore,
      stableCount: stable,
      risingCount: rising,
      fallingCount: falling,
      chaosCount: chaos,
      totalGames: kpiStats.total,
    };
  }, [allGameData, gameAnalysis, kpiStats]);

  /* ── 图表数据 ── */
  const chartGameData = useMemo<ChartGameData[]>(() => {
    return allGameData
      .map((g) => {
        const a = gameAnalysis.get(g.appId);
        if (!a) return null;
        return {
          appId: g.appId,
          name: g.name,
          discount: g.discount,
          price: g.currentPrice,
          originalPrice: g.currentPrice / (1 - g.discount / 100),
          cv: a.cv,
          pricePercentile: a.pricePercentile,
          dealStatus: a.dealStatus,
          marketStatus: a.marketStatus,
          valueScore: a.valueScore,
        } as ChartGameData;
      })
      .filter((g): g is ChartGameData => g !== null);
  }, [allGameData, gameAnalysis]);

  /* ── 筛选 & 排序 ── */
  const filteredGames = useMemo(() => {
    let data = [...allGameData];

    // 快速筛选
    switch (quickFilter) {
      case 'lowPrice':
        data = data.filter((g) => g.currentPrice < LOW_PRICE_THRESHOLD);
        break;
      case 'onSale':
        data = data.filter((g) => g.discount > 0);
        break;
      case 'proxyPurchasable':
        data = data.filter((g) => g.isProxyPurchasable);
        break;
    }

    // 搜索
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      data = data.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.publisher.toLowerCase().includes(q) ||
          g.appId.toString().includes(q),
      );
    }

    // 区域筛选
    if (selectedRegions.size > 0) {
      data = data.filter((g) => {
        const price = priceMap.get(g.appId);
        if (!price?.regionPrices) return false;
        for (const regionCode of selectedRegions) {
          if (price.regionPrices[regionCode] && price.regionPrices[regionCode].price_cny !== null) {
            return true;
          }
        }
        return false;
      });
    }

    // ── 高级筛选 ──
    const analysis = gameAnalysis;
    if (advFilters.onlyNewLow) {
      data = data.filter((g) => analysis.get(g.appId)?.dealStatus === 'NEW_LOW');
    }
    if (advFilters.onlyStable) {
      data = data.filter((g) => {
        const a = analysis.get(g.appId);
        return a?.marketStatus === 'STABLE';
      });
    }
    if (advFilters.marketStatuses.size > 0) {
      data = data.filter((g) => {
        const a = analysis.get(g.appId);
        return a && advFilters.marketStatuses.has(a.marketStatus);
      });
    }
    if (advFilters.dealStatuses.size > 0) {
      data = data.filter((g) => {
        const a = analysis.get(g.appId);
        return a && advFilters.dealStatuses.has(a.dealStatus);
      });
    }
    if (advFilters.minDiscount > 0) {
      data = data.filter((g) => g.discount >= advFilters.minDiscount);
    }
    if (advFilters.maxPrice < 1000) {
      data = data.filter((g) => g.currentPrice <= advFilters.maxPrice);
    }

    // 排序：优先用量化 valueScore
    switch (sortBy) {
      case 'price':
        data.sort((a, b) => (a.currentPrice ?? 999) - (b.currentPrice ?? 999));
        break;
      case 'discount':
        data.sort((a, b) => b.discount - a.discount);
        break;
      case 'value':
        data.sort((a, b) => {
          const sa = analysis.get(a.appId)?.valueScore ?? a.valueScore;
          const sb = analysis.get(b.appId)?.valueScore ?? b.valueScore;
          return sb - sa;
        });
        break;
    }

    // 合并量化分析字段到游戏数据（供 EnhancedGameCard 展示徽章）
    data = data.map((g) => {
      const a = analysis.get(g.appId);
      if (!a) return g;
      return {
        ...g,
        valueScore: a.valueScore ?? g.valueScore,
        marketStatus: a.marketStatus,
        dealStatus: a.dealStatus,
      };
    });

    return data;
  }, [allGameData, quickFilter, searchQuery, selectedRegions, sortBy, priceMap, advFilters, gameAnalysis]);

  /* ── 收藏切换 ── */
  const handleToggleFavorite = useCallback(
    (appId: number) => {
      toggleFavorite(appId);
    },
    [toggleFavorite],
  );

  /* ── AI 预测面板：性价比 Top 20 游戏（使用 gameAnalysis 升级后的 valueScore） ── */
  const aiPredictGames = useMemo(
    () =>
      [...allGameData]
        .sort((a, b) => {
          const sa = gameAnalysis.get(a.appId)?.valueScore ?? a.valueScore;
          const sb = gameAnalysis.get(b.appId)?.valueScore ?? b.valueScore;
          return sb - sa;
        })
        .slice(0, 20)
        .map((g) => ({
          appId: g.appId,
          name: g.name,
          currentPrice: g.currentPrice,
          discount: g.discount,
          historicalLow: g.historicalLow,
          valueScore: gameAnalysis.get(g.appId)?.valueScore ?? g.valueScore,
        })),
    [allGameData, gameAnalysis],
  );

  return (
    <div className="space-y-6">
      {/* ═══════════════════════════════════════════════════
          Header
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal>
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-emerald">
              <TrendingDown size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">低价分析</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                游戏价格排行、史低追踪与发行商折扣分析
              </p>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* ═══════════════════════════════════════════════════
          KPI 统计卡片（基础）
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={0.05}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <HoverCard glowColor="rgba(102,192,244,0.15)">
            <div className="p-4 text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-blue">
                <Package size={16} className="text-white" />
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={kpiStats.total} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">游戏总数</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(16,185,129,0.15)">
            <div className="p-4 text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-emerald">
                <Tag size={16} className="text-white" />
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={kpiStats.lowPriceCount} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">低价游戏</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(168,85,247,0.15)">
            <div className="p-4 text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-purple">
                <Percent size={16} className="text-white" />
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={kpiStats.onSaleCount} duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">打折中</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(245,158,11,0.15)">
            <div className="p-4 text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-amber">
                <BarChart3 size={16} className="text-white" />
              </div>
              <p className="mt-2 text-xl font-bold">
                <AnimatedCounter to={kpiStats.avgDiscount} suffix="%" duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">平均折扣</p>
            </div>
          </HoverCard>

          <HoverCard glowColor="rgba(244,63,94,0.15)">
            <div className="p-4 text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-rose">
                <ArrowDown size={16} className="text-white" />
              </div>
              <p className="mt-2 text-xl font-bold text-primary">
                <AnimatedCounter to={kpiStats.totalSavings} prefix="¥" duration={1.2} />
              </p>
              <p className="text-xs text-muted-foreground">可节省</p>
            </div>
          </HoverCard>
        </div>
      </ScrollReveal>

      {/* ═══════════════════════════════════════════════════
          仪表板切换栏
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={0.06}>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowDashboard(!showDashboard)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
              showDashboard
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted/30 text-muted-foreground hover:bg-muted/50',
            )}
          >
            <LayoutDashboard size={14} />
            分析仪表板
          </button>
          <button
            onClick={() => setShowRadar(!showRadar)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
              showRadar
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted/30 text-muted-foreground hover:bg-muted/50',
            )}
          >
            <Radar size={14} />
            全站折扣雷达
          </button>
        </div>
      </ScrollReveal>

      {/* ═══════════════════════════════════════════════════
          增强仪表板：KPI 瓦片 + 市场状态 + ECharts 图表
         ═══════════════════════════════════════════════════ */}
      {showDashboard && (
        <>
          <DashboardKPIs data={dashboardKPIData} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <MarketStatusDistribution
              stable={dashboardKPIData.stableCount}
              rising={dashboardKPIData.risingCount}
              falling={dashboardKPIData.fallingCount}
              chaos={dashboardKPIData.chaosCount}
              unknown={dashboardKPIData.totalGames - dashboardKPIData.stableCount - dashboardKPIData.risingCount - dashboardKPIData.fallingCount - dashboardKPIData.chaosCount}
            />
            {/* 右侧放交易状态概览 */}
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="mb-4 flex items-center gap-2">
                <Zap size={18} className="text-primary" />
                <h3 className="text-sm font-bold">交易状态概览</h3>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-center">
                  <DealStatusBadge status="NEW_LOW" />
                  <p className="mt-2 text-2xl font-bold text-emerald-400">{dashboardKPIData.newLowCount}</p>
                  <p className="text-xs text-muted-foreground">款新史低</p>
                </div>
                <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 p-3 text-center">
                  <DealStatusBadge status="MATCH_LOW" />
                  <p className="mt-2 text-2xl font-bold text-sky-400">{dashboardKPIData.matchLowCount}</p>
                  <p className="text-xs text-muted-foreground">款平史低</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                  <DealStatusBadge status="REGULAR" />
                  <p className="mt-2 text-2xl font-bold">
                    {dashboardKPIData.totalGames - dashboardKPIData.newLowCount - dashboardKPIData.matchLowCount}
                  </p>
                  <p className="text-xs text-muted-foreground">款普通折扣</p>
                </div>
              </div>
            </div>
          </div>

          <PriceAnalysisCharts games={chartGameData} />
        </>
      )}

      {/* ═══════════════════════════════════════════════════
          全站折扣雷达面板
         ═══════════════════════════════════════════════════ */}
      {showRadar && (
        <DiscountRadarPanel
          ownedAppIds={new Set(games.map((g) => g.appId))}
        />
      )}

      {/* ═══════════════════════════════════════════════════
          AI 价格预测面板
          已集成 CheapShark 免 Key 历史最低价 fallback，
          无需 ITAD Key 即可获取历史数据并调用 AI 预测。
         ═══════════════════════════════════════════════════ */}
      <AiPricePredictPanel games={aiPredictGames} />

      {/* ═══════════════════════════════════════════════════
          快速筛选标签页
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={0.1}>
        <div className="flex rounded-xl border border-border bg-card p-1">
          {QUICK_FILTERS.map((filter) => (
            <button
              key={filter.value}
              onClick={() => setQuickFilter(filter.value)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                quickFilter === filter.value
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50',
              )}
            >
              <filter.icon size={14} />
              {filter.label}
            </button>
          ))}
        </div>
      </ScrollReveal>

      {/* ═══════════════════════════════════════════════════
          搜索 + 区域筛选 + 排序
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={0.12}>
        <div className="space-y-3">
          {/* 搜索 + 排序 */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="搜索游戏名称、发行商或 AppID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-muted-foreground" />
              <div className="flex rounded-lg border border-border bg-card p-1">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setSortBy(opt.value)}
                    className={cn(
                      'flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                      sortBy === opt.value
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <opt.icon size={12} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 区域筛选 */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="flex-shrink-0 text-xs text-muted-foreground">区域筛选:</span>
            {STEAM_REGIONS.map((region) => (
              <button
                key={region.code}
                onClick={() => toggleRegion(region.code)}
                className={cn(
                  'flex-shrink-0 flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors border',
                  selectedRegions.has(region.code)
                    ? 'border-primary bg-primary/10 text-primary font-medium'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground',
                )}
                title={region.name}
              >
                <span>{region.flag}</span>
                <span className="hidden sm:inline">{region.name}</span>
              </button>
            ))}
            {selectedRegions.size > 0 && (
              <button
                onClick={clearRegions}
                className="flex-shrink-0 flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <X size={12} />
                清除
              </button>
            )}
          </div>
        </div>
      </ScrollReveal>

      {/* 高级筛选 */}
      <AdvancedFilterPanel
        filters={advFilters}
        onChange={setAdvFilters}
        resultCount={filteredGames.length}
        totalCount={allGameData.length}
      />

      {/* ═══════════════════════════════════════════════════
          游戏卡片网格
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={0.15}>
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            共 <span className="font-medium text-foreground">{filteredGames.length}</span> 款游戏
          </p>
        </div>
      </ScrollReveal>

      {filteredGames.length > 0 ? (
        <ScrollReveal delay={0.18}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredGames.slice(0, 40).map((game) => (
              <EnhancedGameCard
                key={game.appId}
                game={game}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>
          {filteredGames.length > 40 && (
            <div className="mt-4 text-center">
              <p className="text-sm text-muted-foreground">
                显示前 40 款，共 {filteredGames.length} 款游戏。请使用搜索或筛选缩小范围。
              </p>
            </div>
          )}
        </ScrollReveal>
      ) : allGameData.length === 0 ? (
        /* ── 无数据空状态 ── */
        <ScrollReveal delay={0.18}>
          <div className="rounded-xl border border-dashed border-border">
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <TrendingDown className="mb-4 h-12 w-12 text-muted-foreground/30" />
              <h3 className="mb-2 text-lg font-medium text-foreground">暂无价格数据</h3>
              <p className="mb-4 max-w-md text-sm text-muted-foreground">
                价格数据需要通过 Steam API 同步获取。请前往「数据同步」页面执行价格同步，或导入包含价格数据的 CSV 文件。
              </p>
              <a
                href="/sync"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:brightness-110"
              >
                <RefreshCw size={14} />
                前往数据同步
              </a>
            </div>
          </div>
        </ScrollReveal>
      ) : (
        /* ── 筛选无结果 ── */
        <ScrollReveal delay={0.18}>
          <div className="py-12 text-center text-sm text-muted-foreground">
            未找到匹配的游戏，请调整筛选条件
          </div>
        </ScrollReveal>
      )}

      {/* ═══════════════════════════════════════════════════
          二级标签页（原有 4 个子页面）
         ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={0.2}>
        <div className="border-t border-border pt-6">
          <Tabs defaultValue="ranking" className="space-y-6">
            <TabsList className="flex rounded-xl border border-border bg-card p-1">
              {secondaryTabs.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                >
                  <tab.icon size={16} />
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="ranking">
              <PriceRanking />
            </TabsContent>

            <TabsContent value="tracker">
              <LowPriceTracker />
            </TabsContent>

            <TabsContent value="publisher">
              <PublisherLowPrice />
            </TabsContent>

            <TabsContent value="multiregion">
              <MultiRegionCompare />
            </TabsContent>
          </Tabs>
        </div>
      </ScrollReveal>
    </div>
  );
}
