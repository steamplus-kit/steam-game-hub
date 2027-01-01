/**
 * PlayStation 好友页面
 * 展示 PSN 好友列表、在线状态、正在游玩
 */

import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Users, Search, UserPlus, MessageCircle, Gamepad2,
  Wifi, WifiOff, Clock, Trophy, Globe, Filter,
  LayoutGrid, List, ChevronDown,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { PS_COLORS } from './constants';

// ─── 类型定义 ───

interface PsFriend {
  accountId: string;
  onlineId: string;
  avatarUrl?: string;
  isOnline: boolean;
  isPlaying: boolean;
  currentGame?: {
    name: string;
    platform: string;
    startTime?: string;
  };
  lastOnline?: string;
  trophyLevel: number;
  countryCode?: string;
  mutualFriends?: number;
  friendSince?: string;
}

type FilterStatus = 'all' | 'online' | 'playing' | 'offline';
type SortBy = 'name' | 'lastOnline' | 'trophyLevel' | 'friendSince';

// ─── 模拟数据 ───

const MOCK_FRIENDS: PsFriend[] = [
  {
    accountId: '1',
    onlineId: 'PlayerOne',
    isOnline: true,
    isPlaying: true,
    currentGame: { name: 'God of War Ragnarök', platform: 'PS5', startTime: '2026-06-23T10:30:00' },
    trophyLevel: 42,
    countryCode: 'CN',
    friendSince: '2024-01-15',
  },
  {
    accountId: '2',
    onlineId: 'TrophyHunter',
    isOnline: true,
    isPlaying: false,
    trophyLevel: 67,
    countryCode: 'JP',
    lastOnline: '2026-06-23T09:00:00',
    friendSince: '2023-06-20',
  },
  {
    accountId: '3',
    onlineId: 'CasualGamer',
    isOnline: false,
    isPlaying: false,
    trophyLevel: 23,
    countryCode: 'US',
    lastOnline: '2026-06-22T18:30:00',
    friendSince: '2025-03-10',
  },
  {
    accountId: '4',
    onlineId: 'ProPlayer',
    isOnline: true,
    isPlaying: true,
    currentGame: { name: 'Bloodborne', platform: 'PS4', startTime: '2026-06-23T08:00:00' },
    trophyLevel: 89,
    countryCode: 'KR',
    friendSince: '2022-12-01',
  },
  {
    accountId: '5',
    onlineId: 'RetroFan',
    isOnline: false,
    isPlaying: false,
    trophyLevel: 15,
    countryCode: 'TW',
    lastOnline: '2026-06-20T22:00:00',
    friendSince: '2025-08-15',
  },
];

// ─── 组件 ───

