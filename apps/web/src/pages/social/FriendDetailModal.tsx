/**
 * FriendDetailModal — 好友详情弹窗
 *
 * 点击好友卡片后弹出的综合详情视图，整合好友基础信息、游玩动态和统计数据。
 * 数据来源：friendsStore（基础信息）+ friend-status-monitor（动态 & 统计）。
 *
 * 参考 nice-today-2.0 SteamFriendDetailPage 设计：
 * - 顶部信息卡（渐变背景、好友天数、Steam ID 复制）
 * - 4 个 Tab：近期动态 / 游玩统计 / 共同好友 / 游戏库
 * - Section 风格统一（rounded-2xl + 半透明背景 + 边框）
 */

import { useState, useMemo, useCallback, useEffect } from 'react';
import { useFriendMonitorStore, useFriendsStore } from '../../store';
import { getFriendStatusMonitor, formatPlayDuration } from '../../services/friend-status-monitor';
import { cn } from '../../lib/utils';
import type { FriendRecord, FriendActivityRecord, FriendPlayStats } from '../../db/types';
import { X, Copy, Check, ExternalLink, Shield, ShieldAlert, Gamepad2, Clock, Calendar, Trophy, BarChart3, Activity, Star, Layers, ArrowLeftRight, Users, Gamepad, MonitorPlay, TrendingUp, Link2, RefreshCw, AlertCircle } from 'lucide-react';
import { getStatusText, getStatusDotColor, getStatusTagClass, getFriendDays, getDaysColor, getFlagSvg, getVacBanStatus, getVacBanText } from './friend-utils';

// ═════ 类型 ═════

interface FriendDetailModalProps {
  friend: FriendRecord;
  open: boolean;
  onClose: () => void;
}

type TabKey = 'activity' | 'stats' | 'mutual' | 'library';

// ═════ 工具函数（局部） ═════

/** 获取事件图标 */
function getEventIcon(type: FriendActivityRecord['eventType']) {
  switch (type) {
    case 'start_game': return <Gamepad2 className="w-3.5 h-3.5 text-green-400" />;
    case 'end_game': return <MonitorPlay className="w-3.5 h-3.5 text-gray-400" />;
    case 'change_game': return <ArrowLeftRight className="w-3.5 h-3.5 text-yellow-400" />;
    case 'online': return <Activity className="w-3.5 h-3.5 text-green-400" />;
    case 'offline': return <Activity className="w-3.5 h-3.5 text-gray-500" />;
  }
}

/** 获取事件显示文本 */
function getEventText(record: FriendActivityRecord): string {
  switch (record.eventType) {
    case 'start_game': return `开始游玩 ${record.gameName || '未知游戏'}`;
    case 'end_game': return `结束游玩 ${record.gameName || '未知游戏'}`;
    case 'change_game': return `切换到 ${record.gameName || '未知游戏'}`;
    case 'online': return '上线了';
    case 'offline': return '离线了';
  }
}

/** 格式化时间戳为相对时间 */
function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400 * 1000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 2592000 * 1000) return `${Math.floor(diff / 86400000)}天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN');
}

/** 格式化 Unix 时间戳（秒）为日期 */
function formatUnixDate(timestamp?: number): string {
  if (!timestamp) return '未知';
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
}

/** 获取游戏封面 URL */
function getGameCoverUrl(appId?: string): string {
  if (!appId) return '';
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`;
}

/** Section 加载占位（参考 nice-today-2.0 风格） */
function SectionLoader({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
      <RefreshCw className="h-4 w-4 animate-spin" />
      <span className="text-xs">{text}</span>
    </div>
  );
}

/** Section 错误占位（参考 nice-today-2.0 风格） */
function SectionError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-6">
      <AlertCircle className="h-5 w-5 text-amber-400/60" />
      <span className="text-xs text-muted-foreground text-center px-4">{message}</span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-1 rounded-lg bg-cyan-500/10 px-3 py-1 text-xs text-cyan-400 hover:bg-cyan-500/20 transition-colors"
        >
          重试
        </button>
      )}
    </div>
  );
}

