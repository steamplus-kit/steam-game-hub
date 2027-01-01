/**
 * 愿望单仪表盘
 *
 * 基于 @steam/data-core 的新版愿望单解析与分析能力构建：
 * - parseWishlistJSON / extractWishlistMeta / analyzeWishlist / isWishlistV21
 *
 * 功能：
 * 1. 顶部导入区：Tauri 原生 dialog（open）+ input[type=file] 兜底
 * 2. KPI 卡片行：总游戏数 / 总价值 / 促销 / 免费 / 即将推出 / 平均折扣
 * 3. 图表区（echarts-for-react 深色主题）：
 *    价格区间分布、折扣区间分布、按年添加趋势、热门标签 Top10、评测分布
 * 4. 游戏列表：搜索 / 排序 / 筛选 + @tanstack/react-virtual 虚拟滚动
 *
 * FIX-2026-07-18: 新增组件，承接旧 WishlistManager 的入口职责并扩展为完整仪表盘。
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import ReactECharts from 'echarts-for-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  analyzeWishlist,
  extractWishlistMeta,
  isWishlistV21,
  parseWishlistJSON,
  type UnifiedWishlist,
  type WishlistAnalytics,
  type WishlistMeta,
} from '@steam/data-core';
import {
  AlertCircle,
  Clock,
  DollarSign,
  ExternalLink,
  Gift,
  Heart,
  Loader2,
  Search,
  ShoppingCart,
  Star,
  Tag,
  TrendingDown,
  Upload,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

type SortKey = 'addedDate' | 'price' | 'discount' | 'review' | 'name';
type SortDir = 'asc' | 'desc';
type FilterKey = 'all' | 'onSale' | 'free' | 'comingSoon';

interface KpiCardProps {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  iconWrapperClass: string;
}

// ═══════════════════════════════════════════════════════
// 深色主题 ECharts 样式常量
// ═══════════════════════════════════════════════════════

const TOOLTIP_STYLE = {
  backgroundColor: 'rgba(15, 23, 42, 0.92)',
  borderColor: 'rgba(255,255,255,0.08)',
  borderWidth: 1,
  textStyle: { color: '#c7d5e0', fontSize: 12 },
} as const;

const AXIS_LABEL_COLOR = '#94a3b8';
const SPLIT_LINE_COLOR = 'rgba(255,255,255,0.06)';

const GRADIENT_PINK = {
  type: 'linear' as const,
  x: 0, y: 0, x2: 0, y2: 1,
  colorStops: [
    { offset: 0, color: 'rgba(244, 63, 94, 0.85)' },
    { offset: 1, color: 'rgba(244, 63, 94, 0.30)' },
  ],
};

const GRADIENT_ORANGE = {
  type: 'linear' as const,
  x: 0, y: 0, x2: 0, y2: 1,
  colorStops: [
    { offset: 0, color: 'rgba(251, 146, 60, 0.85)' },
    { offset: 1, color: 'rgba(251, 146, 60, 0.30)' },
  ],
};

const GRADIENT_BLUE = {
  type: 'linear' as const,
  x: 0, y: 0, x2: 0, y2: 1,
  colorStops: [
    { offset: 0, color: 'rgba(99, 102, 241, 0.85)' },
    { offset: 1, color: 'rgba(99, 102, 241, 0.30)' },
  ],
};

const REVIEW_COLORS = ['#10b981', '#22c55e', '#84cc16', '#f59e0b', '#ef4444', '#475569'];

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/** 货币代码 → 符号 */
function getCurrencySymbol(currency?: string | null): string {
  if (!currency) return '¥';
  const map: Record<string, string> = {
    CNY: '¥', USD: '$', EUR: '€', GBP: '£', JPY: '¥', KRW: '₩',
    INR: '₹', HKD: 'HK$', TWD: 'NT$', SGD: 'S$', AUD: 'A$',
    CAD: 'CDN$', RUB: '₽', TRY: 'TL', THB: '฿', MYR: 'RM',
    VND: '₫', IDR: 'Rp', PHP: '₱', BRL: 'R$', ARS: 'ARS$', MXN: 'Mex$',
  };
  return map[currency] ?? currency;
}

