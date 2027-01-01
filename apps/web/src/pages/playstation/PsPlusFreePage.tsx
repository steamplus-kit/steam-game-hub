/**
 * PS Plus 会免游戏汇总页面
 *
 * 从远程 JSON 获取 PlayStation Plus 会免游戏数据，展示 Steam 对应游戏封面。
 * 缺失封面时使用蓝色 PS 平台渐变背景替代。
 *
 * 功能：
 * - 列表 / 封面视图切换
 * - 多档会员筛选（基础档 / 升级档 / 高级档）
 * - 状态筛选（在库 / 领取中 / 已过期 / 已出库 / 即将出库）
 * - 平台版本筛选（PS4 / PS5）
 * - 月份筛选
 * - 日期 / 档位 / 名称排序
 * - 搜索
 * - 分页
 */

import { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Gamepad2, Search, Grid3X3, List, RefreshCw, Gift,
  ExternalLink, Calendar, Loader2, AlertCircle, Crown, Box, Sparkles,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { PaginationBar } from '../../components/shared/PaginationBar';
import { PS_COLORS, PS_BUTTONS } from './constants';
import {
  type PsPlusGame,
  type PsPlusDataResponse,
  fetchPsPlusGames,
  getCachedPsPlusGames,
  getCacheTimestamp,
  extractGameName,
  parseStatusDate,
  formatStatusDate,
  getSteamStoreUrl,
  getSteamCoverUrl,
  getTierConfig,
  getStatusConfig,
  getMonthList,
  PS_PLUS_TIERS,
  STEAM_CDN_COUNT,
} from '../../services/psplusFreeService';

// ═══════════════════════════════════════════════════════
// 类型与常量
// ═══════════════════════════════════════════════════════

type ViewMode = 'grid' | 'list';
type SortField = 'dateDesc' | 'dateAsc' | 'tierAsc' | 'tierDesc' | 'nameAsc' | 'nameDesc';
type TierFilter = 'all' | 1 | 2 | 3;
type StatusFilter = 'all' | string;
type VersionFilter = 'all' | 'PS4' | 'PS5';

const PAGE_SIZE = 60;

interface FilterState {
  search: string;
  tier: TierFilter;
  status: StatusFilter;
  version: VersionFilter;
  month: string; // 'all' or monthSort value
}

const DEFAULT_FILTERS: FilterState = {
  search: '',
  tier: 'all',
  status: 'all',
  version: 'all',
  month: 'all',
};

// ═══════════════════════════════════════════════════════
// 封面组件：Steam 封面 + 蓝色 PS 背景降级
// ═══════════════════════════════════════════════════════

/** 蓝色 PS 平台占位背景 */
function PsBluePlaceholder({ name, className }: { name: string; className?: string }) {
  return (
    <div
      className={cn('flex items-center justify-center overflow-hidden', className)}
      style={{
        background: `linear-gradient(135deg, ${PS_COLORS.primary} 0%, ${PS_COLORS.secondary} 100%)`,
      }}
    >
      <div className="flex flex-col items-center gap-1.5 p-2 text-center">
        <Gamepad2 className="h-7 w-7 text-white/25" />
        <span className="line-clamp-2 px-1 text-[10px] font-medium leading-tight text-white/60">
          {name}
        </span>
      </div>
    </div>
  );
}

/** Steam 封面 + 多 CDN 降级 + PS 蓝色背景兜底 */
function PsGameCover({
  steamAppId,
  name,
  className,
}: {
  steamAppId: string | null;
  name: string;
  className?: string;
}) {
  const [cdnIndex, setCdnIndex] = useState(0);
  const [failed, setFailed] = useState(false);

  // 无 Steam App ID → 直接显示蓝色 PS 背景
  if (!steamAppId || failed) {
    return <PsBluePlaceholder name={name} className={className} />;
  }

  return (
    <img
      src={getSteamCoverUrl(steamAppId, cdnIndex)}
      alt={name}
      loading="lazy"
      className={className}
      onError={() => {
        if (cdnIndex < STEAM_CDN_COUNT - 1) {
          setCdnIndex((prev) => prev + 1);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}

// ═══════════════════════════════════════════════════════
// 档位徽章
// ═══════════════════════════════════════════════════════

function TierBadge({ tier, size = 'sm' }: { tier: 1 | 2 | 3; size?: 'xs' | 'sm' }) {
  const config = getTierConfig(tier);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-bold text-white',
        size === 'xs' ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]',
      )}
      style={{ background: config.gradient }}
    >
      {config.short}
    </span>
  );
}

// ═══════════════════════════════════════════════════════
// 状态徽章
// ═══════════════════════════════════════════════════════

function StatusBadge({ statusName }: { statusName: string }) {
  const config = getStatusConfig(statusName);
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium"
      style={{ color: config.color, backgroundColor: config.bgColor }}
    >
      {config.label}
    </span>
  );
}

