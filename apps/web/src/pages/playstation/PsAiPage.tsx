/**
 * PlayStation AI 游戏分析页面
 * AI 驱动的游戏风格分析、奖杯预测、智能推荐
 */

import { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import { Brain, Sparkles, Gamepad2, Trophy, Clock, Target, Zap, Star, Heart, Plus, ChevronRight, BarChart3, Activity, Flame, Timer, Crown, Swords } from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { PS_COLORS } from './constants';

// ─── 类型定义 ───

interface PlayStyleData {
  action: number;
  adventure: number;
  rpg: number;
  racing: number;
  shooter: number;
  strategy: number;
}

interface InsightCard {
  id: string;
  title: string;
  subtitle: string;
  icon: typeof Brain;
  gradient: [string, string];
  stats: { label: string; value: string }[];
}

interface TrophyPrediction {
  gameId: string;
  gameName: string;
  totalTrophies: number;
  earnedTrophies: number;
  completionRate: number;
  estimatedHours: number;
  difficulty: 'easy' | 'medium' | 'hard' | 'extreme';
  closestTrophy: string;
  trophyRarity: number;
}

interface GameRecommendation {
  gameId: string;
  gameName: string;
  matchScore: number;
  reason: string;
  genres: string[];
  price: string;
  originalPrice?: string;
  platform: string;
  rating: number;
}

interface HourlyActivity {
  hour: number;
  minutes: number;
}

interface DayActivity {
  day: string;
  dayShort: string;
  minutes: number;
  sessions: number;
}

// ─── 模拟数据 ───

const MOCK_PLAY_STYLE: PlayStyleData = {
  action: 85,
  adventure: 72,
  rpg: 90,
  racing: 35,
  shooter: 60,
  strategy: 55,
};

const MOCK_INSIGHTS: InsightCard[] = [
  {
    id: 'playstyle',
    title: '游戏风格分析',
    subtitle: '基于近 6 个月游玩数据',
    icon: Swords,
    gradient: [PS_COLORS.primary, PS_COLORS.secondary],
    stats: [
      { label: '主导类型', value: 'RPG + 动作' },
      { label: '游戏模式', value: '单人为主' },
      { label: '难度偏好', value: '困难' },
      { label: '完成倾向', value: '高 (78%)' },
    ],
  },
  {
    id: 'trophy',
    title: '奖杯预测',
    subtitle: 'AI 预测你的下一个白金',
    icon: Trophy,
    gradient: ['#FFD700', '#FFA500'],
    stats: [
      { label: '预测白金', value: 'Horizon FW' },
      { label: '预计时间', value: '约 12 小时' },
      { label: '白金概率', value: '87%' },
      { label: '难度评估', value: '中等' },
    ],
  },
  {
    id: 'recommend',
    title: '游戏推荐',
    subtitle: '个性化 AI 推荐',
    icon: Sparkles,
    gradient: ['#7C3AED', '#A855F7'],
    stats: [
      { label: '最高匹配', value: 'Elden Ring' },
      { label: '匹配度', value: '96%' },
      { label: '推荐数量', value: '3 款' },
      { label: '新类型', value: '策略 RPG' },
    ],
  },
];

const MOCK_TROPHY_PREDICTIONS: TrophyPrediction[] = [
  {
    gameId: '2',
    gameName: 'Horizon Forbidden West',
    totalTrophies: 37,
    earnedTrophies: 30,
    completionRate: 81,
    estimatedHours: 12,
    difficulty: 'medium',
    closestTrophy: '所有机器猎人挑战金牌',
    trophyRarity: 15.2,
  },
  {
    gameId: '4',
    gameName: 'The Last of Us Part II',
    totalTrophies: 21,
    earnedTrophies: 12,
    completionRate: 57,
    estimatedHours: 25,
    difficulty: 'hard',
    closestTrophy: '收集所有日记',
    trophyRarity: 8.3,
  },
  {
    gameId: '6',
    gameName: 'Final Fantasy XVI',
    totalTrophies: 50,
    earnedTrophies: 42,
    completionRate: 84,
    estimatedHours: 8,
    difficulty: 'easy',
    closestTrophy: '完成所有悬赏任务',
    trophyRarity: 22.1,
  },
  {
    gameId: '7',
    gameName: 'Demon\'s Souls',
    totalTrophies: 37,
    earnedTrophies: 28,
    completionRate: 76,
    estimatedHours: 18,
    difficulty: 'extreme',
    closestTrophy: '纯白世界倾向全区域',
    trophyRarity: 3.8,
  },
];

const MOCK_RECOMMENDATIONS: GameRecommendation[] = [
  {
    gameId: 'r1',
    gameName: 'Elden Ring: Shadow of the Erdtree',
    matchScore: 96,
    reason: '基于你对 Bloodborne 和 God of War 的高完成度，这款 DLC 完美契合你的动作 RPG 偏好',
    genres: ['动作', 'RPG', '开放世界'],
    price: '¥298',
    platform: 'PS5',
    rating: 4.9,
  },
  {
    gameId: 'r2',
    gameName: 'Black Myth: Wukong',
    matchScore: 92,
    reason: '你的战斗风格偏好高难度动作游戏，这款以中国神话为背景的动作 RPG 将带来全新体验',
    genres: ['动作', 'RPG', '冒险'],
    price: '¥268',
    platform: 'PS5',
    rating: 4.8,
  },
  {
    gameId: 'r3',
    gameName: 'Stellar Blade',
    matchScore: 88,
    reason: '结合了你喜爱的快节奏战斗和探索元素，画面表现力极强',
    genres: ['动作', '冒险', '科幻'],
    price: '¥498',
    originalPrice: '¥568',
    platform: 'PS5',
    rating: 4.6,
  },
  {
    gameId: 'r4',
    gameName: 'Metaphor: ReFantazio',
    matchScore: 85,
    reason: '来自 Persona 系列创作者，融合你偏好的 RPG 深度和策略战斗',
    genres: ['RPG', '策略', '奇幻'],
    price: '¥479',
    platform: 'PS5',
    rating: 4.7,
  },
  {
    gameId: 'r5',
    gameName: 'Rise of the Ronin',
    matchScore: 81,
    reason: '开放世界武士动作游戏，符合你对历史题材和高自由度的喜好',
    genres: ['动作', 'RPG', '历史'],
    price: '¥498',
    originalPrice: '¥568',
    platform: 'PS5',
    rating: 4.3,
  },
];

const MOCK_HOURLY_ACTIVITY: HourlyActivity[] = [
  { hour: 0, minutes: 5 }, { hour: 1, minutes: 3 },
  { hour: 2, minutes: 0 }, { hour: 3, minutes: 0 },
  { hour: 4, minutes: 0 }, { hour: 5, minutes: 0 },
  { hour: 6, minutes: 2 }, { hour: 7, minutes: 5 },
  { hour: 8, minutes: 8 }, { hour: 9, minutes: 12 },
  { hour: 10, minutes: 15 }, { hour: 11, minutes: 20 },
  { hour: 12, minutes: 10 }, { hour: 13, minutes: 8 },
  { hour: 14, minutes: 12 }, { hour: 15, minutes: 18 },
  { hour: 16, minutes: 25 }, { hour: 17, minutes: 30 },
  { hour: 18, minutes: 45 }, { hour: 19, minutes: 65 },
  { hour: 20, minutes: 80 }, { hour: 21, minutes: 95 },
  { hour: 22, minutes: 70 }, { hour: 23, minutes: 30 },
];

const MOCK_DAY_ACTIVITY: DayActivity[] = [
  { day: '周一', dayShort: '一', minutes: 45, sessions: 1 },
  { day: '周二', dayShort: '二', minutes: 38, sessions: 1 },
  { day: '周三', dayShort: '三', minutes: 42, sessions: 1 },
  { day: '周四', dayShort: '四', minutes: 35, sessions: 1 },
  { day: '周五', dayShort: '五', minutes: 65, sessions: 2 },
  { day: '周六', dayShort: '六', minutes: 180, sessions: 3 },
  { day: '周日', dayShort: '日', minutes: 155, sessions: 3 },
];

const GAMING_STATS = {
  avgSessionMinutes: 68,
  longestSessionMinutes: 245,
  currentStreak: 14,
  longestStreak: 32,
  totalDaysPlayed: 156,
  totalHours: 487,
};

// ─── 子组件 ───

/** 加载骨架屏 */
function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn('animate-pulse rounded-xl border border-border bg-card p-6', className)}>
      <div className="h-4 w-1/3 rounded bg-foreground/10" />
      <div className="mt-4 h-3 w-2/3 rounded bg-foreground/10" />
      <div className="mt-6 space-y-3">
        <div className="h-3 w-full rounded bg-foreground/10" />
        <div className="h-3 w-4/5 rounded bg-foreground/10" />
      </div>
    </div>
  );
}

