/**
 * PlayStation 游戏库页面
 * 展示 PSN 游戏库，支持按平台筛选、奖杯进度显示
 */

import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { Gamepad2, Search, Grid3X3, List, Trophy, Star, Clock, Plus, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { PS_COLORS, PS_PLATFORMS, PS_BUTTONS, TROPHY_TIERS } from './constants';

// ─── 类型定义 ───

interface PsGame {
  appId: string;
  name: string;
  platform: keyof typeof PS_PLATFORMS;
  imageUrl?: string;
  trophyProgress: {
    platinum: number;
    gold: number;
    silver: number;
    bronze: number;
    total: number;
    earned: number;
  };
  lastPlayed?: string;
  playtime?: number;
  isInstalled?: boolean;
}

type ViewMode = 'grid' | 'list';
type SortBy = 'name' | 'lastPlayed' | 'trophyProgress' | 'playtime';
type PlatformFilter = 'all' | keyof typeof PS_PLATFORMS;

// ─── 模拟数据 ───

const MOCK_GAMES: PsGame[] = [
  {
    appId: '1',
    name: 'God of War Ragnarök',
    platform: 'ps5',
    trophyProgress: { platinum: 1, gold: 3, silver: 15, bronze: 32, total: 51, earned: 51 },
    lastPlayed: '2026-06-20',
    playtime: 4500,
    isInstalled: true,
  },
  {
    appId: '2',
    name: 'Horizon Forbidden West',
    platform: 'ps5',
    trophyProgress: { platinum: 0, gold: 2, silver: 10, bronze: 25, total: 37, earned: 30 },
    lastPlayed: '2026-06-15',
    playtime: 3200,
    isInstalled: true,
  },
  {
    appId: '3',
    name: 'Spider-Man: Miles Morales',
    platform: 'ps5',
    trophyProgress: { platinum: 1, gold: 2, silver: 8, bronze: 20, total: 31, earned: 31 },
    lastPlayed: '2026-05-10',
    playtime: 1800,
  },
  {
    appId: '4',
    name: 'The Last of Us Part II',
    platform: 'ps4',
    trophyProgress: { platinum: 0, gold: 1, silver: 5, bronze: 15, total: 21, earned: 12 },
    lastPlayed: '2026-04-20',
    playtime: 2400,
  },
  {
    appId: '5',
    name: 'Bloodborne',
    platform: 'ps4',
    trophyProgress: { platinum: 1, gold: 3, silver: 12, bronze: 26, total: 42, earned: 42 },
    lastPlayed: '2026-03-15',
    playtime: 5600,
  },
];

// ─── 组件 ───

function TrophyProgressBar({ progress }: { progress: PsGame['trophyProgress'] }) {
  const percentage = progress.total > 0 ? Math.round((progress.earned / progress.total) * 100) : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">奖杯进度</span>
        <span className="font-medium" style={{ color: PS_COLORS.secondary }}>
          {progress.earned}/{progress.total} ({percentage}%)
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          className="h-full rounded-full"
          style={{ background: `linear-gradient(90deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})` }}
        />
      </div>
      <div className="flex items-center gap-2 text-[10px]">
        {progress.platinum > 0 && (
          <span className="flex items-center gap-0.5">
            <span style={{ color: TROPHY_TIERS.platinum.color }}>{TROPHY_TIERS.platinum.icon}</span>
            {progress.platinum}
          </span>
        )}
        <span className="flex items-center gap-0.5">
          <span style={{ color: TROPHY_TIERS.gold.color }}>{TROPHY_TIERS.gold.icon}</span>
          {progress.gold}
        </span>
        <span className="flex items-center gap-0.5">
          <span style={{ color: TROPHY_TIERS.silver.color }}>{TROPHY_TIERS.silver.icon}</span>
          {progress.silver}
        </span>
        <span className="flex items-center gap-0.5">
          <span style={{ color: TROPHY_TIERS.bronze.color }}>{TROPHY_TIERS.bronze.icon}</span>
          {progress.bronze}
        </span>
      </div>
    </div>
  );
}