// ═══════════════════════════════════════════════════════
// 统计卡片
// ═══════════════════════════════════════════════════════

interface StatCardProps {
  label: string;
  value: number | string;
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
  delay: number;
  active?: boolean;
  onClick?: () => void;
}

function StatCard({ label, value, icon: Icon, gradient, delay, active, onClick }: StatCardProps) {
  return (
    <motion.button
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay }}
      whileHover={{ scale: 1.02, y: -2 }}
      onClick={onClick}
      className={cn(
        'relative overflow-hidden rounded-xl border p-4 text-left transition-all',
        active
          ? 'border-white/20 ring-2 ring-white/20'
          : 'border-white/[0.06] hover:border-white/15',
      )}
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.12)' }}
    >
      <div
        className="absolute -right-4 -top-4 h-20 w-20 rounded-full opacity-10 blur-2xl"
        style={{ background: gradient }}
      />
      <div className="relative flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-gray-400">{label}</p>
          <p className="mt-1.5 text-2xl font-bold text-white tabular-nums">{value}</p>
        </div>
        <div
          className="flex h-9 w-9 items-center justify-center rounded-lg"
          style={{ background: gradient }}
        >
          <Icon className="h-4 w-4 text-white" />
        </div>
      </div>
    </motion.button>
  );
}

// ═══════════════════════════════════════════════════════
// 网格卡片（封面视图）
// ═══════════════════════════════════════════════════════