/** AI 分析加载动画 */
function AiAnalyzingOverlay() {
  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: 0.5, delay: 1.5 }}
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-background/80 backdrop-blur-sm"
    >
      <div className="flex flex-col items-center gap-3">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
        >
          <Brain className="h-8 w-8" style={{ color: PS_COLORS.secondary }} />
        </motion.div>
        <motion.p
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="text-sm text-muted-foreground"
        >
          AI 分析中...
        </motion.p>
      </div>
    </motion.div>
  );
}

/** 页面标题 */
function PageHeader() {
  return (
    <motion.div
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5 }}
      className="flex items-center gap-4"
    >
      <div className="relative">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{
            background: 'linear-gradient(135deg, #7C3AED, #A855F7)',
            boxShadow: '0 8px 32px rgba(124,58,237,0.3)',
          }}
        >
          <Brain className="h-6 w-6 text-white" />
        </div>
        <motion.div
          animate={{ scale: [1, 1.2, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="absolute -right-1 -top-1"
        >
          <Sparkles className="h-4 w-4" style={{ color: PS_COLORS.accent }} />
        </motion.div>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-foreground">AI 游戏分析</h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="flex items-center gap-1.5 text-sm text-muted-foreground"
        >
          <motion.span
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 2, repeat: Infinity }}
          >
            <Sparkles className="inline h-3 w-3" style={{ color: PS_COLORS.accent }} />
          </motion.span>
          智能分析你的游戏数据，发现隐藏模式
        </motion.p>
      </div>
    </motion.div>
  );
}