/** 格式化价格数值 */
function formatPrice(value: number | undefined, symbol: string): string {
  if (value === undefined || value === null || isNaN(value)) return `${symbol}--`;
  if (value <= 0) return '免费';
  if (value >= 10000) return `${symbol}${(value / 1000).toFixed(1)}k`;
  if (value >= 1000) return `${symbol}${Math.round(value).toLocaleString()}`;
  return `${symbol}${value.toFixed(2)}`;
}

/** 格式化数字 */
function formatNumber(n: number): string {
  return n.toLocaleString('zh-CN');
}

/** 判断是否运行在 Tauri 环境中 */
function isTauriEnv(): boolean {
  return typeof window !== 'undefined'
    && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
}

/** 通过 Tauri 原生对话框选择并读取愿望单 JSON 文件 */
async function readFileViaTauri(): Promise<{ content: string; fileName: string } | null> {
  if (!isTauriEnv()) return null;
  try {
    const [{ open }, { readTextFile }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const selected = await open({
      multiple: false,
      filters: [{ name: 'Wishlist JSON', extensions: ['json'] }],
      title: '选择愿望单 JSON 文件',
    });
    if (typeof selected !== 'string' || !selected) return null;
    const content = await readTextFile(selected);
    const fileName = selected.split(/[\\/]/).pop() || 'wishlist.json';
    return { content, fileName };
  } catch (err) {
    console.warn('[WishlistDashboard] Tauri 文件选择失败，回退到 input:', err);
    return null;
  }
}

/** 通过 <input type="file"> 读取文件（Web 兜底，Tauri 也可用） */
function readFileViaInput(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('文件读取失败'));
    reader.readAsText(file, 'utf-8');
  });
}

/** 计算列表展示用的"显示价格"——优先使用格式化字符串 */
function getDisplayPrice(item: UnifiedWishlist, symbol: string): string {
  if (item.isFree) return '免费';
  if (item.formattedPrice) return item.formattedPrice;
  return formatPrice(item.currentPrice, symbol);
}

/** 计算列表展示用的"显示原价" */
function getDisplayOrigPrice(item: UnifiedWishlist, symbol: string): string | null {
  if (item.isFree) return null;
  if (item.formattedOrigPrice && item.currentDiscount && item.currentDiscount > 0) {
    return item.formattedOrigPrice;
  }
  if (item.originalPrice && item.currentDiscount && item.currentDiscount > 0) {
    return formatPrice(item.originalPrice, symbol);
  }
  return null;
}

// ═══════════════════════════════════════════════════════
// 子组件：KPI 卡片
// ═══════════════════════════════════════════════════════