function OnlineStatusBadge({ isOnline, isPlaying }: { isOnline: boolean; isPlaying: boolean }) {
  if (isPlaying) {
    return (
      <motion.div
        animate={{ scale: [1, 1.2, 1] }}
        transition={{ duration: 2, repeat: Infinity }}
        className="flex items-center gap-1 rounded-full bg-green-500/20 px-2 py-0.5 text-[10px] font-medium text-green-400"
      >
        <Gamepad2 className="h-3 w-3" />
        游戏中
      </motion.div>
    );
  }

  if (isOnline) {
    return (
      <div className="flex items-center gap-1 rounded-full bg-blue-500/20 px-2 py-0.5 text-[10px] font-medium text-blue-400">
        <Wifi className="h-3 w-3" />
        在线
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 rounded-full bg-foreground/10 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      <WifiOff className="h-3 w-3" />
      离线
    </div>
  );
}

function FriendCard({ friend }: { friend: PsFriend }) {
  const timeSince = friend.lastOnline
    ? getTimeSince(new Date(friend.lastOnline))
    : '未知';

  return (
    <motion.div
      whileHover={{ scale: 1.02, y: -2 }}
      className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 transition-all hover:shadow-lg"
    >
      <div className="flex items-start gap-4">
        {/* 头像 */}
        <div className="relative">
          <div className="h-14 w-14 overflow-hidden rounded-xl bg-gradient-to-br from-foreground/5 to-foreground/10">
            {friend.avatarUrl ? (
              <img src={friend.avatarUrl} alt={friend.onlineId} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center">
                <Users className="h-6 w-6 text-foreground/20" />
              </div>
            )}
          </div>
          {/* 在线状态指示器 */}
          <div
            className={cn(
              'absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-background',
              friend.isPlaying ? 'bg-green-500' : friend.isOnline ? 'bg-blue-500' : 'bg-foreground/30'
            )}
          />
        </div>

        {/* 好友信息 */}
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-medium text-foreground">{friend.onlineId}</h3>
            {friend.countryCode && (
              <span className="text-xs text-muted-foreground">{friend.countryCode}</span>
            )}
          </div>

          <div className="mt-1 flex items-center gap-2">
            <OnlineStatusBadge isOnline={friend.isOnline} isPlaying={friend.isPlaying} />
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Trophy className="h-3 w-3" style={{ color: PS_COLORS.accent }} />
              Lv.{friend.trophyLevel}
            </span>
          </div>

          {/* 正在游玩的游戏 */}
          {friend.isPlaying && friend.currentGame && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="mt-2 rounded-lg bg-foreground/[0.03] p-2"
            >
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-4 w-4" style={{ color: PS_COLORS.secondary }} />
                <div>
                  <p className="text-xs font-medium text-foreground">{friend.currentGame.name}</p>
                  <p className="text-[10px] text-muted-foreground">{friend.currentGame.platform}</p>
                </div>
              </div>
            </motion.div>
          )}

          {/* 最后在线时间 */}
          {!friend.isOnline && friend.lastOnline && (
            <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
              <Clock className="h-3 w-3" />
              最后在线: {timeSince}
            </p>
          )}
        </div>

        {/* 操作按钮 */}
        <div className="flex flex-col gap-2 opacity-0 transition-opacity group-hover:opacity-100">
          <button className="rounded-lg bg-foreground/5 p-2 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground">
            <MessageCircle className="h-4 w-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function FriendListRow({ friend }: { friend: PsFriend }) {
  return (
    <motion.div
      whileHover={{ x: 4 }}
      className="flex items-center gap-4 rounded-lg border border-transparent p-3 transition-all hover:border-border hover:bg-foreground/[0.02]"
    >
      {/* 头像 */}
      <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-foreground/5 to-foreground/10">
        {friend.avatarUrl ? (
          <img src={friend.avatarUrl} alt={friend.onlineId} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Users className="h-4 w-4 text-foreground/20" />
          </div>
        )}
        <div
          className={cn(
            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background',
            friend.isPlaying ? 'bg-green-500' : friend.isOnline ? 'bg-blue-500' : 'bg-foreground/30'
          )}
        />
      </div>

      {/* 好友信息 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-sm font-medium text-foreground">{friend.onlineId}</h3>
          {friend.countryCode && (
            <span className="text-xs text-muted-foreground">{friend.countryCode}</span>
          )}
        </div>
        {friend.isPlaying && friend.currentGame && (
          <p className="truncate text-xs text-muted-foreground">
            正在玩: {friend.currentGame.name}
          </p>
        )}
      </div>

      {/* 状态和等级 */}
      <div className="flex items-center gap-3">
        <OnlineStatusBadge isOnline={friend.isOnline} isPlaying={friend.isPlaying} />
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Trophy className="h-3 w-3" style={{ color: PS_COLORS.accent }} />
          Lv.{friend.trophyLevel}
        </span>
      </div>

      {/* 操作 */}
      <button className="rounded-lg bg-foreground/5 p-1.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground">
        <MessageCircle className="h-4 w-4" />
      </button>
    </motion.div>
  );
}

// ─── 工具函数 ───

function getTimeSince(date: Date): string {
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes}分钟前`;
  if (hours < 24) return `${hours}小时前`;
  if (days < 7) return `${days}天前`;
  return date.toLocaleDateString('zh-CN');
}

// ─── 主页面 ───

export default function PsFriendsPage() {
  const { user, ready } = usePlatformContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // 过滤和排序好友
  const filteredFriends = useMemo(() => {
    let friends = [...MOCK_FRIENDS];

    // 搜索过滤
    if (searchQuery) {
      friends = friends.filter(f =>
        f.onlineId.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    // 状态过滤
    if (filterStatus !== 'all') {
      friends = friends.filter(f => {
        switch (filterStatus) {
          case 'online': return f.isOnline && !f.isPlaying;
          case 'playing': return f.isPlaying;
          case 'offline': return !f.isOnline;
          default: return true;
        }
      });
    }

    // 排序
    friends.sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.onlineId.localeCompare(b.onlineId);
        case 'lastOnline':
          return (b.lastOnline || '').localeCompare(a.lastOnline || '');
        case 'trophyLevel':
          return b.trophyLevel - a.trophyLevel;
        case 'friendSince':
          return (a.friendSince || '').localeCompare(b.friendSince || '');
        default:
          return 0;
      }
    });

    return friends;
  }, [searchQuery, filterStatus, sortBy]);

  // 统计
  const stats = useMemo(() => {
    const total = MOCK_FRIENDS.length;
    const online = MOCK_FRIENDS.filter(f => f.isOnline).length;
    const playing = MOCK_FRIENDS.filter(f => f.isPlaying).length;
    const countries = new Set(MOCK_FRIENDS.filter(f => f.countryCode).map(f => f.countryCode)).size;

    return { total, online, playing, countries };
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
            style={{ background: `linear-gradient(135deg, #E91E63, #FF5722)` }}
          >
            <Users className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">PS 好友</h1>
            <p className="text-sm text-muted-foreground">
              {user?.displayName || 'PlayStation 用户'} · {stats.total} 位好友
            </p>
          </div>
        </div>
        <button
          className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors"
          style={{ backgroundColor: PS_COLORS.primary }}
        >
          <UserPlus className="h-4 w-4" />
          添加好友
        </button>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: '好友总数', value: stats.total, icon: Users, color: '#E91E63' },
          { label: '在线好友', value: stats.online, icon: Wifi, color: '#2196F3' },
          { label: '游戏中', value: stats.playing, icon: Gamepad2, color: '#4CAF50' },
          { label: '来自国家', value: stats.countries, icon: Globe, color: '#FF9800' },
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
              placeholder="搜索好友..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-64 rounded-lg border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          {/* 状态筛选 */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as FilterStatus)}
              className="h-9 appearance-none rounded-lg border border-border bg-background pl-9 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <option value="all">全部</option>
              <option value="online">在线</option>
              <option value="playing">游戏中</option>
              <option value="offline">离线</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          </div>

          {/* 排序方式 */}
          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="h-9 appearance-none rounded-lg border border-border bg-background pl-3 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <option value="name">名称</option>
              <option value="lastOnline">最后在线</option>
              <option value="trophyLevel">奖杯等级</option>
              <option value="friendSince">成为好友时间</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          </div>
        </div>

        {/* 视图切换 */}
        <div className="flex items-center gap-1 rounded-lg border border-border p-0.5">
          <button
            onClick={() => setViewMode('grid')}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              viewMode === 'grid'
                ? 'bg-foreground/10 text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              viewMode === 'list'
                ? 'bg-foreground/10 text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 好友列表 */}
      {filteredFriends.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center justify-center rounded-xl border border-border bg-card py-20"
        >
          <Users className="h-16 w-16 text-foreground/10" />
          <h3 className="mt-4 text-lg font-medium text-foreground">没有找到好友</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            尝试调整搜索条件或筛选状态
          </p>
        </motion.div>
      ) : viewMode === 'grid' ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredFriends.map((friend, index) => (
            <motion.div
              key={friend.accountId}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <FriendCard friend={friend} />
            </motion.div>
          ))}
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="divide-y divide-border rounded-xl border border-border bg-card"
        >
          {filteredFriends.map((friend, index) => (
            <motion.div
              key={friend.accountId}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.03 }}
            >
              <FriendListRow friend={friend} />
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  );
}