/** 洞察概览卡片 */
function InsightCardComponent({ card, index }: { card: InsightCard; index: number }) {
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, delay: index * 0.15 }}
      whileHover={{ y: -4 }}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      className="relative overflow-hidden rounded-xl border border-border bg-card"
    >
      {/* 顶部渐变条 */}
      <div
        className="h-1 w-full"
        style={{ background: `linear-gradient(90deg, ${card.gradient[0]}, ${card.gradient[1]})` }}
      />

      <div className="relative p-5">
        {/* 图标和标题 */}
        <div className="mb-4 flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-lg"
            style={{
              background: `linear-gradient(135deg, ${card.gradient[0]}20, ${card.gradient[1]}20)`,
            }}
          >
            <card.icon
              className="h-5 w-5"
              style={{ color: card.gradient[0] }}
            />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">{card.title}</h3>
            <p className="text-xs text-muted-foreground">{card.subtitle}</p>
          </div>
        </div>

        {/* 统计数据 */}
        <div className="grid grid-cols-2 gap-3">
          {card.stats.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + index * 0.15 + i * 0.08 }}
            >
              <p className="text-[11px] text-muted-foreground">{stat.label}</p>
              <p className="text-sm font-semibold text-foreground">{stat.value}</p>
            </motion.div>
          ))}
        </div>

        {/* 底部链接 */}
        <motion.div
          className="mt-4 flex items-center gap-1 text-xs font-medium"
          style={{ color: card.gradient[0] }}
          animate={{ x: hovered ? 4 : 0 }}
          transition={{ duration: 0.2 }}
        >
          查看详情
          <ChevronRight className="h-3 w-3" />
        </motion.div>
      </div>
    </motion.div>
  );
}