function KpiCard({ icon, label, value, sub, iconWrapperClass }: KpiCardProps) {
  return (
    <div className="group relative flex-1 min-w-[150px] overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-sm transition-all hover:border-white/20 hover:bg-white/[0.05] hover:-translate-y-0.5">
      <div
        className={cn(
          'pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-40',
          iconWrapperClass,
        )}
      />
      <div className={cn('relative mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg', iconWrapperClass)}>
        {icon}
      </div>
      <div className="relative text-2xl font-bold tabular-nums text-white">{value}</div>
      <div className="mt-0.5 text-xs text-slate-400">{label}</div>
      {sub && (
        <div className="mt-1 truncate text-[10px] text-slate-500" title={sub}>{sub}</div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件：图表面板容器
// ═══════════════════════════════════════════════════════

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
      {children}
    </div>
  );
}

function EmptyChart({ height }: { height: number }) {
  return (
    <div
      className="flex items-center justify-center text-xs text-slate-500"
      style={{ height }}
    >
      暂无数据
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件：各 ECharts 图表
// ═══════════════════════════════════════════════════════

function PriceDistChart({ data, height = 220 }: { data: WishlistAnalytics['priceBuckets']; height?: number }) {
  const option = useMemo(() => ({
    tooltip: { ...TOOLTIP_STYLE, trigger: 'axis' as const },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '8%', containLabel: true },
    xAxis: {
      type: 'category' as const,
      data: data.map((d) => d.label),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
    },
    yAxis: {
      type: 'value' as const,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
      splitLine: { lineStyle: { color: SPLIT_LINE_COLOR } },
    },
    series: [{
      type: 'bar' as const,
      data: data.map((d) => d.count),
      barWidth: '55%',
      itemStyle: { borderRadius: [5, 5, 0, 0], color: GRADIENT_PINK },
      emphasis: { itemStyle: { color: 'rgba(244,63,94,0.95)' } },
    }],
  }), [data]);

  if (!data.some((d) => d.count > 0)) return <EmptyChart height={height} />;
  return (
    <div style={{ height }}>
      <ReactECharts option={option} style={{ height: '100%', width: '100%' }} />
    </div>
  );
}

function DiscountDistChart({ data, height = 220 }: { data: WishlistAnalytics['discountBuckets']; height?: number }) {
  const option = useMemo(() => ({
    tooltip: { ...TOOLTIP_STYLE, trigger: 'axis' as const },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '8%', containLabel: true },
    xAxis: {
      type: 'category' as const,
      data: data.map((d) => d.label),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
    },
    yAxis: {
      type: 'value' as const,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
      splitLine: { lineStyle: { color: SPLIT_LINE_COLOR } },
    },
    series: [{
      type: 'bar' as const,
      data: data.map((d) => d.count),
      barWidth: '55%',
      itemStyle: { borderRadius: [5, 5, 0, 0], color: GRADIENT_ORANGE },
      emphasis: { itemStyle: { color: 'rgba(251,146,60,0.95)' } },
    }],
  }), [data]);

  if (!data.some((d) => d.count > 0)) return <EmptyChart height={height} />;
  return (
    <div style={{ height }}>
      <ReactECharts option={option} style={{ height: '100%', width: '100%' }} />
    </div>
  );
}

function AddedTimelineChart({ data, height = 220 }: { data: WishlistAnalytics['addedByYear']; height?: number }) {
  const option = useMemo(() => ({
    tooltip: { ...TOOLTIP_STYLE, trigger: 'axis' as const },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '8%', containLabel: true },
    xAxis: {
      type: 'category' as const,
      data: data.map((d) => d.year),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
      boundaryGap: false,
    },
    yAxis: {
      type: 'value' as const,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
      splitLine: { lineStyle: { color: SPLIT_LINE_COLOR } },
    },
    series: [{
      type: 'line' as const,
      data: data.map((d) => d.count),
      smooth: true,
      symbol: 'circle',
      symbolSize: 6,
      lineStyle: { color: '#6366f1', width: 2 },
      itemStyle: { color: '#6366f1' },
      areaStyle: {
        color: {
          type: 'linear' as const, x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(99,102,241,0.35)' },
            { offset: 1, color: 'rgba(99,102,241,0.02)' },
          ],
        },
      },
    }],
  }), [data]);

  if (data.length === 0) return <EmptyChart height={height} />;
  return (
    <div style={{ height }}>
      <ReactECharts option={option} style={{ height: '100%', width: '100%' }} />
    </div>
  );
}

function TopTagsChart({ data, height = 320 }: { data: WishlistAnalytics['topTags']; height?: number }) {
  const option = useMemo(() => {
    const sorted = [...data].reverse(); // y 轴从底部往上，先放小的
    return {
      tooltip: { ...TOOLTIP_STYLE, trigger: 'axis' as const },
      grid: { left: '3%', right: '8%', bottom: '3%', top: '3%', containLabel: true },
      xAxis: {
        type: 'value' as const,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
        splitLine: { lineStyle: { color: SPLIT_LINE_COLOR } },
      },
      yAxis: {
        type: 'category' as const,
        data: sorted.map((d) => d.name),
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11, width: 90, overflow: 'truncate' as const },
      },
      series: [{
        type: 'bar' as const,
        data: sorted.map((d) => d.count),
        barWidth: '60%',
        itemStyle: { borderRadius: [0, 4, 4, 0], color: GRADIENT_BLUE },
        label: { show: true, position: 'right' as const, color: AXIS_LABEL_COLOR, fontSize: 11 },
      }],
    };
  }, [data]);

  if (data.length === 0) return <EmptyChart height={height} />;
  return (
    <div style={{ height }}>
      <ReactECharts option={option} style={{ height: '100%', width: '100%' }} />
    </div>
  );
}