function GameGridCard({ game, index }: { game: PsPlusGame; index: number }) {
  const name = extractGameName(game.psstore, game.steamAppId);
  const steamUrl = getSteamStoreUrl(game.steamAppId);
  const tierConfig = getTierConfig(game.tier);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.015, 0.3) }}
      whileHover={{ y: -4 }}
      className="group relative overflow-hidden rounded-xl border border-white/[0.06] bg-card transition-all hover:border-white/15 hover:shadow-xl"
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.08)' }}
    >
      {/* 封面 */}
      <div className="relative aspect-video overflow-hidden">
        <PsGameCover
          steamAppId={game.steamAppId}
          name={name}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />

        {/* 渐变遮罩 */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

        {/* 档位标签 */}
        <div className="absolute left-2 top-2">
          <TierBadge tier={game.tier} size="xs" />
        </div>

        {/* 状态标签 */}
        <div className="absolute right-2 top-2">
          <StatusBadge statusName={game.statusName} />
        </div>

        {/* 平台版本标签 */}
        <div className="absolute bottom-2 left-2 flex gap-1">
          {game.versions.map((v) => (
            <span
              key={v}
              className="rounded bg-black/50 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur"
            >
              {v}
            </span>
          ))}
        </div>

        {/* 外链按钮 */}
        <div className="absolute bottom-2 right-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          {steamUrl && (
            <a
              href={steamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded bg-black/60 p-1 text-white backdrop-blur transition-colors hover:bg-blue-600"
              title="Steam 商店"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {game.psstore && (
            <a
              href={game.psstore}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded bg-black/60 p-1 text-white backdrop-blur transition-colors hover:bg-blue-600"
              title="PlayStation Store"
            >
              <Gamepad2 className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* 信息区 */}
      <div className="p-2.5">
        <h3
          className="line-clamp-1 text-sm font-semibold text-white"
          title={name}
        >
          {name}
        </h3>
        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-gray-400">
          <Calendar className="h-3 w-3" />
          <span>{game.month}</span>
          <span className="text-gray-600">·</span>
          <span>{formatStatusDate(game.statusDate)}</span>
        </div>
      </div>

      {/* 底部色条 */}
      <div
        className="absolute bottom-0 left-0 right-0 h-[2px]"
        style={{ background: tierConfig.gradient }}
      />
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════
// 列表行（列表视图）
// ═══════════════════════════════════════════════════════

function GameListRow({ game, index }: { game: PsPlusGame; index: number }) {
  const name = extractGameName(game.psstore, game.steamAppId);
  const steamUrl = getSteamStoreUrl(game.steamAppId);

  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.01, 0.2) }}
      className="group flex items-center gap-3 rounded-lg border border-transparent p-2.5 transition-all hover:border-white/10 hover:bg-white/[0.03]"
    >
      {/* 封面缩略图 */}
      <div className="relative h-12 w-20 flex-shrink-0 overflow-hidden rounded-md">
        <PsGameCover
          steamAppId={game.steamAppId}
          name={name}
          className="h-full w-full object-cover"
        />
        <div
          className="absolute bottom-0 left-0 right-0 h-[2px]"
          style={{ background: getTierConfig(game.tier).gradient }}
        />
      </div>

      {/* 名称 + 日期 */}
      <div className="min-w-0 flex-1">
        <h3
          className="truncate text-sm font-medium text-white"
          title={name}
        >
          {name}
        </h3>
        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-gray-400">
          <span className="flex items-center gap-1">
            <Calendar className="h-2.5 w-2.5" />
            {game.month}
          </span>
          <span className="text-gray-600">·</span>
          <span>{formatStatusDate(game.statusDate)}</span>
        </div>
      </div>

      {/* 平台版本 */}
      <div className="hidden flex-shrink-0 gap-1 sm:flex">
        {game.versions.map((v) => (
          <span
            key={v}
            className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-gray-300"
          >
            {v}
          </span>
        ))}
      </div>

      {/* 档位 */}
      <div className="flex-shrink-0">
        <TierBadge tier={game.tier} size="xs" />
      </div>

      {/* 状态 */}
      <div className="hidden flex-shrink-0 md:block">
        <StatusBadge statusName={game.statusName} />
      </div>

      {/* 外链 */}
      <div className="flex flex-shrink-0 gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        {steamUrl && (
          <a
            href={steamUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded p-1 text-gray-400 transition-colors hover:bg-blue-600 hover:text-white"
            title="Steam 商店"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {game.psstore && (
          <a
            href={game.psstore}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded p-1 text-gray-400 transition-colors hover:bg-blue-600 hover:text-white"
            title="PlayStation Store"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════
// 筛选工具栏
// ═══════════════════════════════════════════════════════

interface FilterBarProps {
  filters: FilterState;
  onFilterChange: (patch: Partial<FilterState>) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  sortBy: SortField;
  onSortChange: (sort: SortField) => void;
  months: Array<{ value: string; label: string }>;
  resultCount: number;
}

function FilterBar({
  filters,
  onFilterChange,
  viewMode,
  onViewModeChange,
  sortBy,
  onSortChange,
  months,
  resultCount,
}: FilterBarProps) {
  const tierOptions: Array<{ key: TierFilter; label: string; icon: React.ReactNode }> = [
    { key: 'all', label: '全部', icon: <Sparkles className="h-3 w-3" /> },
    { key: 1, label: '基础档', icon: <Gift className="h-3 w-3" /> },
    { key: 2, label: '升级档', icon: <Box className="h-3 w-3" /> },
    { key: 3, label: '高级档', icon: <Crown className="h-3 w-3" /> },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="space-y-3 rounded-xl border border-white/[0.06] p-4"
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.08)' }}
    >
      {/* 第一行：搜索 + 排序 + 视图切换 */}
      <div className="flex flex-wrap items-center gap-3">
        {/* 搜索框 */}
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            placeholder="搜索游戏名..."
            className="h-9 w-full rounded-lg border border-white/10 bg-white/5 pl-9 pr-3 text-sm text-white placeholder-gray-500 focus:border-blue-500/50 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
          />
        </div>

        {/* 排序 */}
        <select
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as SortField)}
          className="h-9 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-white focus:border-blue-500/50 focus:outline-none"
        >
          <option value="dateDesc" className="bg-gray-900">日期↓</option>
          <option value="dateAsc" className="bg-gray-900">日期↑</option>
          <option value="tierAsc" className="bg-gray-900">档位↑</option>
          <option value="tierDesc" className="bg-gray-900">档位↓</option>
          <option value="nameAsc" className="bg-gray-900">名称↑</option>
          <option value="nameDesc" className="bg-gray-900">名称↓</option>
        </select>

        {/* 视图切换 */}
        <div className="flex items-center gap-0.5 rounded-lg bg-white/5 p-0.5">
          <button
            onClick={() => onViewModeChange('grid')}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              viewMode === 'grid'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-gray-500 hover:text-gray-300',
            )}
            title="封面视图"
          >
            <Grid3X3 className="h-4 w-4" />
          </button>
          <button
            onClick={() => onViewModeChange('list')}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              viewMode === 'list'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-gray-500 hover:text-gray-300',
            )}
            title="列表视图"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 第二行：档位筛选 + 状态 + 版本 + 月份 */}
      <div className="flex flex-wrap items-center gap-2">
        {/* 档位筛选按钮组 */}
        <div className="flex items-center gap-1">
          {tierOptions.map((opt) => (
            <button
              key={String(opt.key)}
              onClick={() => onFilterChange({ tier: opt.key })}
              className={cn(
                'flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-all',
                filters.tier === opt.key
                  ? 'text-white ring-1 ring-white/20'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-white/5',
              )}
              style={
                filters.tier === opt.key
                  ? { background: opt.key === 'all' ? PS_COLORS.secondary : getTierConfig(opt.key as 1 | 2 | 3).gradient }
                  : undefined
              }
            >
              {opt.icon}
              {opt.label}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-white/10" />

        {/* 状态筛选 */}
        <select
          value={filters.status}
          onChange={(e) => onFilterChange({ status: e.target.value })}
          className="h-8 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs text-white focus:border-blue-500/50 focus:outline-none"
        >
          <option value="all" className="bg-gray-900">全部状态</option>
          <option value="在库" className="bg-gray-900">在库</option>
          <option value="领取中" className="bg-gray-900">领取中</option>
          <option value="截止领取" className="bg-gray-900">已过期</option>
          <option value="即将出库" className="bg-gray-900">即将出库</option>
          <option value="已出库" className="bg-gray-900">已出库</option>
        </select>

        {/* 版本筛选 */}
        <select
          value={filters.version}
          onChange={(e) => onFilterChange({ version: e.target.value as VersionFilter })}
          className="h-8 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs text-white focus:border-blue-500/50 focus:outline-none"
        >
          <option value="all" className="bg-gray-900">全部平台</option>
          <option value="PS5" className="bg-gray-900">PS5</option>
          <option value="PS4" className="bg-gray-900">PS4</option>
        </select>

        {/* 月份筛选 */}
        <select
          value={filters.month}
          onChange={(e) => onFilterChange({ month: e.target.value })}
          className="h-8 max-w-[140px] rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs text-white focus:border-blue-500/50 focus:outline-none"
        >
          <option value="all" className="bg-gray-900">全部月份</option>
          {months.map((m) => (
            <option key={m.value} value={m.value} className="bg-gray-900">
              {m.label}
            </option>
          ))}
        </select>

        {/* 结果计数 */}
        <span className="ml-auto text-xs text-gray-500 tabular-nums">
          {resultCount} 款
        </span>

        {/* 清除筛选 */}
        {(filters.search || filters.tier !== 'all' || filters.status !== 'all' ||
          filters.version !== 'all' || filters.month !== 'all') && (
          <button
            onClick={() =>
              onFilterChange({
                search: '',
                tier: 'all',
                status: 'all',
                version: 'all',
                month: 'all',
              })
            }
            className="text-xs text-gray-500 transition-colors hover:text-gray-300"
          >
            清除
          </button>
        )}
      </div>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════
// 主页面
// ═══════════════════════════════════════════════════════

export default function PsPlusFreePage() {
  const { ready } = usePlatformContext();

  // 数据状态
  const [data, setData] = useState<PsPlusDataResponse | null>(() => getCachedPsPlusGames());
  const [loading, setLoading] = useState(!getCachedPsPlusGames());
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cacheTime, setCacheTime] = useState<number | null>(() => getCacheTimestamp());

  // 筛选与视图状态
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortField>('dateDesc');
  const [page, setPage] = useState(1);

  // ── 数据获取 ──
  const loadData = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else if (!data) setLoading(true);
    setError(null);

    try {
      const result = await fetchPsPlusGames(force);
      setData(result);
      setCacheTime(getCacheTimestamp());
    } catch (err) {
      setError(err instanceof Error ? err.message : '数据加载失败');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [data]);

  useEffect(() => {
    if (!data) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 月份列表 ──
  const months = useMemo(() => (data ? getMonthList(data.games) : []), [data]);

  // ── 筛选 + 排序 ──
  const filteredGames = useMemo(() => {
    if (!data?.games) return [];

    let result = [...data.games];

    // 搜索
    if (filters.search) {
      const s = filters.search.toLowerCase().trim();
      result = result.filter((g) => {
        const name = extractGameName(g.psstore, g.steamAppId).toLowerCase();
        return name.includes(s) || (g.steamAppId && g.steamAppId.includes(s));
      });
    }

    // 档位筛选
    if (filters.tier !== 'all') {
      result = result.filter((g) => g.tier === filters.tier);
    }

    // 状态筛选
    if (filters.status !== 'all') {
      result = result.filter((g) => g.statusName === filters.status);
    }

    // 版本筛选
    if (filters.version !== 'all') {
      result = result.filter((g) => g.versions.includes(filters.version));
    }

    // 月份筛选
    if (filters.month !== 'all') {
      result = result.filter((g) => g.monthSort === filters.month);
    }

    // 排序
    result.sort((a, b) => {
      switch (sortBy) {
        case 'dateDesc':
          return parseStatusDate(b.statusDate) - parseStatusDate(a.statusDate);
        case 'dateAsc':
          return parseStatusDate(a.statusDate) - parseStatusDate(b.statusDate);
        case 'tierAsc':
          return a.tier - b.tier;
        case 'tierDesc':
          return b.tier - a.tier;
        case 'nameAsc':
          return extractGameName(a.psstore, a.steamAppId).localeCompare(
            extractGameName(b.psstore, b.steamAppId),
          );
        case 'nameDesc':
          return extractGameName(b.psstore, b.steamAppId).localeCompare(
            extractGameName(a.psstore, a.steamAppId),
          );
        default:
          return 0;
      }
    });

    return result;
  }, [data, filters, sortBy]);

  // ── 分页 ──
  const totalPages = Math.ceil(filteredGames.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const pagedGames = useMemo(
    () => filteredGames.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredGames, currentPage],
  );

  // 筛选变化时重置页码
  useEffect(() => {
    setPage(1);
  }, [filters, sortBy]);

  // ── 统计 ──
  const stats = useMemo(() => {
    if (!data?.games) return { total: 0, essential: 0, extra: 0, premium: 0 };
    return {
      total: data.games.length,
      essential: data.games.filter((g) => g.tier === 1).length,
      extra: data.games.filter((g) => g.tier === 2).length,
      premium: data.games.filter((g) => g.tier === 3).length,
    };
  }, [data]);

  // ── 筛选操作 ──
  const handleFilterChange = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  // ── 加载中 ──
  if (!ready || loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
          <p className="text-sm text-gray-400">正在加载 PS Plus 会免数据...</p>
        </div>
      </div>
    );
  }

  // ── 错误 ──
  if (error && !data) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-center">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ background: `linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})` }}
          >
            <AlertCircle className="h-8 w-8 text-white" />
          </div>
          <div>
            <p className="text-lg font-medium text-white">数据加载失败</p>
            <p className="mt-1 text-sm text-gray-400">{error}</p>
          </div>
          <button
            onClick={() => loadData(true)}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors"
            style={{ backgroundColor: PS_COLORS.secondary }}
          >
            <RefreshCw className="h-4 w-4" />
            重试
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      {/* ─── 页面标题 ─── */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex items-center justify-between"
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{
              background: `linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})`,
            }}
          >
            <Gift className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">PS 会免</h1>
            <p className="text-sm text-gray-400">
              PlayStation Plus 会免游戏汇总 · {stats.total} 款游戏
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {cacheTime && (
            <span className="hidden text-xs text-gray-500 sm:block">
              最后更新: {new Date(cacheTime).toLocaleString('zh-CN', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
          <button
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            <span className="hidden sm:inline">刷新</span>
          </button>
        </div>
      </motion.div>

      {/* ─── 统计卡片 ─── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="总游戏数"
          value={stats.total}
          icon={Gamepad2}
          gradient={`linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})`}
          delay={0.05}
          active={filters.tier === 'all'}
          onClick={() => handleFilterChange({ tier: 'all' })}
        />
        <StatCard
          label="基础档 Essential"
          value={stats.essential}
          icon={Gift}
          gradient={PS_PLUS_TIERS[1].gradient}
          delay={0.1}
          active={filters.tier === 1}
          onClick={() => handleFilterChange({ tier: 1 })}
        />
        <StatCard
          label="升级档 Extra"
          value={stats.extra}
          icon={Box}
          gradient={PS_PLUS_TIERS[2].gradient}
          delay={0.15}
          active={filters.tier === 2}
          onClick={() => handleFilterChange({ tier: 2 })}
        />
        <StatCard
          label="高级档 Premium"
          value={stats.premium}
          icon={Crown}
          gradient={PS_PLUS_TIERS[3].gradient}
          delay={0.2}
          active={filters.tier === 3}
          onClick={() => handleFilterChange({ tier: 3 })}
        />
      </div>

      {/* ─── 筛选工具栏 ─── */}
      <FilterBar
        filters={filters}
        onFilterChange={handleFilterChange}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        sortBy={sortBy}
        onSortChange={setSortBy}
        months={months}
        resultCount={filteredGames.length}
      />

      {/* ─── 游戏列表 ─── */}
      <AnimatePresence mode="wait">
        {pagedGames.length === 0 ? (
          /* 空状态 */
          <motion.div
            key="empty"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="flex flex-col items-center justify-center py-20"
          >
            <Gamepad2 className="h-16 w-16 text-white/10" />
            <p className="mt-4 text-lg font-medium text-white">未找到游戏</p>
            <p className="mt-1 text-sm text-gray-400">尝试调整筛选条件或搜索关键词</p>
          </motion.div>
        ) : viewMode === 'grid' ? (
          /* 封面视图 */
          <motion.div
            key="grid-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
          >
            {pagedGames.map((game, index) => (
              <GameGridCard key={game.recordId} game={game} index={index} />
            ))}
          </motion.div>
        ) : (
          /* 列表视图 */
          <motion.div
            key="list-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-0.5 rounded-xl border border-white/[0.06] p-2"
            style={{ backgroundColor: 'rgba(0, 48, 135, 0.06)' }}
          >
            {pagedGames.map((game, index) => (
              <GameListRow key={game.recordId} game={game} index={index} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── 分页 ─── */}
      {totalPages > 1 && (
        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          total={filteredGames.length}
          pageSize={PAGE_SIZE}
          onPageChange={(p) => {
            setPage(p);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {/* ─── PS 按钮装饰 ─── */}
      <div className="fixed bottom-6 right-6 flex items-center gap-2 text-2xl opacity-10">
        {Object.values(PS_BUTTONS).map((btn) => (
          <span key={btn}>{btn}</span>
        ))}
      </div>
    </div>
  );
}