/** 雷达图 SVG 组件 */
function RadarChart({ data, size = 280 }: { data: PlayStyleData; size?: number }) {
  const center = size / 2;
  const maxRadius = size / 2 - 40;
  const labels: { key: keyof PlayStyleData; label: string }[] = [
    { key: 'action', label: '动作' },
    { key: 'adventure', label: '冒险' },
    { key: 'rpg', label: '角色扮演' },
    { key: 'racing', label: '竞速' },
    { key: 'shooter', label: '射击' },
    { key: 'strategy', label: '策略' },
  ];
  const sides = labels.length;
  const angleStep = (2 * Math.PI) / sides;

  /** 获取雷达图顶点坐标 */
  function getPoint(index: number, value: number) {
    const angle = angleStep * index - Math.PI / 2;
    const r = (value / 100) * maxRadius;
    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
    };
  }

  /** 生成多边形路径 */
  function polygonPath(values: number[]) {
    return values
      .map((v, i) => {
        const p = getPoint(i, v);
        return `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`;
      })
      .join(' ') + ' Z';
  }

  const dataValues = labels.map((l) => data[l.key]);
  const gridLevels = [20, 40, 60, 80, 100];

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {/* 网格线 */}
      {gridLevels.map((level) => (
        <motion.polygon
          key={level}
          points={labels
            .map((_, i) => {
              const p = getPoint(i, level);
              return `${p.x},${p.y}`;
            })
            .join(' ')}
          fill="none"
          stroke="currentColor"
          className="text-foreground/10"
          strokeWidth={1}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: level / 200 }}
        />
      ))}

      {/* 轴线 */}
      {labels.map((_, i) => {
        const p = getPoint(i, 100);
        return (
          <line
            key={i}
            x1={center}
            y1={center}
            x2={p.x}
            y2={p.y}
            stroke="currentColor"
            className="text-foreground/5"
            strokeWidth={1}
          />
        );
      })}

      {/* 数据多边形 - 带动画 */}
      <motion.polygon
        points={labels
          .map((_, i) => {
            const p = getPoint(i, 0);
            return `${p.x},${p.y}`;
          })
          .join(' ')}
        fill={`${PS_COLORS.secondary}20`}
        stroke={PS_COLORS.secondary}
        strokeWidth={2}
        animate={{ points: dataValues.map((v, i) => `${getPoint(i, v).x},${getPoint(i, v).y}`) }}
        transition={{ duration: 1.2, delay: 0.5, ease: 'easeOut' }}
      />

      {/* 数据点 */}
      {dataValues.map((v, i) => {
        const p = getPoint(i, v);
        return (
          <motion.circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={0}
            fill={PS_COLORS.secondary}
            stroke="white"
            strokeWidth={2}
            animate={{ cx: p.x, cy: p.y, r: 4 }}
            transition={{ duration: 1.2, delay: 0.5 + i * 0.1 }}
          />
        );
      })}

      {/* 标签 */}
      {labels.map((label, i) => {
        const p = getPoint(i, 115);
        const value = data[label.key];
        return (
          <motion.g
            key={label.key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1 + i * 0.1 }}
          >
            <text
              x={p.x}
              y={p.y - 8}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-foreground text-xs font-medium"
            >
              {label.label}
            </text>
            <text
              x={p.x}
              y={p.y + 8}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {value}%
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}

/** 每小时活动热力图 */
function HourlyActivityChart({ data }: { data: HourlyActivity[] }) {
  const maxMinutes = Math.max(...data.map((d) => d.minutes));

  return (
    <div className="flex items-end gap-1" style={{ height: 120 }}>
      {data.map((item, index) => {
        const heightPercent = maxMinutes > 0 ? (item.minutes / maxMinutes) * 100 : 0;
        const intensity = maxMinutes > 0 ? item.minutes / maxMinutes : 0;

        return (
          <motion.div
            key={item.hour}
            className="group relative flex flex-1 flex-col items-center"
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.4, delay: index * 0.03 }}
            style={{ transformOrigin: 'bottom' }}
          >
            {/* Tooltip */}
            <div className="pointer-events-none absolute bottom-full mb-1 hidden rounded bg-foreground/90 px-1.5 py-0.5 text-[10px] text-background group-hover:block">
              {item.minutes} 分钟
            </div>

            {/* 柱子 */}
            <div
              className="w-full rounded-t transition-colors hover:opacity-80"
              style={{
                height: `${Math.max(heightPercent, 2)}%`,
                backgroundColor: `color-mix(in srgb, ${PS_COLORS.secondary} ${Math.max(intensity * 100, 10)}%, transparent)`,
              }}
            />

            {/* 小时标签 (每3小时显示) */}
            {item.hour % 3 === 0 && (
              <span className="mt-1 text-[9px] text-muted-foreground">
                {String(item.hour).padStart(2, '0')}
              </span>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

/** 每周活动热力网格 */
function DayActivityGrid({ data }: { data: DayActivity[] }) {
  const maxMinutes = Math.max(...data.map((d) => d.minutes));

  return (
    <div className="grid grid-cols-7 gap-2">
      {data.map((day, index) => {
        const intensity = maxMinutes > 0 ? day.minutes / maxMinutes : 0;
        const hours = Math.floor(day.minutes / 60);
        const mins = day.minutes % 60;

        return (
          <motion.div
            key={day.day}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: index * 0.08 }}
            whileHover={{ scale: 1.05 }}
            className="flex flex-col items-center gap-1.5"
          >
            <span className="text-xs font-medium text-muted-foreground">{day.dayShort}</span>
            <div
              className="flex h-14 w-full items-center justify-center rounded-lg transition-all"
              style={{
                background: `linear-gradient(180deg, color-mix(in srgb, ${PS_COLORS.primary} ${Math.max(intensity * 100, 8)}%, transparent), color-mix(in srgb, ${PS_COLORS.secondary} ${Math.max(intensity * 80, 5)}%, transparent))`,
                border: `1px solid color-mix(in srgb, ${PS_COLORS.primary} ${Math.max(intensity * 40, 10)}%, transparent)`,
              }}
            >
              <span className="text-[10px] font-semibold text-foreground">
                {hours > 0 ? `${hours}h` : ''}{mins > 0 ? `${mins}m` : hours > 0 ? '' : '0m'}
              </span>
            </div>
            <span className="text-[10px] text-muted-foreground">{day.sessions} 次</span>
          </motion.div>
        );
      })}
    </div>
  );
}

/** 奖杯预测卡片 */
function TrophyPredictionCard({ prediction, index }: { prediction: TrophyPrediction; index: number }) {
  const difficultyConfig = {
    easy: { label: '简单', color: PS_COLORS.success, icon: Star },
    medium: { label: '中等', color: PS_COLORS.warning, icon: Target },
    hard: { label: '困难', color: PS_COLORS.error, icon: Zap },
    extreme: { label: '极难', color: '#FF3D71', icon: Flame },
  };

  const config = difficultyConfig[prediction.difficulty];

  return (
    <motion.div
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ delay: index * 0.12 }}
      whileHover={{ x: 4 }}
      className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 transition-all hover:shadow-md"
    >
      {/* 左侧彩色条 */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl"
        style={{ background: `linear-gradient(180deg, ${config.color}, ${config.color}60)` }}
      />

      <div className="ml-3">
        {/* 游戏名和难度 */}
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-foreground">{prediction.gameName}</h4>
          <span
            className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
            style={{ backgroundColor: `${config.color}15`, color: config.color }}
          >
            <config.icon className="h-3 w-3" />
            {config.label}
          </span>
        </div>

        {/* 进度条 */}
        <div className="mb-2">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">奖杯进度</span>
            <span className="font-medium" style={{ color: PS_COLORS.secondary }}>
              {prediction.earnedTrophies}/{prediction.totalTrophies} ({prediction.completionRate}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-foreground/10">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${prediction.completionRate}%` }}
              transition={{ duration: 1, delay: 0.3 + index * 0.12 }}
              className="h-full rounded-full"
              style={{ background: `linear-gradient(90deg, ${PS_COLORS.primary}, ${PS_COLORS.accent})` }}
            />
          </div>
        </div>

        {/* 详细信息 */}
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Timer className="h-3 w-3" />
            约 {prediction.estimatedHours}h
          </span>
          <span className="flex items-center gap-1">
            <Target className="h-3 w-3" />
            {prediction.closestTrophy}
          </span>
          <span className="flex items-center gap-1">
            <Crown className="h-3 w-3" style={{ color: PS_COLORS.accent }} />
            {prediction.trophyRarity}% 稀有
          </span>
        </div>
      </div>
    </motion.div>
  );
}

/** 游戏推荐卡片 */
function RecommendationCard({ game, index }: { game: GameRecommendation; index: number }) {
  const [wishlisted, setWishlisted] = useState(false);

  return (
    <motion.div
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: index * 0.1 }}
      whileHover={{ y: -4 }}
      className="group relative overflow-hidden rounded-xl border border-border bg-card transition-all hover:shadow-lg"
    >
      {/* 匹配度徽章 */}
      <div className="absolute right-3 top-3 z-10">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.3 + index * 0.1, type: 'spring' }}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-white"
          style={{
            background: `linear-gradient(135deg, ${PS_COLORS.secondary}, #7C3AED)`,
            boxShadow: `0 4px 12px ${PS_COLORS.secondary}40`,
          }}
        >
          <Sparkles className="h-3 w-3" />
          {game.matchScore}%
        </motion.div>
      </div>

      {/* 游戏封面占位 */}
      <div
        className="flex h-36 items-center justify-center"
        style={{
          background: `linear-gradient(135deg, ${PS_COLORS.primary}30, #7C3AED20)`,
        }}
      >
        <Gamepad2 className="h-12 w-12 text-foreground/15" />
      </div>

      {/* 内容区域 */}
      <div className="p-4">
        <h3 className="mb-1 text-sm font-bold text-foreground">{game.gameName}</h3>

        {/* 评分 */}
        <div className="mb-2 flex items-center gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Star
              key={i}
              className="h-3 w-3"
              style={{
                color: i < Math.floor(game.rating) ? PS_COLORS.accent : 'currentColor',
                fill: i < Math.floor(game.rating) ? PS_COLORS.accent : 'none',
              }}
            />
          ))}
          <span className="ml-1 text-xs text-muted-foreground">{game.rating}</span>
        </div>

        {/* AI 推荐理由 */}
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">{game.reason}</p>

        {/* 标签 */}
        <div className="mb-3 flex flex-wrap gap-1.5">
          {game.genres.map((genre) => (
            <span
              key={genre}
              className="rounded-full bg-foreground/5 px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              {genre}
            </span>
          ))}
        </div>

        {/* 价格和操作 */}
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold text-foreground">{game.price}</span>
            {game.originalPrice && (
              <span className="text-xs text-muted-foreground line-through">{game.originalPrice}</span>
            )}
          </div>
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => setWishlisted(!wishlisted)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all',
              wishlisted
                ? 'bg-foreground/5 text-muted-foreground'
                : 'text-white',
            )}
            style={
              !wishlisted
                ? {
                    background: `linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})`,
                  }
                : undefined
            }
          >
            {wishlisted ? (
              <>
                <Heart className="h-3 w-3 fill-current" />
                已添加
              </>
            ) : (
              <>
                <Plus className="h-3 w-3" />
                加入愿望单
              </>
            )}
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}

