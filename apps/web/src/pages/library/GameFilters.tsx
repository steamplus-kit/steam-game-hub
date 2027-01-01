import { useState, useCallback, useRef, useEffect } from 'react';
import { useGameStore, type SortField, type PriceFilter } from '../../store/gameStore';
import { cn } from '../../lib/utils';
import {
  LayoutGrid, List, Search, Heart, Star, DollarSign,
  FolderOpen, Upload, X, SlidersHorizontal, ArrowUpDown, Info,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

/* ──────────────────────────── props ──────────────────────────── */

interface GameFiltersProps {
  onImportClick?: () => void;
}

/* ──────────────────────────── 组件 ──────────────────────────── */

export function GameFilters({ onImportClick }: GameFiltersProps) {
  const {
    filters, setFilters, viewMode, setViewMode,
    collectionGroups, setSelectedGroup,
  } = useGameStore();

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [localSearch, setLocalSearch] = useState(filters.search);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  /* ── debounce 搜索 ── */
  const handleSearchChange = useCallback(
    (value: string) => {
      setLocalSearch(value);
      clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => setFilters({ search: value }), 300);
    },
    [setFilters],
  );

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  /* ── 计算激活筛选数 ── */
  const hasActiveFilters =
    filters.priceFilter !== 'all' ||
    filters.minRating !== null ||
    filters.isFavorite !== null ||
    filters.selectedGroupId !== null;

  const activeFilterCount = [
    filters.priceFilter !== 'all',
    filters.minRating !== null,
    filters.isFavorite !== null,
    filters.selectedGroupId !== null,
  ].filter(Boolean).length;

  /* ── 视图模式配置 ── */
  const viewModes: Array<{ key: 'card' | 'group' | 'list'; Icon: typeof LayoutGrid; label: string }> = [
    { key: 'card',  Icon: LayoutGrid, label: '卡片' },
    { key: 'group', Icon: FolderOpen, label: '分组' },
    { key: 'list',  Icon: List,       label: '列表' },
  ];

  return (
    <div className="space-y-3">
      {/* ════════════════ 主筛选栏 ════════════════ */}
      <div className="flex flex-wrap items-center gap-3">

        {/* 搜索框 */}
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="搜索游戏名、拼音或首字母..."
            className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-14 text-sm transition-colors focus:border-primary focus:outline-none"
          />
          {localSearch && (
            <button
              onClick={() => { setLocalSearch(''); setFilters({ search: '' }); }}
              className="absolute right-8 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X size={14} />
            </button>
          )}
          <div className="group absolute right-2 top-1/2 -translate-y-1/2">
            <Info size={14} className="cursor-help text-muted-foreground/60" />
            <div className="pointer-events-none absolute right-0 top-full z-50 mt-2 w-48 rounded-lg border border-border bg-popover p-2 text-xs text-popover-foreground opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
              支持中文名、拼音首字母搜索
            </div>
          </div>
        </div>

        {/* 排序字段 */}
        <select
          value={filters.sortBy}
          onChange={(e) => setFilters({ sortBy: e.target.value as SortField })}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none"
        >
          <option value="appId">按 AppID</option>
          <option value="name">按名称</option>
          <option value="playtime">按时长</option>
          <option value="rating">按评分</option>
          <option value="price">按价格</option>
          <option value="reviews">按评测数</option>
          <option value="lastPlayed">按最后游玩</option>
        </select>

        {/* 排序方向 */}
        <button
          onClick={() => setFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background transition-colors hover:bg-accent"
          title={filters.sortDir === 'asc' ? '升序' : '降序'}
        >
          <ArrowUpDown
            size={16}
            className={cn('transition-transform', filters.sortDir === 'desc' && 'rotate-180')}
          />
        </button>

        {/* 高级筛选按钮 */}
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className={cn(
            'flex h-10 items-center gap-2 rounded-lg border px-3 text-sm transition-colors',
            hasActiveFilters
              ? 'border-primary/50 bg-primary/10 text-primary'
              : 'border-border bg-background hover:bg-accent',
          )}
        >
          <SlidersHorizontal size={16} />
          <span className="hidden sm:inline">筛选</span>
          {activeFilterCount > 0 && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
              {activeFilterCount}
            </span>
          )}
        </button>

        {/* 导入分组按钮 */}
        {onImportClick && (
          <button
            onClick={onImportClick}
            className="flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:bg-accent"
            title="导入 Steam 云分组"
          >
            <Upload size={16} />
            <span className="hidden sm:inline">导入分组</span>
          </button>
        )}

        {/* 视图切换 */}
        <div className="flex overflow-hidden rounded-lg border border-border">
          {viewModes.map(({ key, Icon, label }, i) => (
            <button
              key={key}
              onClick={() => setViewMode(key)}
              className={cn(
                'p-2.5 transition-colors',
                i > 0 && 'border-l border-border',
                viewMode === key ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
              )}
              title={`${label}视图`}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      </div>

      {/* ════════════════ 高级筛选面板 ════════════════ */}
      <AnimatePresence>
        {showAdvanced && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card/50 p-3">

              {/* 价格筛选 */}
              <div className="flex items-center gap-1.5">
                <DollarSign size={14} className="text-muted-foreground" />
                <select
                  value={filters.priceFilter}
                  onChange={(e) => setFilters({ priceFilter: e.target.value as PriceFilter })}
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none"
                >
                  <option value="all">全部价格</option>
                  <option value="free">免费游戏</option>
                  <option value="discounted">折扣中</option>
                  <option value="under50">￥50 以下</option>
                  <option value="under100">￥100 以下</option>
                </select>
              </div>

              {/* 评分筛选 */}
              <div className="flex items-center gap-1.5">
                <Star size={14} className="text-muted-foreground" />
                <select
                  value={filters.minRating ?? ''}
                  onChange={(e) =>
                    setFilters({ minRating: e.target.value ? Number(e.target.value) : null })
                  }
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none"
                >
                  <option value="">全部评分</option>
                  <option value="95">好评如潮 ≥95%</option>
                  <option value="80">特别好评 ≥80%</option>
                  <option value="70">多半好评 ≥70%</option>
                  <option value="40">褒贬不一 ≥40%</option>
                </select>
              </div>

              {/* 收藏筛选 */}
              <button
                onClick={() =>
                  setFilters({ isFavorite: filters.isFavorite === true ? null : true })
                }
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors',
                  filters.isFavorite === true
                    ? 'border-red-400/50 bg-red-500/10 text-red-400'
                    : 'border-border bg-background hover:bg-accent',
                )}
              >
                <Heart
                  size={12}
                  fill={filters.isFavorite === true ? 'currentColor' : 'none'}
                />
                仅收藏
              </button>

              {/* 分组选择 */}
              {collectionGroups.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <FolderOpen size={14} className="text-muted-foreground" />
                  <select
                    value={filters.selectedGroupId ?? ''}
                    onChange={(e) => setSelectedGroup(e.target.value || null)}
                    className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none"
                  >
                    <option value="">全部分组</option>
                    {collectionGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.count})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 清除筛选 */}
              {hasActiveFilters && (
                <button
                  onClick={() =>
                    setFilters({
                      priceFilter: 'all',
                      minRating: null,
                      isFavorite: null,
                      selectedGroupId: null,
                    })
                  }
                  className="flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X size={12} />
                  清除筛选
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
