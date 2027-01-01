/**
 * PlayStation 奖杯中心页面
 * 展示奖杯统计、稀有度分析、白金奖杯追踪
 */

import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { Trophy, Star, Crown, Target, ChevronDown, Search, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { PS_COLORS, TROPHY_TIERS, calculateTrophyLevel, getNextLevelPoints } from './constants';

// ─── 类型定义 ───

interface TrophyItem {
  id: string;
  name: string;
  description: string;
  tier: keyof typeof TROPHY_TIERS;
  rarity: number; // 0-100, 越低越稀有
  gameId: string;
  gameName: string;
  earnedAt?: string;
  iconUrl?: string;
  isHidden: boolean;
}

interface TrophyGame {
  gameId: string;
  gameName: string;
  platform: string;
  totalTrophies: number;
  earnedTrophies: number;
  platinum?: TrophyItem;
  completionRate: number;
}

type FilterTier = 'all' | keyof typeof TROPHY_TIERS;
type FilterRarity = 'all' | 'ultra_rare' | 'very_rare' | 'rare' | 'common';
type SortBy = 'earnedAt' | 'rarity' | 'game' | 'tier';

// ─── 模拟数据 ───

const MOCK_TROPHY_GAMES: TrophyGame[] = [
  {
    gameId: '1',
    gameName: 'God of War Ragnarök',
    platform: 'PS5',
    totalTrophies: 51,
    earnedTrophies: 51,
    completionRate: 100,
    platinum: {
      id: 'p1', name: 'Ragnarök', description: '获得所有奖杯', tier: 'platinum',
      rarity: 4.2, gameId: '1', gameName: 'God of War Ragnarök', earnedAt: '2026-05-15', isHidden: false,
    },
  },
  {
    gameId: '2',
    gameName: 'Horizon Forbidden West',
    platform: 'PS5',
    totalTrophies: 37,
    earnedTrophies: 30,
    completionRate: 81,
  },
  {
    gameId: '3',
    gameName: 'Bloodborne',
    platform: 'PS4',
    totalTrophies: 42,
    earnedTrophies: 42,
    completionRate: 100,
    platinum: {
      id: 'p3', name: 'Bloodborne', description: '获得所有奖杯', tier: 'platinum',
      rarity: 8.5, gameId: '3', gameName: 'Bloodborne', earnedAt: '2026-03-10', isHidden: false,
    },
  },
];

const MOCK_TROPHIES: TrophyItem[] = [
  { id: '1', name: 'Ragnarök', description: '获得所有奖杯', tier: 'platinum', rarity: 4.2, gameId: '1', gameName: 'God of War Ragnarök', earnedAt: '2026-05-15', isHidden: false },
  { id: '2', name: 'The Florist', description: '收集所有花朵', tier: 'gold', rarity: 12.5, gameId: '1', gameName: 'God of War Ragnarök', earnedAt: '2026-05-10', isHidden: false },
  { id: '3', name: 'Arborist', description: '收集所有种子', tier: 'silver', rarity: 25.8, gameId: '1', gameName: 'God of War Ragnarök', earnedAt: '2026-05-08', isHidden: false },
  { id: '4', name: 'Historian', description: '找到所有文物', tier: 'bronze', rarity: 45.2, gameId: '1', gameName: 'God of War Ragnarök', earnedAt: '2026-05-05', isHidden: false },
  { id: '5', name: 'Bloodborne', description: '获得所有奖杯', tier: 'platinum', rarity: 8.5, gameId: '3', gameName: 'Bloodborne', earnedAt: '2026-03-10', isHidden: false },
  { id: '6', name: 'Yharnam Sunrise', description: '通关游戏', tier: 'gold', rarity: 35.2, gameId: '3', gameName: 'Bloodborne', earnedAt: '2026-03-05', isHidden: false },
  { id: '7', name: 'Hunter Essence', description: '获得所有武器', tier: 'silver', rarity: 18.9, gameId: '3', gameName: 'Bloodborne', earnedAt: '2026-03-08', isHidden: true },
  { id: '8', name: 'Chalice Dungeon Hunter', description: '完成所有圣杯地牢', tier: 'gold', rarity: 5.2, gameId: '3', gameName: 'Bloodborne', earnedAt: '2026-03-12', isHidden: false },
];

// ─── 组件 ───

function TrophyIcon({ tier, size = 'md' }: { tier: keyof typeof TROPHY_TIERS; size?: 'sm' | 'md' | 'lg' }) {
  const config = TROPHY_TIERS[tier];
  const sizeClasses = {
    sm: 'h-4 w-4 text-xs',
    md: 'h-6 w-6 text-base',
    lg: 'h-8 w-8 text-xl',
  };

  return (
    <div
      className={cn('flex items-center justify-center', sizeClasses[size])}
      style={{ color: config.color }}
    >
      {config.icon}
    </div>
  );
}

function RarityBadge({ rarity }: { rarity: number }) {
  let label: string;
  let color: string;

  if (rarity < 5) {
    label = '超稀有';
    color = '#FF3D71';
  } else if (rarity < 15) {
    label = '极稀有';
    color = '#FF9800';
  } else if (rarity < 30) {
    label = '稀有';
    color = '#FFC107';
  } else {
    label = '普通';
    color = '#4CAF50';
  }

  return (
    <span
      className="rounded-full px-2 py-0.5 text-[10px] font-medium"
      style={{ backgroundColor: `${color}20`, color }}
    >
      {label} ({rarity.toFixed(1)}%)
    </span>
  );
}

function TrophyLevelCard({ totalPoints }: { totalPoints: number }) {
  const level = calculateTrophyLevel(totalPoints);
  const nextLevel = getNextLevelPoints(totalPoints);
  const progress = nextLevel > 0 ? (totalPoints / nextLevel) * 100 : 100;

  return (
    <motion.div
      whileHover={{ scale: 1.02 }}
      className="relative overflow-hidden rounded-xl border border-border bg-card p-6"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-transparent to-foreground/5" />
      <div className="relative flex items-center gap-6">
        {/* 等级徽章 */}
        <div className="relative">
          <div
            className="flex h-20 w-20 items-center justify-center rounded-2xl"
            style={{
              background: `linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})`,
              boxShadow: `0 8px 32px ${PS_COLORS.primary}40`,
            }}
          >
            <span className="text-3xl font-bold text-white">{level}</span>
          </div>
          <motion.div
            animate={{ rotate: [0, 5, -5, 0] }}
            transition={{ duration: 3, repeat: Infinity }}
            className="absolute -right-1 -top-1"
          >
            <Crown className="h-6 w-6" style={{ color: PS_COLORS.accent }} />
          </motion.div>
        </div>

        {/* 等级信息 */}
        <div className="flex-1">
          <h3 className="text-lg font-bold text-foreground">奖杯等级 {level}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            总积分: <span className="font-semibold" style={{ color: PS_COLORS.secondary }}>{totalPoints}</span>
          </p>

          {/* 进度条 */}
          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>距离下一级</span>
              <span>{totalPoints}/{nextLevel}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-foreground/10">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(progress, 100)}%` }}
                transition={{ duration: 1, ease: 'easeOut' }}
                className="h-full rounded-full"
                style={{ background: `linear-gradient(90deg, ${PS_COLORS.primary}, ${PS_COLORS.accent})` }}
              />
            </div>
          </div>
        </div>

        {/* 奖杯统计 */}
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(TROPHY_TIERS).map(([tier, config]) => (
            <div key={tier} className="flex items-center gap-2">
              <span className="text-lg" style={{ color: config.color }}>{config.icon}</span>
              <div>
                <p className="text-xs text-muted-foreground">{config.label}</p>
                <p className="font-semibold" style={{ color: config.color }}>
                  {MOCK_TROPHIES.filter(t => t.tier === tier).length}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

function GameTrophyCard({ game }: { game: TrophyGame }) {
  const [expanded, setExpanded] = useState(false);
  const gameTrophies = MOCK_TROPHIES.filter(t => t.gameId === game.gameId);

  return (
    <motion.div
      layout
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      {/* 游戏头部 */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-foreground/[0.02]"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br from-foreground/5 to-foreground/10">
          <Trophy className="h-6 w-6" style={{ color: PS_COLORS.secondary }} />
        </div>

        <div className="flex-1">
          <h3 className="font-medium text-foreground">{game.gameName}</h3>
          <p className="text-sm text-muted-foreground">{game.platform}</p>
        </div>

        <div className="flex items-center gap-4">
          {/* 完成率 */}
          <div className="text-right">
            <p className="text-sm font-semibold" style={{ color: game.completionRate === 100 ? PS_COLORS.success : PS_COLORS.secondary }}>
              {game.completionRate}%
            </p>
            <p className="text-xs text-muted-foreground">
              {game.earnedTrophies}/{game.totalTrophies}
            </p>
          </div>

          {/* 白金奖杯 */}
          {game.platinum && (
            <TrophyIcon tier="platinum" size="lg" />
          )}

          <ChevronDown className={cn('h-5 w-5 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
        </div>
      </button>

      {/* 展开的奖杯列表 */}
      {expanded && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="border-t border-border"
        >
          <div className="space-y-1 p-3">
            {gameTrophies.map((trophy) => (
              <motion.div
                key={trophy.id}
                initial={{ x: -20, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-foreground/[0.02]"
              >
                <TrophyIcon tier={trophy.tier} />
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">{trophy.name}</p>
                  <p className="text-xs text-muted-foreground">{trophy.description}</p>
                </div>
                <RarityBadge rarity={trophy.rarity} />
                {trophy.isHidden && (
                  <span className="rounded bg-foreground/10 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    隐藏
                  </span>
                )}
              </motion.div>
            ))}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}

// ─── 主页面 ───

export default function PsTrophiesPage() {
  const { user, ready } = usePlatformContext();
  const [filterTier, setFilterTier] = useState<FilterTier>('all');
  const [filterRarity, setFilterRarity] = useState<FilterRarity>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // 计算总积分
  const totalPoints = useMemo(() => {
    return MOCK_TROPHIES.reduce((sum, trophy) => {
      return sum + TROPHY_TIERS[trophy.tier].points;
    }, 0);
  }, []);

  // 过滤奖杯
  const filteredTrophies = useMemo(() => {
    let trophies = [...MOCK_TROPHIES];

    if (filterTier !== 'all') {
      trophies = trophies.filter(t => t.tier === filterTier);
    }

    if (filterRarity !== 'all') {
      trophies = trophies.filter(t => {
        switch (filterRarity) {
          case 'ultra_rare': return t.rarity < 5;
          case 'very_rare': return t.rarity < 15;
          case 'rare': return t.rarity < 30;
          case 'common': return t.rarity >= 30;
          default: return true;
        }
      });
    }

    if (searchQuery) {
      trophies = trophies.filter(t =>
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.gameName.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    return trophies;
  }, [filterTier, filterRarity, searchQuery]);

  // 统计
  const stats = useMemo(() => {
    const total = MOCK_TROPHIES.length;
    const platinum = MOCK_TROPHIES.filter(t => t.tier === 'platinum').length;
    const ultraRare = MOCK_TROPHIES.filter(t => t.rarity < 5).length;
    const completionRate = MOCK_TROPHY_GAMES.reduce((sum, g) => sum + g.completionRate, 0) / MOCK_TROPHY_GAMES.length;

    return { total, platinum, ultraRare, completionRate };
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
            style={{ background: `linear-gradient(135deg, ${PS_COLORS.accent}, ${PS_COLORS.warning})` }}
          >
            <Trophy className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">奖杯中心</h1>
            <p className="text-sm text-muted-foreground">
              {user?.displayName || 'PlayStation 用户'} · 追踪你的成就
            </p>
          </div>
        </div>
        <button className="flex items-center gap-2 rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground transition-colors hover:bg-foreground/10">
          <RefreshCw className="h-4 w-4" />
          同步奖杯
        </button>
      </div>

      {/* 奖杯等级卡片 */}
      <TrophyLevelCard totalPoints={totalPoints} />

      {/* 统计卡片 */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: '获得奖杯', value: stats.total, icon: Trophy, color: PS_COLORS.secondary },
          { label: '白金奖杯', value: stats.platinum, icon: Crown, color: TROPHY_TIERS.platinum.color },
          { label: '超稀有', value: stats.ultraRare, icon: Star, color: '#FF3D71' },
          { label: '平均完成率', value: `${Math.round(stats.completionRate)}%`, icon: Target, color: PS_COLORS.success },
        ].map((stat) => (
          <motion.div
            key={stat.label}
            whileHover={{ scale: 1.02 }}
            className="rounded-xl border border-border bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1 text-2xl font-bold" style={{ color: stat.color }}>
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
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索奖杯..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-64 rounded-lg border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          <select
            value={filterTier}
            onChange={(e) => setFilterTier(e.target.value as FilterTier)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="all">所有等级</option>
            {Object.entries(TROPHY_TIERS).map(([key, config]) => (
              <option key={key} value={key}>{config.label}</option>
            ))}
          </select>

          <select
            value={filterRarity}
            onChange={(e) => setFilterRarity(e.target.value as FilterRarity)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="all">所有稀有度</option>
            <option value="ultra_rare">超稀有 (&lt;5%)</option>
            <option value="very_rare">极稀有 (&lt;15%)</option>
            <option value="rare">稀有 (&lt;30%)</option>
            <option value="common">普通 (&ge;30%)</option>
          </select>
        </div>
      </div>

      {/* 游戏奖杯列表 */}
      <div className="space-y-3">
        {MOCK_TROPHY_GAMES.map((game) => (
          <GameTrophyCard key={game.gameId} game={game} />
        ))}
      </div>

      {/* 空状态 */}
      {filteredTrophies.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20">
          <Trophy className="h-16 w-16 text-foreground/10" />
          <p className="mt-4 text-lg font-medium text-foreground">未找到奖杯</p>
          <p className="mt-1 text-sm text-muted-foreground">尝试调整筛选条件</p>
        </div>
      )}
    </div>
  );
}