function GameCardGrid({ game }: { game: PsGame }) {
  const platformConfig = PS_PLATFORMS[game.platform];

  return (
    <motion.div
      whileHover={{ scale: 1.02, y: -4 }}
      className="group relative overflow-hidden rounded-xl border border-border bg-card transition-all hover:shadow-lg"
    >
      {/* 游戏封面 */}
      <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-foreground/5 to-foreground/10">
        {game.imageUrl ? (
          <img src={game.imageUrl} alt={game.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gamepad2 className="h-12 w-12 text-foreground/20" />
          </div>
        )}

        {/* 平台标签 */}
        <div
          className="absolute left-2 top-2 rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
          style={{ backgroundColor: platformConfig.color }}
        >
          {platformConfig.label}
        </div>

        {/* 已安装标识 */}
        {game.isInstalled && (
          <div className="absolute right-2 top-2 rounded-md bg-green-500/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
            已安装
          </div>
        )}

        {/* 白金奖杯特效 */}
        {game.trophyProgress.platinum > 0 && (
          <div className="absolute right-2 bottom-2">
            <motion.div
              animate={{ rotate: [0, 5, -5, 0] }}
              transition={{ duration: 2, repeat: Infinity }}
              className="text-lg"
            >
              <Trophy size={16} className="text-yellow-400" />
            </motion.div>
          </div>
        )}
      </div>

      {/* 游戏信息 */}
      <div className="p-3">
        <h3 className="mb-2 line-clamp-1 text-sm font-semibold text-foreground">{game.name}</h3>
        <TrophyProgressBar progress={game.trophyProgress} />
      </div>
    </motion.div>
  );
}

function GameCardList({ game }: { game: PsGame }) {
  const platformConfig = PS_PLATFORMS[game.platform];
  const percentage = game.trophyProgress.total > 0
    ? Math.round((game.trophyProgress.earned / game.trophyProgress.total) * 100)
    : 0;

  return (
    <motion.div
      whileHover={{ x: 4 }}
      className="group flex items-center gap-4 rounded-lg border border-transparent p-3 transition-all hover:border-border hover:bg-foreground/[0.02]"
    >
      {/* 游戏图标 */}
      <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-foreground/5 to-foreground/10">
        {game.imageUrl ? (
          <img src={game.imageUrl} alt={game.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gamepad2 className="h-6 w-6 text-foreground/20" />
          </div>
        )}
        <div
          className="absolute bottom-0 left-0 right-0 py-0.5 text-center text-[8px] font-bold text-white"
          style={{ backgroundColor: platformConfig.color }}
        >
          {platformConfig.label}
        </div>
      </div>

      {/* 游戏信息 */}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-medium text-foreground">{game.name}</h3>
        <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
          {game.lastPlayed && (
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {new Date(game.lastPlayed).toLocaleDateString('zh-CN')}
            </span>
          )}
          {game.playtime && (
            <span>{Math.round(game.playtime / 60)}h</span>
          )}
        </div>
      </div>

      {/* 奖杯进度 */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 text-xs">
          {game.trophyProgress.platinum > 0 && (
            <Trophy size={12} style={{ color: TROPHY_TIERS.platinum.color }} />
          )}
          <span className="font-medium" style={{ color: PS_COLORS.secondary }}>
            {percentage}%
          </span>
        </div>
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-foreground/10">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${percentage}%`,
              background: `linear-gradient(90deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})`,
            }}
          />
        </div>
      </div>
    </motion.div>
  );
}

// ─── 主页面 ───

export default function PsLibraryPage() {
  const { platform, user, ready } = usePlatformContext();
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name');

  // 过滤和排序游戏
  const filteredGames = useMemo(() => {
    let games = [...MOCK_GAMES];

    // 搜索过滤
    if (searchQuery) {
      games = games.filter(g =>
        g.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    // 平台过滤
    if (platformFilter !== 'all') {
      games = games.filter(g => g.platform === platformFilter);
    }

    // 排序
    games.sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name);
        case 'lastPlayed':
          return (b.lastPlayed || '').localeCompare(a.lastPlayed || '');
        case 'trophyProgress':
          const aProgress = a.trophyProgress.total > 0 ? a.trophyProgress.earned / a.trophyProgress.total : 0;
          const bProgress = b.trophyProgress.total > 0 ? b.trophyProgress.earned / b.trophyProgress.total : 0;
          return bProgress - aProgress;
        case 'playtime':
          return (b.playtime || 0) - (a.playtime || 0);
        default:
          return 0;
      }
    });

    return games;
  }, [searchQuery, platformFilter, sortBy]);

  // 统计数据
  const stats = useMemo(() => {
    const totalGames = MOCK_GAMES.length;
    const totalPlatinum = MOCK_GAMES.reduce((sum, g) => sum + g.trophyProgress.platinum, 0);
    const totalTrophies = MOCK_GAMES.reduce((sum, g) => sum + g.trophyProgress.earned, 0);
    const totalPlaytime = MOCK_GAMES.reduce((sum, g) => sum + (g.playtime || 0), 0);

    return { totalGames, totalPlatinum, totalTrophies, totalPlaytime };
  }, []);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      {/* 页面标题 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ background: `linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})` }}
          >
            <Gamepad2 className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">PS 游戏库</h1>
            <p className="text-sm text-muted-foreground">
              {user?.displayName || 'PlayStation 用户'} · {stats.totalGames} 款游戏
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="flex items-center gap-2 rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground transition-colors hover:bg-foreground/10">
            <RefreshCw className="h-4 w-4" />
            同步
          </button>
          <button
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors"
            style={{ backgroundColor: PS_COLORS.primary }}
          >
            <Plus className="h-4 w-4" />
            添加游戏
          </button>
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: '游戏总数', value: stats.totalGames, icon: Gamepad2 },
          { label: '白金奖杯', value: stats.totalPlatinum, icon: Trophy, color: TROPHY_TIERS.platinum.color },
          { label: '获得奖杯', value: stats.totalTrophies, icon: Star, color: PS_COLORS.accent },
          { label: '游戏时长', value: `${Math.round(stats.totalPlaytime / 60)}h`, icon: Clock, color: PS_COLORS.secondary },
        ].map((stat) => (
          <motion.div
            key={stat.label}
            whileHover={{ scale: 1.02 }}
            className="rounded-xl border border-border bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1 text-2xl font-bold" style={{ color: stat.color || PS_COLORS.primary }}>
                  {stat.value}
                </p>
              </div>
              <stat.icon className="h-8 w-8 text-foreground/10" />
            </div>
          </motion.div>
        ))}
      </div>

      {/* 筛选工具栏 */}
      <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          {/* 搜索 */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索游戏..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-64 rounded-lg border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          {/* 平台筛选 */}
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as PlatformFilter)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="all">所有平台</option>
            {Object.entries(PS_PLATFORMS).map(([key, config]) => (
              <option key={key} value={key}>{config.label}</option>
            ))}
          </select>

          {/* 排序 */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="name">按名称</option>
            <option value="lastPlayed">最近游玩</option>
            <option value="trophyProgress">奖杯进度</option>
            <option value="playtime">游戏时长</option>
          </select>
        </div>

        {/* 视图切换 */}
        <div className="flex items-center gap-1 rounded-lg bg-foreground/5 p-1">
          <button
            onClick={() => setViewMode('grid')}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              viewMode === 'grid' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
            )}
          >
            <Grid3X3 className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              viewMode === 'list' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
            )}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 游戏列表 */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredGames.map((game) => (
            <GameCardGrid key={game.appId} game={game} />
          ))}
        </div>
      ) : (
        <div className="space-y-1 rounded-xl border border-border bg-card p-2">
          {filteredGames.map((game) => (
            <GameCardList key={game.appId} game={game} />
          ))}
        </div>
      )}

      {/* 空状态 */}
      {filteredGames.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20">
          <Gamepad2 className="h-16 w-16 text-foreground/10" />
          <p className="mt-4 text-lg font-medium text-foreground">未找到游戏</p>
          <p className="mt-1 text-sm text-muted-foreground">尝试调整筛选条件或搜索关键词</p>
        </div>
      )}

      {/* PS 按钮装饰 */}
      <div className="fixed bottom-6 right-6 flex items-center gap-2 text-2xl opacity-10">
        {Object.values(PS_BUTTONS).map((btn) => (
          <span key={btn}>{btn}</span>
        ))}
      </div>
    </div>
  );
}
