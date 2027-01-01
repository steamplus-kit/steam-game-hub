import { useGameStore } from '../../store/gameStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useFamilyStore } from '../../store/familyStore';
import { GameList } from './GameList';
import { GameFilters } from './GameFilters';
import { GameDetailPopover } from './GameDetailPopover';
import { GroupView } from './GroupView';
import { CollectionImportModal } from './CollectionImportModal';
import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import type { GameRecord } from '../../db/types';
import { Gamepad2, Loader2, Users } from 'lucide-react';
import { getPinyinInitials, matchChineseSearch } from '../../lib/pinyin';
import { AnimatedGameCard, ScrollReveal } from '../../components/animations';
import { motion, AnimatePresence } from 'motion/react';

const PAGE_SIZE = 50;
const LOAD_AHEAD_PX = 200;

export default function LibraryPage() {
  const { games, filters, viewMode, toggleFavorite, collectionGroups, syncLocalCollections, writeBackCollections, compareWithBackup, compareBackups, applyDiffToCollection, removeGameFromCollection, deleteCollection } = useGameStore();
  const { settings } = useSettingsStore();
  const { familyInfo, gameList: familyGameList } = useFamilyStore();
  const mergeFamilyGames = settings.library?.mergeFamilyGames !== false;

  const [selectedGame, setSelectedGame] = useState<GameRecord | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);

  const handleGameClick = useCallback((game: GameRecord) => {
    setSelectedGame(game);
  }, []);

  const handleClosePopover = useCallback(() => {
    setSelectedGame(null);
  }, []);

  /* ── 筛选与排序（增强版） ── */
  const filteredGames = useMemo(() => {
    let result = [...games];

    // 合并家庭组共享游戏
    if (mergeFamilyGames && familyGameList && familyGameList.games.length > 0) {
      const existingAppIds = new Set(result.map((g) => g.appId));
      for (const fg of familyGameList.games) {
        if (!existingAppIds.has(fg.appid)) {
          const familyRecord: GameRecord = {
            appId: fg.appid,
            name: { cn: fg.name, en: fg.name },
            pricing: { cnPrice: null, lowestPrice: null, lowestRegion: '', priceDiff: 0, discount: '', regionPrices: {} },
            metadata: {
              rating: 0,
              reviewCount: 0,
              coverUrl: `https://shared.akamai.steamstatic.com/steam/apps/${fg.appid}/header.jpg`,
              storeUrl: `https://store.steampowered.com/app/${fg.appid}/`,
            },
            updatedAt: Date.now(),
            source: 'steam-api' as const,
            isFamilyShared: true,
          };
          result.push(familyRecord);
        }
      }
    }

    // 分组筛选
    if (filters.selectedGroupId) {
      const group = collectionGroups.find((g) => g.id === filters.selectedGroupId);
      if (group) {
        const groupAppIds = new Set(group.appIds);
        result = result.filter((g) => groupAppIds.has(g.appId));
      }
    }

    // 搜索筛选（增强：支持拼音首字母匹配）
    if (filters.search) {
      const s = filters.search.toLowerCase().trim();
      result = result.filter((g) => {
        const nameText = (g.name.cn || g.name.en || '').toLowerCase();
        const initials = getPinyinInitials(g.name.cn || g.name.en || '');
        return matchChineseSearch(s, nameText, initials);
      });
    }

    // 类型筛选
    if (filters.type) {
      result = result.filter((g) => g.type === filters.type);
    }

    // 游玩时长筛选
    if (filters.minPlaytime !== null) {
      result = result.filter((g) => (g.playtime || 0) >= filters.minPlaytime!);
    }
    if (filters.maxPlaytime !== null) {
      result = result.filter((g) => (g.playtime || 0) <= filters.maxPlaytime!);
    }

    // 收藏筛选
    if (filters.isFavorite !== null) {
      result = result.filter((g) => g.isFavorite === filters.isFavorite);
    }

    // 价格筛选
    if (filters.priceFilter !== 'all') {
      result = result.filter((g) => {
        const price = g.pricing?.cnPrice;
        switch (filters.priceFilter) {
          case 'free':
            return price === 0 || price === null;
          case 'discounted':
            return !!g.pricing?.discount && g.pricing.discount !== '' && g.pricing.discount !== '0%';
          case 'under50':
            return price != null && price < 50;
          case 'under100':
            return price != null && price < 100;
          default:
            return true;
        }
      });
    }

    // 评分筛选
    if (filters.minRating !== null) {
      result = result.filter((g) => (g.rating || 0) >= filters.minRating!);
    }

    // 排序
    result.sort((a, b) => {
      let cmp: number;
      switch (filters.sortBy) {
        case 'name':
          cmp = (a.name.cn || a.name.en || '').localeCompare(b.name.cn || b.name.en || '');
          break;
        case 'playtime':
          cmp = (a.playtime || 0) - (b.playtime || 0);
          break;
        case 'rating':
          cmp = (a.rating || 0) - (b.rating || 0);
          break;
        case 'price':
          cmp = (a.pricing?.cnPrice ?? Infinity) - (b.pricing?.cnPrice ?? Infinity);
          break;
        case 'reviews':
          cmp = (a.metadata?.reviewCount ?? 0) - (b.metadata?.reviewCount ?? 0);
          break;
        case 'lastPlayed':
          cmp =
            new Date(a.lastPlayed || 0).getTime() - new Date(b.lastPlayed || 0).getTime();
          break;
        default:
          cmp = a.appId - b.appId;
      }
      return filters.sortDir === 'asc' ? cmp : -cmp;
    });

    return result;
  }, [games, filters, mergeFamilyGames, familyGameList, collectionGroups]);

  // 筛选条件变化时重置可见数量
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    loadingMoreRef.current = false;
    setIsLoadingMore(false);
  }, [filters]);

  const visibleGames = useMemo(
    () => filteredGames.slice(0, visibleCount),
    [filteredGames, visibleCount],
  );

  // 滚动自动加载更多（IntersectionObserver）
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || filteredGames.length <= PAGE_SIZE || viewMode === 'group') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          visibleCount < filteredGames.length &&
          !loadingMoreRef.current
        ) {
          loadingMoreRef.current = true;
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredGames.length));
            loadingMoreRef.current = false;
            setIsLoadingMore(false);
          }, 16);
        }
      },
      { rootMargin: `0px 0px ${LOAD_AHEAD_PX}px 0px`, threshold: 0.1 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredGames.length, visibleCount, viewMode]);

  const hasMore = visibleCount < filteredGames.length;

  return (
    <div className="space-y-6">
      {/* ── 标题区 ── */}
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div>
            <motion.h1
              className="text-3xl font-bold tracking-tight"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5 }}
            >
              游戏库
            </motion.h1>
            <motion.p
              className="mt-1 text-sm text-muted-foreground"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.2 }}
            >
              共 {filteredGames.length} 款游戏
              {mergeFamilyGames && familyGameList && familyGameList.games.length > 0 && (
                <span className="ml-2 text-xs text-blue-400">
                  (含 {familyGameList.games.length} 款家庭组共享)
                </span>
              )}
              {collectionGroups.length > 0 && (
                <span className="ml-2 text-xs text-purple-400">
                  · {collectionGroups.length} 个分组
                </span>
              )}
              {hasMore && viewMode !== 'group' && `，已显示 ${visibleGames.length} 款`}
            </motion.p>
          </div>
        </div>
      </ScrollReveal>

      {/* ── 筛选栏 ── */}
      <ScrollReveal delay={0.1}>
        <GameFilters onImportClick={() => setShowImportModal(true)} />
      </ScrollReveal>

      {/* ── 家庭组合并提示 ── */}
      {mergeFamilyGames && familyInfo && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 rounded-lg bg-blue-500/10 px-4 py-2 text-xs text-blue-400"
        >
          <Users size={14} />
          <span>
            已合并家庭组「{familyInfo.familyName}」的 {familyGameList?.totalGames || 0} 款共享游戏
          </span>
          <span className="ml-auto text-muted-foreground">在设置中可关闭</span>
        </motion.div>
      )}

      {/* ── 内容区 ── */}
      <AnimatePresence mode="wait">
        {filteredGames.length === 0 && viewMode !== 'group' ? (
          /* 空状态 */
          <motion.div
            key="empty"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border"
          >
            <Gamepad2 size={40} className="text-muted-foreground/40" />
            <p className="mt-3 text-sm text-muted-foreground">暂无游戏数据</p>
            <p className="mt-1 text-xs text-muted-foreground/60">请先导入游戏库数据</p>
          </motion.div>
        ) : viewMode === 'group' ? (
          /* 分组视图 */
          <motion.div
            key="group-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <GroupView
              groups={collectionGroups}
              selectedGroupId={filters.selectedGroupId}
              onToggleFavorite={toggleFavorite}
              onGameClick={handleGameClick}
              onImportClick={() => setShowImportModal(true)}
              onSyncLocal={syncLocalCollections}
              onWriteBack={writeBackCollections}
              onCompareWithBackup={compareWithBackup}
              onCompareBackups={compareBackups}
              onApplyDiff={applyDiffToCollection}
              onRemoveGameFromCollection={removeGameFromCollection}
              onDeleteCollection={deleteCollection}
            />
          </motion.div>
        ) : viewMode === 'card' ? (
          /* 卡片视图 */
          <motion.div
            key="card-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          >
            {visibleGames.map((game, index) => (
              <AnimatedGameCard
                key={game.appId}
                game={game}
                index={index}
                onToggleFavorite={toggleFavorite}
                onGameClick={handleGameClick}
              />
            ))}
            {hasMore && (
              <div
                ref={loadMoreRef}
                className="col-span-full flex items-center justify-center py-4 text-sm text-muted-foreground"
              >
                {isLoadingMore ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" /> 加载更多…
                  </span>
                ) : (
                  <span>滚动加载更多</span>
                )}
              </div>
            )}
          </motion.div>
        ) : (
          /* 列表视图 */
          <motion.div
            key="list-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <GameList
              games={visibleGames}
              onToggleFavorite={toggleFavorite}
              onGameClick={handleGameClick}
            />
            {hasMore && (
              <div
                ref={loadMoreRef}
                className="flex items-center justify-center py-4 text-sm text-muted-foreground"
              >
                {isLoadingMore ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" /> 加载更多…
                  </span>
                ) : (
                  <span>滚动加载更多</span>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── 游戏详情弹窗 ── */}
      {selectedGame && (
        <GameDetailPopover
          game={selectedGame}
          open={!!selectedGame}
          onClose={handleClosePopover}
        />
      )}

      {/* ── 分组导入弹窗 ── */}
      <CollectionImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
      />
    </div>
  );
}