function ReviewDistChart({ data, height = 220 }: { data: WishlistAnalytics['reviewDist']; height?: number }) {
  const option = useMemo(() => ({
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: 'item' as const,
      formatter: '{b}: {c} ({d}%)',
    },
    series: [{
      type: 'pie' as const,
      radius: ['38%', '62%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      itemStyle: { borderRadius: 4, borderColor: 'rgba(0,0,0,0)', borderWidth: 2 },
      label: {
        show: true, fontSize: 10, color: AXIS_LABEL_COLOR,
        formatter: '{b}\n{d}%',
      },
      labelLine: { length: 8, length2: 6 },
      data: data
        .filter((d) => d.count > 0)
        .map((d, i) => ({
          name: d.label,
          value: d.count,
          itemStyle: { color: REVIEW_COLORS[i % REVIEW_COLORS.length] },
        })),
    }],
  }), [data]);

  if (!data.some((d) => d.count > 0)) return <EmptyChart height={height} />;
  return (
    <div style={{ height }}>
      <ReactECharts option={option} style={{ height: '100%', width: '100%' }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 子组件：游戏列表行
// ═══════════════════════════════════════════════════════

function WishlistItemRow({ item, symbol }: { item: UnifiedWishlist; symbol: string }) {
  const displayPrice = getDisplayPrice(item, symbol);
  const origPrice = getDisplayOrigPrice(item, symbol);
  const discount = item.currentDiscount ?? 0;
  const hasDiscount = discount > 0;
  const reviewPct = item.reviewsPositivePercent;
  const headerImg = `https://cdn.akamai.steamstatic.com/steam/apps/${item.appId}/header.jpg`;
  const storeUrl = item.url || `https://store.steampowered.com/app/${item.appId}`;

  return (
    <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-3 transition-colors hover:bg-white/[0.05]">
      <img
        src={headerImg}
        alt={item.name}
        className="h-14 w-24 flex-shrink-0 rounded-md object-cover"
        loading="lazy"
        onError={(e: ChangeEvent<HTMLImageElement>) => {
          e.currentTarget.style.visibility = 'hidden';
        }}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-white">{item.name}</p>
          {item.typeName && item.typeName !== '游戏' && (
            <span className="flex-shrink-0 rounded bg-slate-700/60 px-1.5 py-0.5 text-[10px] text-slate-300">
              {item.typeName}
            </span>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
          {item.addedDate && (
            <span className="inline-flex items-center gap-1">
              <Clock size={11} /> {item.addedDate}
            </span>
          )}
          {reviewPct !== undefined && (
            <span className="inline-flex items-center gap-1">
              <Star size={11} className="text-amber-400" /> {reviewPct.toFixed(0)}%
            </span>
          )}
          {item.isFree && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
              <Gift size={11} /> 免费
            </span>
          )}
          {item.isEarlyAccess && (
            <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">抢先体验</span>
          )}
          {item.isComingSoon && (
            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-300">即将推出</span>
          )}
          {item.priority !== undefined && item.priority > 0 && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
              优先级 {item.priority}
            </span>
          )}
        </div>

        {item.tags && item.tags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1 overflow-hidden">
            {item.tags.slice(0, 4).map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-0.5 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400"
              >
                <Tag size={9} /> {t}
              </span>
            ))}
            {item.tags.length > 4 && (
              <span className="px-1 text-[10px] text-slate-500">+{item.tags.length - 4}</span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-shrink-0 flex-col items-end gap-1">
        <div className="flex items-baseline gap-1.5">
          {hasDiscount && origPrice && (
            <span className="text-xs text-slate-500 line-through">{origPrice}</span>
          )}
          <span className={cn('text-sm font-semibold', hasDiscount ? 'text-emerald-400' : 'text-white')}>
            {displayPrice}
          </span>
        </div>
        {hasDiscount && (
          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
            -{discount}%
          </span>
        )}
        <a
          href={storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[10px] text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          title="在 Steam 商店查看"
        >
          <ExternalLink size={11} /> Steam
        </a>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// 主组件
// ═══════════════════════════════════════════════════════

export function WishlistDashboard() {
  // ─── 数据状态 ───
  const [items, setItems] = useState<UnifiedWishlist[]>([]);
  const [meta, setMeta] = useState<WishlistMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');

  // ─── 搜索 / 排序 / 筛选状态 ───
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('addedDate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [filter, setFilter] = useState<FilterKey>('all');

  // ─── 隐藏文件输入 ref（input[type=file] 兜底） ───
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── 虚拟滚动容器 ref ───
  const scrollRef = useRef<HTMLDivElement>(null);

  // ─── 多维分析（自动重算） ───
  const analytics = useMemo<WishlistAnalytics>(() => analyzeWishlist(items), [items]);

  // ─── 货币符号 ───
  const currencySymbol = useMemo(() => getCurrencySymbol(meta?.currency), [meta?.currency]);

  // ─── 过滤 + 排序后的列表 ───
  const filteredSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = items;

    // 搜索
    if (q) {
      list = list.filter((it) => {
        const name = it.name.toLowerCase();
        const appIdStr = String(it.appId);
        return name.includes(q) || appIdStr.includes(q);
      });
    }

    // 筛选
    switch (filter) {
      case 'onSale':
        list = list.filter((it) => it.onSale || (it.currentDiscount ?? 0) > 0);
        break;
      case 'free':
        list = list.filter((it) => it.isFree);
        break;
      case 'comingSoon':
        list = list.filter((it) => it.isComingSoon);
        break;
      case 'all':
      default:
        break;
    }

    // 排序
    const dir = sortDir === 'asc' ? 1 : -1;
    const sorted = [...list].sort((a, b) => {
      switch (sortKey) {
        case 'price': {
          const av = a.currentPrice ?? 0;
          const bv = b.currentPrice ?? 0;
          return (av - bv) * dir;
        }
        case 'discount': {
          const av = a.currentDiscount ?? 0;
          const bv = b.currentDiscount ?? 0;
          return (av - bv) * dir;
        }
        case 'review': {
          const av = a.reviewsPositivePercent ?? -1;
          const bv = b.reviewsPositivePercent ?? -1;
          return (av - bv) * dir;
        }
        case 'name':
          return a.name.localeCompare(b.name, 'zh-CN') * dir;
        case 'addedDate':
        default: {
          const av = a.addedTimestamp ?? (a.addedDate ? Date.parse(a.addedDate) : 0);
          const bv = b.addedTimestamp ?? (b.addedDate ? Date.parse(b.addedDate) : 0);
          return (av - bv) * dir;
        }
      }
    });

    return sorted;
  }, [items, searchQuery, filter, sortKey, sortDir]);

  // ─── 虚拟滚动 ───
  const virtualizer = useVirtualizer({
    count: filteredSorted.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 96,
    overscan: 8,
  });

  // ─── 导入处理 ───
  const handleImportContent = useCallback(
    (content: string, _fileName?: string) => {
      setLoading(true);
      setError(null);
      try {
        // 1) 提取导出元信息（自动识别 v2.1 / legacy）
        const extractedMeta = extractWishlistMeta(content);
        setMeta(extractedMeta);

        // 2) 调用 data-core 的 parseWishlistJSON（已支持 v2.1 smallfork 与旧版）
        const parseResult = parseWishlistJSON(content);

        if (!parseResult.success || parseResult.data.length === 0) {
          const errMsg = parseResult.errors.length > 0
            ? parseResult.errors[0]
            : '未解析到愿望单数据，请检查文件格式';
          setError(errMsg);
          setItems([]);
          setLoading(false);
          return;
        }

        // 3) 类型守卫标记来源（仅用于 UI 展示）
        let isV21 = false;
        try {
          const parsed = JSON.parse(content);
          isV21 = isWishlistV21(parsed);
        } catch {
          // ignore
        }

        setItems(parseResult.data);
        setSourceLabel(
          isV21
            ? `v2.1 smallfork · ${parseResult.data.length} 款`
            : `${extractedMeta?.formatVersion ?? 'legacy'} · ${parseResult.data.length} 款`,
        );

        if (parseResult.warnings.length > 0) {
          console.warn('[WishlistDashboard] 解析警告:', parseResult.warnings);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(`解析失败: ${msg}`);
        setItems([]);
        setMeta(null);
        setSourceLabel('');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const handlePickFile = useCallback(async () => {
    setError(null);
    try {
      const tauriResult = await readFileViaTauri();
      if (tauriResult) {
        // Tauri 路径：同步触发解析（loading 由 handleImportContent 内部管理）
        setLoading(true);
        handleImportContent(tauriResult.content, tauriResult.fileName);
        return;
      }
      // 非 Tauri 环境：触发隐藏 input。
      // 不在此处设置 loading=true，因为 input 选择是异步用户动作，
      // loading 状态会在 handleFileInputChange 中按需设置。
      fileInputRef.current?.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : '文件选择失败');
      setLoading(false);
    }
  }, [handleImportContent]);

  const handleFileInputChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const content = await readFileViaInput(file);
        handleImportContent(content, file.name);
      } catch (err) {
        setError(err instanceof Error ? err.message : '文件读取失败');
        setLoading(false);
      } finally {
        // 重置 input 以允许再次选择同一文件
        e.target.value = '';
      }
    },
    [handleImportContent],
  );

  const handleClear = useCallback(() => {
    setItems([]);
    setMeta(null);
    setError(null);
    setSourceLabel('');
    setSearchQuery('');
    setFilter('all');
  }, []);

  // ─── 切换排序方向 ───
  const toggleSortDir = useCallback(() => {
    setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
  }, []);

  // ─── 组件卸载时清理（防御性） ───
  useEffect(() => {
    return () => {
      setLoading(false);
    };
  }, []);

  const hasData = items.length > 0;
  const totalValueSub = analytics.totalOriginalValue > analytics.totalValue
    ? `原价 ${formatPrice(analytics.totalOriginalValue, currencySymbol)} · 省 ${formatPrice(analytics.totalOriginalValue - analytics.totalValue, currencySymbol)}`
    : `均价 ${formatPrice(analytics.avgPrice, currencySymbol)}`;

  return (
    <div className="space-y-6">
      {/* ─── 顶部标题 + 导入区 ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Heart size={18} className="text-pink-400" />
            愿望单仪表盘
            {sourceLabel && (
              <span className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] font-normal text-slate-400">
                {sourceLabel}
              </span>
            )}
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            {hasData
              ? `共 ${formatNumber(items.length)} 款 · 当前显示 ${formatNumber(filteredSorted.length)} 款`
              : '导入 Steam 愿望单导出文件，查看多维度分析'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasData && (
            <button
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <X size={14} /> 清空
            </button>
          )}
          <button
            onClick={handlePickFile}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-500/20 transition-all hover:from-indigo-400 hover:to-violet-400 hover:shadow-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 size={14} className="animate-spin" /> 解析中...
              </>
            ) : (
              <>
                <Upload size={14} /> 导入愿望单
              </>
            )}
          </button>
          {/* 隐藏的 file input，作为 Tauri 不可用时的兜底 */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileInputChange}
          />
        </div>
      </div>

      {/* ─── 错误提示 ─── */}
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">导入失败</p>
            <p className="mt-0.5 text-xs text-red-300/80">{error}</p>
          </div>
          <button
            onClick={() => setError(null)}
            className="rounded p-1 transition-colors hover:bg-red-500/20"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ─── 空状态 ─── */}
      {!hasData && !error && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.02] py-16">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-pink-500/10">
            <Heart size={28} className="text-pink-400/60" />
          </div>
          <p className="mt-4 text-sm font-medium text-slate-300">愿望单为空</p>
          <p className="mt-1 text-xs text-slate-500">
            支持 Steam 原生 wishlist.json 与 v2.1 smallfork 导出格式
          </p>
          <button
            onClick={handlePickFile}
            disabled={loading}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-500/20 transition-all hover:from-indigo-400 hover:to-violet-400 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 size={14} className="animate-spin" /> 解析中...
              </>
            ) : (
              <>
                <Upload size={14} /> 选择 JSON 文件
              </>
            )}
          </button>
        </div>
      )}

      {/* ─── KPI 行 ─── */}
      {hasData && (
        <div className="flex flex-wrap gap-3">
          <KpiCard
            icon={<Heart size={16} className="text-pink-400" />}
            label="愿望单总数"
            value={formatNumber(analytics.totalGames)}
            sub={meta?.exportTime ? `导出于 ${new Date(meta.exportTime).toLocaleDateString('zh-CN')}` : undefined}
            iconWrapperClass="bg-pink-500/10"
          />
          <KpiCard
            icon={<DollarSign size={16} className="text-emerald-400" />}
            label={`总价值${meta?.currency ? ` (${meta.currency})` : ''}`}
            value={formatPrice(analytics.totalValue, currencySymbol)}
            sub={totalValueSub}
            iconWrapperClass="bg-emerald-500/10"
          />
          <KpiCard
            icon={<TrendingDown size={16} className="text-orange-400" />}
            label="促销中"
            value={formatNumber(analytics.onSaleCount)}
            sub={`均折 ${analytics.avgDiscount.toFixed(0)}% · 最高 ${analytics.maxDiscount}%`}
            iconWrapperClass="bg-orange-500/10"
          />
          <KpiCard
            icon={<Gift size={16} className="text-indigo-400" />}
            label="免费游戏"
            value={formatNumber(analytics.freeCount)}
            sub={
              analytics.totalGames > 0
                ? `占比 ${((analytics.freeCount / analytics.totalGames) * 100).toFixed(1)}%`
                : undefined
            }
            iconWrapperClass="bg-indigo-500/10"
          />
          <KpiCard
            icon={<Clock size={16} className="text-sky-400" />}
            label="即将推出"
            value={formatNumber(analytics.comingSoonCount)}
            sub={`抢先体验 ${analytics.earlyAccessCount}`}
            iconWrapperClass="bg-sky-500/10"
          />
          <KpiCard
            icon={<Star size={16} className="text-amber-400" />}
            label="平均好评率"
            value={analytics.reviewedCount > 0 ? `${analytics.avgReviewPercent.toFixed(1)}%` : '--'}
            sub={`已评测 ${formatNumber(analytics.reviewedCount)}`}
            iconWrapperClass="bg-amber-500/10"
          />
        </div>
      )}

      {/* ─── 图表区 ─── */}
      {hasData && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <ChartCard title="价格区间分布">
            <PriceDistChart data={analytics.priceBuckets} />
          </ChartCard>
          <ChartCard title="折扣区间分布">
            <DiscountDistChart data={analytics.discountBuckets} />
          </ChartCard>
          <ChartCard title="评测分布">
            <ReviewDistChart data={analytics.reviewDist} />
          </ChartCard>
          <ChartCard title="按年添加时间线">
            <AddedTimelineChart data={analytics.addedByYear} />
          </ChartCard>
          <div className="md:col-span-2 xl:col-span-2">
            <ChartCard title="热门标签 Top 10">
              <TopTagsChart data={analytics.topTags} height={320} />
            </ChartCard>
          </div>
        </div>
      )}

      {/* ─── 游戏列表 ─── */}
      {hasData && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 backdrop-blur-sm">
          {/* 搜索 + 筛选 + 排序 */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索游戏名或 App ID..."
                className="h-9 w-full rounded-lg border border-white/10 bg-white/5 pl-9 pr-8 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-indigo-400/50 focus:outline-none focus:ring-1 focus:ring-indigo-400/30"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 transition-colors hover:text-white"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* 筛选 */}
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 p-1">
              {([
                { key: 'all', label: '全部' },
                { key: 'onSale', label: '促销' },
                { key: 'free', label: '免费' },
                { key: 'comingSoon', label: '即将推出' },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setFilter(opt.key)}
                  className={cn(
                    'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                    filter === opt.key
                      ? 'bg-indigo-500/30 text-indigo-200'
                      : 'text-slate-400 hover:text-white',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* 排序 */}
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="h-9 rounded-lg border border-white/10 bg-white/5 px-3 text-xs text-white transition-colors hover:border-white/20 focus:border-indigo-400/50 focus:outline-none"
            >
              <option value="addedDate" className="bg-slate-800">按添加日期</option>
              <option value="price" className="bg-slate-800">按价格</option>
              <option value="discount" className="bg-slate-800">按折扣</option>
              <option value="review" className="bg-slate-800">按好评率</option>
              <option value="name" className="bg-slate-800">按名称</option>
            </select>
            <button
              onClick={toggleSortDir}
              title={sortDir === 'asc' ? '升序' : '降序'}
              className="flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 text-xs text-slate-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <span>{sortDir === 'asc' ? '升序' : '降序'}</span>
              <ShoppingCart size={12} className="opacity-60" />
            </button>
          </div>

          {/* 虚拟滚动列表 */}
          {filteredSorted.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-sm text-slate-500">
              <Search size={32} className="mb-2 opacity-40" />
              没有匹配的游戏
            </div>
          ) : (
            <div
              ref={scrollRef}
              className="max-h-[600px] overflow-y-auto pr-1"
              style={{ contain: 'strict' }}
            >
              <div
                style={{
                  height: `${virtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {virtualizer.getVirtualItems().map((virtualItem) => {
                  const item = filteredSorted[virtualItem.index];
                  if (!item) return null;
                  return (
                    <div
                      key={item.appId}
                      data-index={virtualItem.index}
                      ref={virtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${virtualItem.start}px)`,
                      }}
                      className="py-1.5"
                    >
                      <WishlistItemRow item={item} symbol={currencySymbol} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default WishlistDashboard;