/** 游戏习惯统计卡片 */
function HabitStatCard({
  icon: Icon,
  label,
  value,
  subValue,
  color,
  delay = 0,
}: {
  icon: typeof Clock;
  label: string;
  value: string;
  subValue?: string;
  color: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay }}
      whileHover={{ scale: 1.03 }}
      className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `${color}15` }}
      >
        <Icon className="h-5 w-5" style={{ color }} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold text-foreground">{value}</p>
        {subValue && <p className="text-[11px] text-muted-foreground">{subValue}</p>}
      </div>
    </motion.div>
  );
}

// ─── 主页面 ───

export default function PsAiPage() {
  const { user, ready } = usePlatformContext();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 1800);
    return () => clearTimeout(timer);
  }, []);

  const hourlyMaxMinutes = useMemo(
    () => Math.max(...MOCK_HOURLY_ACTIVITY.map((d) => d.minutes)),
    [],
  );

  const peakHour = useMemo(
    () => MOCK_HOURLY_ACTIVITY.reduce((max, d) => (d.minutes > max.minutes ? d : max), MOCK_HOURLY_ACTIVITY[0]),
    [],
  );

  const peakDay = useMemo(
    () => MOCK_DAY_ACTIVITY.reduce((max, d) => (d.minutes > max.minutes ? d : max), MOCK_DAY_ACTIVITY[0]),
    [],
  );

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
      <PageHeader />

      {/* ─── AI 洞察概览 ─── */}
      <section>
        <motion.h2
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
          className="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground"
        >
          <Sparkles className="h-5 w-5" style={{ color: PS_COLORS.accent }} />
          AI 洞察概览
        </motion.h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {MOCK_INSIGHTS.map((card, index) => (
            <InsightCardComponent key={card.id} card={card} index={index} />
          ))}
        </div>
      </section>

      {/* ─── 游戏风格雷达图 ─── */}
      <section>
        <motion.h2
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.4 }}
          className="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground"
        >
          <Activity className="h-5 w-5" style={{ color: PS_COLORS.secondary }} />
          游戏风格雷达
        </motion.h2>
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5 }}
          className="relative overflow-hidden rounded-xl border border-border bg-card p-6"
        >
          {loading && <AiAnalyzingOverlay />}
          <div className="flex flex-col items-center gap-6 lg:flex-row lg:justify-center">
            <RadarChart data={MOCK_PLAY_STYLE} size={300} />

            {/* 风格解读 */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 1.2 }}
              className="max-w-sm space-y-4"
            >
              <h3 className="text-base font-semibold text-foreground">AI 风格解读</h3>
              <div className="space-y-3">
                {[
                  {
                    label: '主导类型',
                    value: '角色扮演 (90%)',
                    desc: '你是一个深度 RPG 玩家，享受角色成长和世界观探索',
                    color: PS_COLORS.accent,
                  },
                  {
                    label: '次级类型',
                    value: '动作 (85%)',
                    desc: '高难度战斗是你的最爱，挑战极限带来成就感',
                    color: PS_COLORS.secondary,
                  },
                  {
                    label: '待探索',
                    value: '竞速 (35%)',
                    desc: '尝试竞速类游戏可能带来意想不到的乐趣',
                    color: PS_COLORS.warning,
                  },
                ].map((item, i) => (
                  <motion.div
                    key={item.label}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 1.4 + i * 0.15 }}
                    className="rounded-lg bg-foreground/[0.03] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">{item.label}</span>
                      <span className="text-xs font-semibold" style={{ color: item.color }}>
                        {item.value}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{item.desc}</p>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </motion.div>
      </section>

      {/* ─── 游戏习惯分析 ─── */}
      <section>
        <motion.h2
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.6 }}
          className="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground"
        >
          <BarChart3 className="h-5 w-5" style={{ color: PS_COLORS.secondary }} />
          游戏习惯分析
        </motion.h2>

        {/* 统计指标 */}
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <HabitStatCard
            icon={Clock}
            label="平均会话时长"
            value={`${GAMING_STATS.avgSessionMinutes} 分钟`}
            color={PS_COLORS.secondary}
            delay={0.7}
          />
          <HabitStatCard
            icon={Flame}
            label="当前连续游戏"
            value={`${GAMING_STATS.currentStreak} 天`}
            subValue={`最长: ${GAMING_STATS.longestStreak} 天`}
            color={PS_COLORS.error}
            delay={0.78}
          />
          <HabitStatCard
            icon={Timer}
            label="最长单次会话"
            value={`${Math.floor(GAMING_STATS.longestSessionMinutes / 60)}h ${GAMING_STATS.longestSessionMinutes % 60}m`}
            color={PS_COLORS.accent}
            delay={0.86}
          />
          <HabitStatCard
            icon={Gamepad2}
            label="累计游戏时长"
            value={`${GAMING_STATS.totalHours} 小时`}
            subValue={`${GAMING_STATS.totalDaysPlayed} 天游玩`}
            color={PS_COLORS.primary}
            delay={0.94}
          />
        </div>

        {/* 每小时活动 */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 }}
          className="mb-4 rounded-xl border border-border bg-card p-5"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">每小时游玩分布</h3>
              <p className="text-xs text-muted-foreground">
                高峰时段: {String(peakHour.hour).padStart(2, '0')}:00 ({peakHour.minutes} 分钟)
              </p>
            </div>
            <span className="text-xs text-muted-foreground">单位: 分钟/天</span>
          </div>
          <HourlyActivityChart data={MOCK_HOURLY_ACTIVITY} />
        </motion.div>

        {/* 每周活动 */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9 }}
          className="rounded-xl border border-border bg-card p-5"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">每周游玩分布</h3>
              <p className="text-xs text-muted-foreground">
                最活跃: {peakDay.day} ({Math.floor(peakDay.minutes / 60)}h {peakDay.minutes % 60}m)
              </p>
            </div>
          </div>
          <DayActivityGrid data={MOCK_DAY_ACTIVITY} />
        </motion.div>
      </section>

      {/* ─── 奖杯成就预测 ─── */}
      <section>
        <motion.h2
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 1 }}
          className="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground"
        >
          <Trophy className="h-5 w-5" style={{ color: PS_COLORS.accent }} />
          奖杯成就预测
        </motion.h2>
        <div className="space-y-3">
          {MOCK_TROPHY_PREDICTIONS.map((prediction, index) => (
            <TrophyPredictionCard key={prediction.gameId} prediction={prediction} index={index} />
          ))}
        </div>
      </section>

      {/* ─── 智能推荐 ─── */}
      <section>
        <motion.h2
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 1.2 }}
          className="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground"
        >
          <Sparkles className="h-5 w-5" style={{ color: '#7C3AED' }} />
          智能推荐
          <motion.span
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="ml-2 rounded-full px-2 py-0.5 text-[10px] font-medium"
            style={{ backgroundColor: '#7C3AED15', color: '#7C3AED' }}
          >
            AI 精选
          </motion.span>
        </motion.h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MOCK_RECOMMENDATIONS.map((game, index) => (
            <RecommendationCard key={game.gameId} game={game} index={index} />
          ))}
        </div>
      </section>

      {/* PS 按钮装饰 */}
      <div className="fixed bottom-6 right-6 flex items-center gap-2 text-2xl opacity-10">
        <span style={{ color: PS_COLORS.secondary }}>&#x25B3;</span>
        <span style={{ color: PS_COLORS.secondary }}>&#x25CB;</span>
        <span style={{ color: PS_COLORS.secondary }}>&#x2715;</span>
        <span style={{ color: PS_COLORS.secondary }}>&#x25A1;</span>
      </div>
    </div>
  );
}