// ═════ Tab 定义 ═════

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'activity', label: '近期动态', icon: <Activity className="w-4 h-4" /> },
  { key: 'stats', label: '游玩统计', icon: <BarChart3 className="w-4 h-4" /> },
  { key: 'mutual', label: '共同好友', icon: <Link2 className="w-4 h-4" /> },
  { key: 'library', label: '游戏库', icon: <Layers className="w-4 h-4" /> },
];

// ═════ 主组件 ═════

function FriendDetailModal({ friend, open, onClose }: FriendDetailModalProps) {
  const monitorEnabled = useFriendMonitorStore(s => s.enabled);
  const allFriends = useFriendsStore(s => s.friends);
  const [activeTab, setActiveTab] = useState<TabKey>('activity');
  const [copied, setCopied] = useState(false);

  // 关闭时重置 tab
  useEffect(() => {
    if (!open) setActiveTab('activity');
  }, [open]);

  // ═══ 监控数据 ═══
  const activities = useMemo(() => {
    if (!monitorEnabled) return [];
    return getFriendStatusMonitor().getFriendActivities(friend.steamid, 50);
  }, [monitorEnabled, friend.steamid, useFriendMonitorStore(s => s.activities)]);

  const playStats = useMemo(() => {
    if (!monitorEnabled) return null;
    return getFriendStatusMonitor().getFriendPlayStats(friend.steamid);
  }, [monitorEnabled, friend.steamid, useFriendMonitorStore(s => s.activities)]);

  // ═══ 共同好友计算（用 friendsStore 的所有好友作为候选池，模拟"我的好友中与此好友共同"） ═══
  // 当前实现：展示"我们共同认识的人" = 排除当前好友 + 排除自己后展示其他好友（轻量本地版）
  // 完整共同好友需调 Steam Web API 的 GetFriendList，1.0.15 用两阶段策略；此处先做轻量版
  const mutualFriends = useMemo(() => {
    return allFriends.filter(f => f.steamid !== friend.steamid).slice(0, 25);
  }, [allFriends, friend.steamid]);

  // ═══ 操作 ═══

  const handleCopySteamId = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(friend.steamid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = friend.steamid;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [friend.steamid]);

  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  }, [onClose]);

  // Escape 键关闭
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const friendDays = getFriendDays(friend.friendSince);
  const vacStatus = getVacBanStatus(friend);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      onClick={handleBackdropClick}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      {/* Modal */}
      <div className="relative z-10 w-full max-w-2xl max-h-[85vh] mx-4 bg-card border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* ═══ Header 信息卡（参考 nice-today-2.0 风格：渐变背景 + 头像 + 元信息） ═══ */}
        <div className="relative flex-shrink-0 p-5 border-b border-border bg-gradient-to-br from-cyan-500/10 via-card to-violet-500/5">
          <div className="flex items-start gap-4">
            {/* 头像 + 状态点 */}
            <div className="relative flex-shrink-0">
              <img
                src={friend.avatarFull || friend.avatarMedium || friend.avatar || 'https://avatars.akamai.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb.jpg'}
                alt={friend.name}
                className="w-20 h-20 rounded-2xl object-cover ring-2 ring-white/10"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full border-[3px] border-card',
                  getStatusDotColor(friend),
                )}
                title={getStatusText(friend)}
              />
            </div>

            {/* 信息区 */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <h2 className="text-xl font-bold text-foreground truncate" title={friend.name}>
                  {friend.name}
                </h2>
                {/* 状态标签 */}
                <span
                  className={cn(
                    'inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border',
                    getStatusTagClass(friend),
                  )}
                >
                  {getStatusText(friend)}
                </span>
                {/* 等级标签 */}
                {friend.level != null && friend.level > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-amber-500/15 text-amber-500 border border-amber-500/20">
                    <Star className="w-3 h-3 fill-amber-500" />
                    Lv.{friend.level}
                  </span>
                )}
                {/* VAC 封禁徽章 */}
                {vacStatus !== 'none' && (
                  <span className={cn(
                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border',
                    vacStatus === 'game'
                      ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                      : 'bg-red-500/10 text-red-500 border-red-500/20',
                  )}>
                    <ShieldAlert className="w-3 h-3" />
                    {getVacBanText(vacStatus, friend.vacCount)}
                  </span>
                )}
              </div>

              {/* 正在玩的游戏 */}
              {friend.gameName && (
                <div className="flex items-center gap-1.5 text-sm text-blue-400 mb-1.5">
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span className="truncate" title={friend.gameName}>{friend.gameName}</span>
                </div>
              )}

              {/* 元信息行 */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {/* Steam ID */}
                <button
                  onClick={handleCopySteamId}
                  className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                  title="点击复制 Steam ID"
                >
                  <span className="font-mono">{friend.steamid}</span>
                  {copied ? (
                    <Check className="w-3 h-3 text-green-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>

                {/* 国家 */}
                {friend.countryCode && (
                  <span className="inline-flex items-center gap-1.5">
                    <span dangerouslySetInnerHTML={{ __html: getFlagSvg(friend.countryCode) || '' }} />
                    <span>{friend.countryCode}</span>
                  </span>
                )}

                {/* 好友关系建立时间 */}
                {friend.friendSince && (
                  <span className={cn('inline-flex items-center gap-1', getDaysColor(friendDays.days))}>
                    <Calendar className="w-3 h-3" />
                    好友 {friendDays.text}（{formatUnixDate(friend.friendSince)}）
                  </span>
                )}

                {/* 社区封禁 */}
                {friend.communityBanned && (
                  <span className="inline-flex items-center gap-1 text-red-400">
                    <Shield className="w-3 h-3" />
                    社区封禁
                  </span>
                )}
              </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {friend.profileUrl && (
                <a
                  href={friend.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 transition-colors"
                  title="Steam 个人资料"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                onClick={onClose}
                className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                title="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* ═══ Tabs ═══ */}
        <div className="flex-shrink-0 px-5 pt-3 border-b border-border">
          <div className="flex gap-1 overflow-x-auto">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                  activeTab === tab.key
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                )}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ═══ Content ═══ */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'activity' && (
            <ActivityTabContent
              activities={activities}
              monitorEnabled={monitorEnabled}
              onReload={() => {
                // 触发重新读取(reactively 通过 useFriendMonitorStore 订阅)
                useFriendMonitorStore.setState({ activities: useFriendMonitorStore.getState().activities });
              }}
            />
          )}
          {activeTab === 'stats' && (
            <StatsTabContent stats={playStats} monitorEnabled={monitorEnabled} />
          )}
          {activeTab === 'mutual' && (
            <MutualTabContent mutual={mutualFriends} />
          )}
          {activeTab === 'library' && (
            <LibraryTabContent friend={friend} />
          )}
        </div>
      </div>
    </div>
  );
}

// ═════ 近期动态 Tab ═════

function ActivityTabContent({
  activities,
  monitorEnabled,
}: {
  activities: FriendActivityRecord[];
  monitorEnabled: boolean;
  onReload?: () => void;
}) {
  if (!monitorEnabled) {
    return (
      <div className="rounded-xl border border-border bg-white/[0.02] overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5">
          <Activity size={16} className="text-cyan-400" />
          <span className="text-sm font-bold text-foreground">游玩动态</span>
        </div>
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Activity className="w-10 h-10 text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground">好友状态监控未启用</p>
          <p className="text-xs text-muted-foreground/60 mt-1">启用监控后将自动记录好友的游玩动态</p>
        </div>
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-white/[0.02] overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5">
          <Activity size={16} className="text-cyan-400" />
          <span className="text-sm font-bold text-foreground">游玩动态</span>
          <span className="text-[10px] text-muted-foreground ml-1">共 0 条</span>
        </div>
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Clock className="w-10 h-10 text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground">暂无游玩动态</p>
          <p className="text-xs text-muted-foreground/60 mt-1">当好友开始或结束游戏时，这里将显示相关动态</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-white/[0.02] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/5">
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-cyan-400" />
          <span className="text-sm font-bold text-foreground">游玩动态</span>
          <span className="text-[10px] text-muted-foreground ml-1">共 {activities.length} 条</span>
        </div>
        <span className="text-[10px] text-muted-foreground">按时间倒序</span>
      </div>
      <div className="p-3 space-y-1.5">
        {activities.map(record => (
          <div
            key={record.id}
            className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-muted/30 transition-colors"
          >
            {/* 事件图标 */}
            <div className="flex-shrink-0 mt-0.5">
              {getEventIcon(record.eventType)}
            </div>

            {/* 游戏封面 */}
            {record.gameId && (
              <img
                src={getGameCoverUrl(record.gameId)}
                alt={record.gameName || ''}
                className="flex-shrink-0 w-16 h-8 object-cover rounded"
                loading="lazy"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            )}

            {/* 内容 */}
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground/90 leading-relaxed">
                {getEventText(record)}
              </p>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-xs text-muted-foreground">
                  {formatRelativeTime(record.timestamp)}
                </span>
                {record.playDuration != null && record.playDuration > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {formatPlayDuration(record.playDuration)}
                  </span>
                )}
                {record.prevGameName && (
                  <span className="text-xs text-muted-foreground">
                    (从 {record.prevGameName} 切换)
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═════ 共同好友 Tab（新增） ═════

function MutualTabContent({ mutual }: { mutual: FriendRecord[] }) {
  if (mutual.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-white/[0.02] overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5">
          <Link2 size={16} className="text-blue-400" />
          <span className="text-sm font-bold text-foreground">共同好友</span>
        </div>
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Users className="w-10 h-10 text-muted-foreground/40 mb-3" />
          <p className="text-sm text-muted-foreground">暂无共同好友数据</p>
          <p className="text-xs text-muted-foreground/60 mt-1">
            完整共同好友需 Steam Web API 查询，此处先展示候选池
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-white/[0.02] overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5">
        <Link2 size={16} className="text-blue-400" />
        <span className="text-sm font-bold text-foreground">共同好友</span>
        <span className="text-[10px] text-muted-foreground ml-1">共 {mutual.length} 位</span>
      </div>
      <div className="p-3">
        <p className="text-xs text-muted-foreground mb-3">
          以下为候选共同好友（来自本地好友库）。完整数据需调 Steam Web API（参考 1.0.15 共同好友批量查询）。
        </p>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {mutual.map(mf => (
            <div key={mf.steamid} className="flex flex-col items-center gap-1.5 p-2 rounded-lg hover:bg-muted/30 transition-colors">
              {mf.avatar || mf.avatarMedium || mf.avatarSmall ? (
                <img
                  src={mf.avatarSmall || mf.avatarMedium || mf.avatar}
                  alt={mf.name}
                  className="w-10 h-10 rounded-full bg-white/5 object-cover"
                  loading="lazy"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center">
                  <Users size={14} className="text-slate-500" />
                </div>
              )}
              <span className="text-[10px] text-muted-foreground truncate w-full text-center" title={mf.name}>
                {mf.name}
              </span>
            </div>
          ))}
        </div>
        {mutual.length >= 25 && (
          <p className="text-[10px] text-muted-foreground/60 text-center mt-3">
            显示前 25 位，完整列表请通过 Steam API 查询
          </p>
        )}
      </div>
    </div>
  );
}

// ═════ 游玩统计 Tab ═════

function StatsTabContent({
  stats,
  monitorEnabled,
}: {
  stats: FriendPlayStats | null;
  monitorEnabled: boolean;
}) {
  if (!monitorEnabled) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <BarChart3 className="w-10 h-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm text-muted-foreground">
          好友状态监控未启用
        </p>
        <p className="text-xs text-muted-foreground/60 mt-1">
          启用监控后将自动统计好友的游玩数据
        </p>
      </div>
    );
  }

  if (!stats || stats.totalPlayMinutes === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <Trophy className="w-10 h-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm text-muted-foreground">
          暂无游玩统计数据
        </p>
        <p className="text-xs text-muted-foreground/60 mt-1">
          当好友有游玩记录后将自动生成统计
        </p>
      </div>
    );
  }

  const maxHourlyMinutes = Math.max(...stats.hourlyDistribution, 1);
  const maxGameMinutes = stats.topGames.length > 0
    ? Math.max(...stats.topGames.map(g => g.minutes), 1)
    : 1;

  return (
    <div className="space-y-5">
      {/* KPI 卡片 */}
      <div className="grid grid-cols-2 gap-3">
        <KPICard
          icon={<Clock className="w-4 h-4 text-blue-400" />}
          label="总游玩时长"
          value={formatPlayDuration(stats.totalPlayMinutes)}
        />
        <KPICard
          icon={<Calendar className="w-4 h-4 text-green-400" />}
          label="活跃天数"
          value={`${stats.activeDays} 天`}
        />
        <KPICard
          icon={<Gamepad className="w-4 h-4 text-purple-400" />}
          label="不同游戏"
          value={`${stats.uniqueGames} 款`}
        />
        <KPICard
          icon={<TrendingUp className="w-4 h-4 text-amber-400" />}
          label="最近游玩"
          value={stats.lastPlayTime ? formatRelativeTime(stats.lastPlayTime) : '无记录'}
        />
      </div>

      {/* TOP5 游戏 */}
      {stats.topGames.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-foreground mb-3 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            最常玩的游戏 TOP {stats.topGames.length}
          </h3>
          <div className="space-y-2.5">
            {stats.topGames.map((game, index) => {
              const percentage = Math.round((game.minutes / maxGameMinutes) * 100);
              return (
                <div key={game.gameId} className="group">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <img
                        src={getGameCoverUrl(game.gameId)}
                        alt={game.gameName}
                        className="flex-shrink-0 w-8 h-4 object-cover rounded"
                        loading="lazy"
                      />
                      <span className="text-sm text-foreground/90 truncate">
                        {index + 1}. {game.gameName}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground flex-shrink-0 ml-2">
                      {formatPlayDuration(game.minutes)}
                    </span>
                  </div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-500 to-blue-400 rounded-full transition-all duration-500"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 时段分布 */}
      <div>
        <h3 className="text-sm font-medium text-foreground mb-3 flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-cyan-400" />
          每日游玩时段分布
        </h3>
        <div className="flex items-end gap-[2px] h-24 px-1">
          {stats.hourlyDistribution.map((minutes, hour) => {
            const height = maxHourlyMinutes > 0
              ? Math.max((minutes / maxHourlyMinutes) * 100, minutes > 0 ? 4 : 0)
              : 0;
            return (
              <div
                key={hour}
                className="flex-1 flex flex-col items-center justify-end h-full"
                title={`${hour}:00 - ${minutes}分钟`}
              >
                <div
                  className={cn(
                    'w-full rounded-t transition-all duration-300 min-h-[2px]',
                    minutes > 0
                      ? 'bg-gradient-to-t from-cyan-600 to-cyan-400'
                      : 'bg-muted/50',
                  )}
                  style={{ height: `${height}%` }}
                />
              </div>
            );
          })}
        </div>
        {/* 时间轴标签 */}
        <div className="flex justify-between px-1 mt-1">
          <span className="text-[10px] text-muted-foreground/50">0时</span>
          <span className="text-[10px] text-muted-foreground/50">6时</span>
          <span className="text-[10px] text-muted-foreground/50">12时</span>
          <span className="text-[10px] text-muted-foreground/50">18时</span>
          <span className="text-[10px] text-muted-foreground/50">23时</span>
        </div>
      </div>
    </div>
  );
}

// ═════ 游戏库 Tab（链接到对比页） ═════

function LibraryTabContent({ friend }: { friend: FriendRecord }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <Layers className="w-10 h-10 text-muted-foreground/40 mb-3" />
      <p className="text-sm text-muted-foreground mb-4">
        查看与 {friend.name} 的游戏库对比
      </p>
      <a
        href={friend.profileUrl ? `${friend.profileUrl}/games/?tab=all` : '#'}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium',
          'bg-primary/10 text-primary border border-primary/20',
          'hover:bg-primary/20 transition-colors',
        )}
      >
        <ExternalLink className="w-4 h-4" />
        前往 Steam 游戏库
      </a>
    </div>
  );
}

// ═════ KPI 卡片 ═════

function KPICard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border/50">
      <div className="flex-shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-medium text-foreground truncate">{value}</p>
      </div>
    </div>
  );
}

export default FriendDetailModal;
