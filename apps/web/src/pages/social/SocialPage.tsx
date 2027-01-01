import { useState, useMemo, useCallback } from 'react';
import { useFriendMonitorStore, useFriendsStore, useSettingsStore } from '../../store';
import { SyncEngine } from '../../services/sync/SyncEngine';
import type { FriendRecord } from '../../db/types';
import {
  Users, Search, ExternalLink,
  CheckCircle2, Clock, RefreshCw, AlertCircle,
  Globe, Gamepad2, ArrowUpDown, Filter, User, UserPlus, LayoutGrid, List, Star, Copy, Trophy,
  Shield, ShieldAlert, ArrowLeftRight, Activity, BarChart3,
  ChevronDown, ChevronRight, Download, Heart, Info,
} from 'lucide-react';
import { AchievementTab } from './AchievementTab';
import FriendCompareTab from './FriendCompareTab';
import FriendActivityTimeline from './FriendActivityTimeline';
import FriendStatsCompare from './FriendStatsCompare';
import FriendRankingTab from './FriendRankingTab';
import FriendDetailModal from './FriendDetailModal';
import {
  type SortField, type SortOrder, type StatusFilter, type ViewMode,
  getStatusText, getStatusColor, getStatusTagColor, formatLastOnline,
  getFriendDays, getDaysColor, getCountryName, getFlagSvg,
  copyToClipboard, exportToCSV, exportToJSON, downloadFile, categorizeFriends,
  FRIEND_CATEGORY_CONFIG, getVacBanStatus, getVacBanText, getVacBanColor,
} from './friend-utils';
import type { FriendCategoryKey } from './friend-utils';
import { cn } from '../../lib/utils';

// ═════ 好友卡片组件（卡片视图） ═════

function FriendCardCompact({ friend, onSelect }: { friend: FriendRecord; onSelect?: (f: FriendRecord) => void }) {
  const statusText = getStatusText(friend);
  const statusColor = getStatusColor(friend);
  const countryName = getCountryName(friend.countryCode);
  const flagSvg = getFlagSvg(friend.countryCode);
  const friendDays = getFriendDays(friend.friendSince);
  const vacStatus = getVacBanStatus(friend);
  const showNewBadge = friendDays.days > 0 && friendDays.days < 30;

  return (
    <div
      className="card-hover flex flex-col rounded-xl border border-border bg-card p-3 transition-all hover:border-primary/30 cursor-pointer relative"
      onClick={() => onSelect?.(friend)}
    >
      {/* 新好友徽章 */}
      {showNewBadge && (
        <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-400">
          <Heart size={8} className="fill-rose-400" /> NEW
        </span>
      )}

      <div className="relative mb-3">
        <img
          src={friend.avatar || 'https://avatars.akamai.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb.jpg'}
          alt={friend.name}
          className="h-16 w-16 rounded-lg object-cover mx-auto"
        />
        <div className={cn('absolute bottom-0 right-2 h-4 w-4 rounded-full border-2 border-card', statusColor)} />
      </div>

      {/* 昵称 + 等级 + 状态 */}
      <div className="text-center mb-2 min-h-[2.5rem]">
        <p className="truncate font-semibold text-sm" title={friend.name}>{friend.name}</p>
        <div className="flex items-center justify-center gap-1 mt-1 flex-wrap">
          {friend.level != null && friend.level > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-500">
              <Star size={9} className="fill-amber-500" />Lv.{friend.level}
            </span>
          )}
          {vacStatus !== 'none' && (
            <span className={cn('inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold', getVacBanColor(vacStatus))} title={getVacBanText(vacStatus, friend.vacCount)}>
              <ShieldAlert size={9} />封禁
            </span>
          )}
        </div>
      </div>

      {/* 状态标签 */}
      <div className="text-center mb-2">
        <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium', getStatusTagColor(friend))}>
          {statusText}
        </span>
      </div>

      {/* 游戏信息 */}
      {friend.gameName && (
        <div className="flex items-center justify-center gap-1 text-xs text-blue-400 mb-2">
          <Gamepad2 size={11} />
          <span className="truncate" title={friend.gameName}>{friend.gameName}</span>
        </div>
      )}

      {/* 详细信息 */}
      <div className="mt-auto space-y-1 text-xs text-muted-foreground">
        {countryName && (
          <div className="flex items-center justify-center gap-1">
            {flagSvg ? <span dangerouslySetInnerHTML={{ __html: flagSvg }} /> : <Globe size={11} />}
            <span>{countryName}</span>
          </div>
        )}
        {friend.friendSince && (
          <div className={cn('flex items-center justify-center gap-1', getDaysColor(friendDays.days))}>
            <Clock size={11} />
            <span>好友 {friendDays.text}</span>
          </div>
        )}
      </div>

      {/* 操作按钮 */}
      <div className="mt-2 flex items-center justify-center gap-1">
        <button
          onClick={(e) => { e.stopPropagation(); onSelect?.(friend); }}
          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-cyan-500/10 hover:text-cyan-400"
          title="好友详情"
        >
          <Info size={14} />
        </button>
        {friend.profileUrl && (
          <a
            href={friend.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            title="查看 Steam 资料"
          >
            <ExternalLink size={14} />
          </a>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); copyToClipboard(friend.steamid); }}
          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          title="复制 Steam ID"
        >
          <Copy size={14} />
        </button>
      </div>
    </div>
  );
}

// ═════ 好友列表行组件（列表视图） ═════

function FriendListRow({ friend, onSelect }: { friend: FriendRecord; onSelect?: (f: FriendRecord) => void }) {
  const statusText = getStatusText(friend);
  const statusColor = getStatusColor(friend);
  const countryName = getCountryName(friend.countryCode);
  const flagSvg = getFlagSvg(friend.countryCode);
  const friendDays = getFriendDays(friend.friendSince);
  const vacStatus = getVacBanStatus(friend);
  const vacText = getVacBanText(vacStatus, friend.vacCount);
  const isNew = friendDays.days > 0 && friendDays.days < 30;

  return (
    <div
      className="card-hover flex items-center gap-4 rounded-lg border border-border bg-card p-3 transition-all hover:border-primary/30 cursor-pointer"
      onClick={() => onSelect?.(friend)}
    >
      {/* 头像 + 状态指示器 */}
      <div className="relative shrink-0">
        <img
          src={friend.avatar || 'https://avatars.akamai.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb.jpg'}
          alt={friend.name}
          className="h-10 w-10 rounded-lg object-cover"
          style={{ border: `1.5px solid ${friend.personaState === 1 ? '#22c55e' : '#374151'}` }}
        />
        <div className={cn('absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card', statusColor)} />
        {isNew && (
          <span className="absolute -top-1 -left-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[8px] font-bold text-white">N</span>
        )}
      </div>

      {/* 昵称列 */}
      <div className="w-32 shrink-0">
        <p className="truncate font-medium text-sm" title={friend.name}>{friend.name}</p>
        <p className="truncate text-xs text-muted-foreground font-mono">{friend.steamid}</p>
      </div>

      {/* 状态列 */}
      <div className="w-20 shrink-0">
        <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium', getStatusTagColor(friend))}>
          {statusText}
        </span>
        {friend.gameName && (
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-blue-400" title={friend.gameName}><Gamepad2 size={10} /> {friend.gameName}</p>
        )}
      </div>

      {/* 等级列 */}
      <div className="w-14 shrink-0 text-center">
        {friend.level != null && friend.level > 0 ? (
          <span className="inline-flex items-center gap-0.5 text-sm font-bold text-amber-500">
            <Star size={11} className="fill-amber-500" />{friend.level}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>

      {/* 国家列 */}
      <div className="w-24 shrink-0">
        {countryName ? (
          <span className="flex items-center gap-1.5 text-xs">
            {flagSvg ? <span dangerouslySetInnerHTML={{ __html: flagSvg }} /> : <Globe size={11} className="text-muted-foreground" />}
            <span className="text-muted-foreground">{countryName}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>

      {/* VAC 列 */}
      <div className="w-24 shrink-0">
        {vacStatus === 'none' ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-green-500">
            <Shield size={11} />无封禁
          </span>
        ) : (
          <span className={cn('inline-flex items-center gap-1 text-xs font-medium', getVacBanColor(vacStatus))} title={vacText}>
            <ShieldAlert size={11} />{vacText}
          </span>
        )}
      </div>

      {/* 好友时间列 */}
      <div className="w-20 shrink-0">
        {friend.friendSince ? (
          <span className={cn('text-xs', getDaysColor(friendDays.days))} title={`好友 ${friendDays.days} 天`}>
            {friendDays.text}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>

      {/* 最后在线列 */}
      <div className="w-24 shrink-0">
        {friend.lastLogoff ? (
          <span className="text-xs text-muted-foreground" title={new Date(friend.lastLogoff * 1000).toLocaleString('zh-CN')}>
            {formatLastOnline(friend.lastLogoff)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>

      {/* 操作列 */}
      <div className="ml-auto flex items-center gap-1">
        <button
          onClick={(e) => { e.stopPropagation(); onSelect?.(friend); }}
          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-cyan-500/10 hover:text-cyan-400"
          title="好友详情"
        >
          <Info size={14} />
        </button>
        {friend.profileUrl && (
          <a
            href={friend.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            title="查看 Steam 资料"
          >
            <ExternalLink size={14} />
          </a>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); copyToClipboard(friend.steamid); }}
          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          title="复制 Steam ID"
        >
          <Copy size={14} />
        </button>
      </div>
    </div>
  );
}

// ═════ 好友列表主组件 ═════

type ListLayout = 'flat' | 'category';

const PAGE_SIZE = 60;

function FriendsList() {
  const { friends: friendsFromStore, hydrated: friendsHydrated, lastSyncTime } = useFriendsStore();
  const { settings } = useSettingsStore();
  const monitorEnabled = useFriendMonitorStore(s => s.enabled);
  const monitorPolling = useFriendMonitorStore(s => s.polling);
  const monitorCount = useFriendMonitorStore(s => s.currentlyPlayingCount);
  const monitorToday = useFriendMonitorStore(s => s.todayEventCount);
  const triggerMonitorPoll = useFriendMonitorStore(s => s.triggerPoll);
  const enableMonitor = useFriendMonitorStore(s => s.enableMonitor);
  const disableMonitor = useFriendMonitorStore(s => s.disableMonitor);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortField, setSortField] = useState<SortField>('friendSince');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [listLayout, setListLayout] = useState<ListLayout>('category');
  const [syncing, setSyncing] = useState(false);
  const [syncingLevels, setSyncingLevels] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<FriendRecord | null>(null);
  const [page, setPage] = useState(1);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(['playing', 'online', 'offline', 'new_friends', 'banned']));

  // 同步好友数据
  const handleSyncFriends = useCallback(async () => {
    const { steamId, apiKey } = settings.steam;
    if (!steamId || !apiKey) {
      setSyncMessage({ type: 'error', text: '请先在数据同步页面配置 Steam ID 和 API Key' });
      return;
    }
    setSyncing(true);
    setSyncMessage(null);
    try {
      const result = await SyncEngine.syncFriendsOnly(steamId, apiKey, (msg) => {
        setSyncMessage({ type: 'success', text: msg });
      });
      if (result.success) {
        setSyncMessage({ type: 'success', text: `好友同步完成：共 ${result.count} 位好友` });
      } else {
        setSyncMessage({ type: 'error', text: result.error || '好友同步失败' });
      }
    } catch (err) {
      setSyncMessage({ type: 'error', text: err instanceof Error ? err.message : '好友同步失败' });
    } finally {
      setSyncing(false);
    }
  }, [settings]);

  // 同步好友等级
  const handleSyncLevels = useCallback(async () => {
    const { apiKey } = settings.steam;
    if (!apiKey) {
      setSyncMessage({ type: 'error', text: '请先在数据同步页面配置 API Key' });
      return;
    }
    if (friendsFromStore.length === 0) {
      setSyncMessage({ type: 'error', text: '请先同步好友列表' });
      return;
    }
    setSyncingLevels(true);
    setSyncMessage(null);
    try {
      const result = await SyncEngine.syncFriendLevels(apiKey, (msg) => {
        setSyncMessage({ type: 'success', text: msg });
      });
      if (result.success) {
        setSyncMessage({ type: 'success', text: `等级获取完成：${result.count} 位好友有等级数据` });
      } else {
        setSyncMessage({ type: 'error', text: result.error || '等级获取失败' });
      }
    } catch (err) {
      setSyncMessage({ type: 'error', text: err instanceof Error ? err.message : '等级获取失败' });
    } finally {
      setSyncingLevels(false);
    }
  }, [settings, friendsFromStore]);

  // 导出 CSV
  const handleExportCSV = useCallback(() => {
    const csv = exportToCSV(friendsFromStore);
    downloadFile(csv, `steam-friends-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
  }, [friendsFromStore]);

  // 导出 JSON
  const handleExportJSON = useCallback(() => {
    const json = exportToJSON(friendsFromStore);
    downloadFile(json, `steam-friends-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  }, [friendsFromStore]);

  // 统计数据
  const stats = useMemo(() => {
    const total = friendsFromStore.length;
    const online = friendsFromStore.filter(f => f.personaState && f.personaState >= 1 && f.personaState <= 6).length;
    const playing = friendsFromStore.filter(f => !!f.gameName).length;
    const countries = new Set(friendsFromStore.filter(f => f.countryCode).map(f => f.countryCode!.toUpperCase()));
    const withLevel = friendsFromStore.filter(f => f.level && f.level > 0).length;
    const banned = friendsFromStore.filter(f => f.vacBanned || f.communityBanned).length;
    return { total, online, playing, countryCount: countries.size, withLevel, banned };
  }, [friendsFromStore]);

  // 筛选 + 排序
  const filteredFriends = useMemo(() => {
    if (!friendsHydrated) return [];
    let result = [...friendsFromStore];

    if (searchQuery.trim()) {
      const lower = searchQuery.trim().toLowerCase();
      result = result.filter(f =>
        f.name.toLowerCase().includes(lower) ||
        f.steamid.includes(lower) ||
        (f.countryCode && getCountryName(f.countryCode).includes(searchQuery))
      );
    }

    if (statusFilter === 'online') {
      result = result.filter(f => f.personaState && f.personaState >= 1 && f.personaState <= 6);
    } else if (statusFilter === 'offline') {
      result = result.filter(f => !f.personaState || f.personaState === 0);
    } else if (statusFilter === 'playing') {
      result = result.filter(f => !!f.gameName);
    }

    result.sort((a, b) => {
      let valA: number | string, valB: number | string;
      switch (sortField) {
        case 'name':
          valA = a.name.toLowerCase(); valB = b.name.toLowerCase();
          return sortOrder === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'friendSince':
          valA = a.friendSince || 0; valB = b.friendSince || 0; break;
        case 'personaState':
          valA = a.personaState || 0; valB = b.personaState || 0; break;
        case 'level':
          valA = a.level || 0; valB = b.level || 0; break;
        default:
          valA = 0; valB = 0;
      }
      return sortOrder === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
    });

    return result;
  }, [friendsFromStore, friendsHydrated, searchQuery, statusFilter, sortField, sortOrder]);

  // 分类视图数据
  const categoryMap = useMemo(() => {
    if (!friendsHydrated) return new Map<string, FriendRecord[]>();
    let source = friendsFromStore;
    if (searchQuery.trim()) {
      const lower = searchQuery.trim().toLowerCase();
      source = source.filter(f =>
        f.name.toLowerCase().includes(lower) ||
        f.steamid.includes(lower) ||
        (f.countryCode && getCountryName(f.countryCode).includes(searchQuery))
      );
    }
    return categorizeFriends(source);
  }, [friendsFromStore, friendsHydrated, searchQuery]);

  // 分页（扁平视图用）
  const pagedFriends = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredFriends.slice(start, start + PAGE_SIZE);
  }, [filteredFriends, page]);
  const totalPages = Math.ceil(filteredFriends.length / PAGE_SIZE);

  // 搜索变更时重置分页
  useMemo(() => { setPage(1); }, [searchQuery, statusFilter]);

  // 分类折叠切换
  const toggleCategory = useCallback((key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  // 点击好友
  const handleSelectFriend = useCallback((friend: FriendRecord) => {
    setSelectedFriend(friend);
  }, []);

  return (
    <div className="space-y-4">
      {/* 好友详情弹窗 */}
      {selectedFriend && (
        <FriendDetailModal
          friend={selectedFriend}
          open={!!selectedFriend}
          onClose={() => setSelectedFriend(null)}
        />
      )}

      {/* 同步消息 */}
      {syncMessage && (
        <div className={cn(
          'flex items-center gap-2 rounded-lg p-3 text-sm',
          syncMessage.type === 'success' ? 'bg-green-500/10 text-green-600' : 'bg-red-500/10 text-red-600',
        )}>
          {syncMessage.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{syncMessage.text}</span>
        </div>
      )}

      {/* 动态监控状态横幅（参考 steam-friend-manager 1.0.15 状态显示） */}
      <div className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm',
        monitorEnabled
          ? 'border-cyan-500/20 bg-gradient-to-r from-cyan-500/5 to-violet-500/5'
          : 'border-border bg-muted/20',
      )}>
        <div className="flex items-center gap-3 min-w-0">
          <span className={cn(
            'relative inline-flex h-2.5 w-2.5 shrink-0 rounded-full',
            monitorEnabled
              ? (monitorPolling ? 'bg-cyan-400 animate-pulse' : 'bg-green-400')
              : 'bg-slate-500',
          )}>
            {monitorEnabled && (
              <span className="absolute inset-0 animate-ping rounded-full bg-cyan-400 opacity-75" />
            )}
          </span>
          <Activity size={16} className={cn('shrink-0', monitorEnabled ? 'text-cyan-400' : 'text-muted-foreground')} />
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {monitorEnabled
                ? (monitorPolling ? '正在轮询好友状态...' : '动态监控已启用')
                : '动态监控未启用'}
            </p>
            {monitorEnabled && (
              <p className="text-xs text-muted-foreground">
                当前 {monitorCount} 位好友在线游戏 · 今日 {monitorToday} 个事件
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {monitorEnabled ? (
            <>
              <button
                onClick={() => triggerMonitorPoll().catch(() => {})}
                disabled={monitorPolling}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-400 hover:bg-cyan-500/20 disabled:opacity-50 transition-colors"
                title="手动触发一次轮询"
              >
                <RefreshCw size={12} className={monitorPolling ? 'animate-spin' : ''} />
                立即轮询
              </button>
              <button
                onClick={() => disableMonitor()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent transition-colors"
                title="停用监控"
              >
                停用
              </button>
            </>
          ) : (
            <button
              onClick={() => enableMonitor().catch(() => {})}
              disabled={friendsFromStore.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-400 hover:bg-cyan-500/30 disabled:opacity-50 transition-colors"
              title="启用监控以追踪好友游玩动态"
            >
              <Activity size={12} />
              启用监控
            </button>
          )}
        </div>
      </div>

      {/* KPI 统计卡片 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
        {[
          { label: '好友总数', value: stats.total, icon: Users, color: 'text-primary', bg: 'bg-primary/10' },
          { label: '在线', value: stats.online, icon: User, color: 'text-green-500', bg: 'bg-green-500/10' },
          { label: '游戏中', value: stats.playing, icon: Gamepad2, color: 'text-blue-500', bg: 'bg-blue-500/10' },
          { label: '国家/地区', value: stats.countryCount, icon: Globe, color: 'text-orange-500', bg: 'bg-orange-500/10' },
          { label: '有等级', value: stats.withLevel, icon: Star, color: 'text-yellow-500', bg: 'bg-yellow-500/10' },
          { label: '被封禁', value: stats.banned, icon: Shield, color: 'text-red-500', bg: 'bg-red-500/10' },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="card-hover flex items-center gap-3 rounded-xl border border-border bg-card p-3">
            <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', bg)}>
              <Icon size={18} className={color} />
            </div>
            <div>
              <p className={cn('text-lg font-bold', color)}>{value}</p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* 同步控制栏 */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium">好友列表</p>
          <p className="text-sm text-muted-foreground">
            {friendsFromStore.length > 0 ? `共 ${friendsFromStore.length} 位好友` : '暂无好友数据'}
            {lastSyncTime && <span className="ml-2">· 上次同步：{new Date(lastSyncTime).toLocaleString('zh-CN')}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleSyncFriends} disabled={syncing} className={cn('flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors', syncing ? 'bg-muted text-muted-foreground cursor-not-allowed' : 'bg-primary text-primary-foreground hover:bg-primary/90')}>
            <RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />{syncing ? '同步中...' : '同步好友'}
          </button>
          <button onClick={handleSyncLevels} disabled={syncingLevels || friendsFromStore.length === 0} className={cn('flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors', syncingLevels || friendsFromStore.length === 0 ? 'bg-muted text-muted-foreground cursor-not-allowed' : 'bg-yellow-500 text-white hover:bg-yellow-600')}>
            <Star className={cn('h-4 w-4', syncingLevels && 'animate-spin')} />{syncingLevels ? '获取中...' : '获取等级'}
          </button>
          <button onClick={handleExportCSV} disabled={friendsFromStore.length === 0} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed">
            <Download size={14} />CSV
          </button>
          <button onClick={handleExportJSON} disabled={friendsFromStore.length === 0} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed">
            <Download size={14} />JSON
          </button>
        </div>
      </div>

      {/* 搜索和筛选栏 */}
      {friendsFromStore.length > 0 && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="搜索昵称、Steam ID 或国家..." className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 状态筛选 */}
            <div className="flex items-center gap-1">
              <Filter size={14} className="text-muted-foreground" />
              {(['all', 'online', 'offline', 'playing'] as StatusFilter[]).map((f) => (
                <button key={f} onClick={() => setStatusFilter(f)} className={cn('rounded-lg px-3 py-1.5 text-xs font-medium transition-colors', statusFilter === f ? 'bg-primary text-primary-foreground' : 'border border-border hover:bg-accent')}>
                  {f === 'all' ? '全部' : f === 'online' ? '在线' : f === 'offline' ? '离线' : '游戏中'}
                </button>
              ))}
            </div>

            {/* 排序 */}
            <div className="flex items-center gap-1">
              <ArrowUpDown size={14} className="text-muted-foreground" />
              <select value={sortField} onChange={(e) => setSortField(e.target.value as SortField)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs">
                <option value="friendSince">按好友时间</option>
                <option value="personaState">按在线状态</option>
                <option value="name">按昵称</option>
                <option value="level">按等级</option>
              </select>
              <button onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')} className="rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-accent">
                {sortOrder === 'asc' ? '升序' : '降序'}
              </button>
            </div>

            {/* 布局切换 */}
            <div className="flex items-center gap-1">
              <button onClick={() => setListLayout('category')} className={cn('rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors', listLayout === 'category' ? 'bg-primary text-primary-foreground' : 'border border-border hover:bg-accent')} title="分类视图">
                分组
              </button>
              <button onClick={() => setListLayout('flat')} className={cn('rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors', listLayout === 'flat' ? 'bg-primary text-primary-foreground' : 'border border-border hover:bg-accent')} title="扁平视图">
                全部
              </button>
            </div>

            {/* 视图切换 */}
            <div className="ml-auto flex items-center gap-1 rounded-lg border border-border p-0.5">
              <button onClick={() => setViewMode('card')} className={cn('rounded-md p-1.5 transition-colors', viewMode === 'card' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')} title="卡片视图"><LayoutGrid size={16} /></button>
              <button onClick={() => setViewMode('list')} className={cn('rounded-md p-1.5 transition-colors', viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')} title="列表视图"><List size={16} /></button>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            {listLayout === 'category'
              ? `共 ${friendsFromStore.length} 位好友 · ${categoryMap.size} 个分组`
              : `显示 ${filteredFriends.length} / ${friendsFromStore.length} 位好友`}
          </p>
        </div>
      )}

      {/* 好友列表 - 空状态 */}
      {friendsFromStore.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border p-8 text-center">
          <Users className="mb-4 h-12 w-12 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-semibold">暂无好友数据</h3>
          <p className="mb-4 text-sm text-muted-foreground">点击上方「同步好友」按钮获取您的 Steam 好友列表</p>
          <button onClick={handleSyncFriends} disabled={syncing} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
            <RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />{syncing ? '同步中...' : '立即同步'}
          </button>
        </div>
      ) : filteredFriends.length === 0 && listLayout === 'flat' ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border p-8 text-center">
          <Search className="mb-4 h-12 w-12 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-semibold">没有匹配的好友</h3>
          <p className="text-sm text-muted-foreground">尝试调整搜索条件或筛选器</p>
        </div>
      ) : listLayout === 'category' ? (
        /* ═══ 分类视图 ═══ */
        <div className="space-y-3">
          {Array.from(categoryMap.entries()).map(([categoryKey, friends]) => {
            const config = FRIEND_CATEGORY_CONFIG[categoryKey as FriendCategoryKey];
            if (!config || friends.length === 0) return null;
            const isExpanded = expandedCategories.has(categoryKey);
            const IconMap: Record<string, any> = {
              Gamepad2, User, UserX: User, UserPlus, ShieldAlert,
            };
            const Icon = IconMap[config.icon] ?? Users;

            return (
              <div key={categoryKey} className="rounded-xl border border-border bg-card overflow-hidden">
                {/* 分类头（参考 nice-today-2.0 风格） */}
                <button
                  onClick={() => toggleCategory(categoryKey)}
                  className={cn(
                    'group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03]',
                    `border-l-4 ${config.borderColor}`,
                  )}
                >
                  {isExpanded
                    ? <ChevronDown size={16} className="text-muted-foreground flex-shrink-0 transition-transform" />
                    : <ChevronRight size={16} className="text-muted-foreground flex-shrink-0 transition-transform" />}
                  <Icon size={16} className={cn('flex-shrink-0', config.color)} />
                  <span className="text-sm font-bold" style={{ color: config.color }}>{config.label}</span>
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {friends.length}
                  </span>
                </button>

                {/* 分类内容 */}
                {isExpanded && (
                  <div className="px-3 pb-3 pt-1">
                    {viewMode === 'card' ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                        {friends.map(friend => (
                          <FriendCardCompact key={friend.steamid} friend={friend} onSelect={handleSelectFriend} />
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center gap-4 rounded-lg bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
                          <div className="w-10 shrink-0" />
                          <div className="w-32 shrink-0">昵称</div>
                          <div className="w-20 shrink-0">状态</div>
                          <div className="w-14 shrink-0 text-center">等级</div>
                          <div className="w-24 shrink-0">国家/地区</div>
                          <div className="w-24 shrink-0">VAC</div>
                          <div className="w-20 shrink-0">好友时间</div>
                          <div className="w-24 shrink-0">最后在线</div>
                          <div className="ml-auto">操作</div>
                        </div>
                        {friends.map(friend => (
                          <FriendListRow key={friend.steamid} friend={friend} onSelect={handleSelectFriend} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'card' ? (
        /* ═══ 扁平卡片视图 + 分页 ═══ */
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pagedFriends.map((friend) => (
              <FriendCardCompact key={friend.steamid} friend={friend} onSelect={handleSelectFriend} />
            ))}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50">上一页</button>
              <span className="text-xs text-muted-foreground">{page} / {totalPages}</span>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50">下一页</button>
            </div>
          )}
        </>
      ) : (
        /* ═══ 扁平列表视图 + 分页 ═══ */
        <>
          <div className="space-y-1">
            <div className="flex items-center gap-4 rounded-lg bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
              <div className="w-10 shrink-0" />
              <div className="w-32 shrink-0">昵称</div>
              <div className="w-20 shrink-0">状态</div>
              <div className="w-14 shrink-0 text-center">等级</div>
              <div className="w-24 shrink-0">国家/地区</div>
              <div className="w-20 shrink-0">VAC</div>
              <div className="w-20 shrink-0">好友时间</div>
              <div className="w-24 shrink-0">最后在线</div>
              <div className="ml-auto">操作</div>
            </div>
            {pagedFriends.map((friend) => (
              <FriendListRow key={friend.steamid} friend={friend} onSelect={handleSelectFriend} />
            ))}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50">上一页</button>
              <span className="text-xs text-muted-foreground">{page} / {totalPages}</span>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50">下一页</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ═════ 主页面 ═════

export default function SocialPage() {
  const [activeTab, setActiveTab] = useState<'friends' | 'achievements' | 'compare' | 'activity' | 'stats' | 'ranking'>('friends');

  const tabs = [
    { key: 'friends' as const, label: '好友', icon: Users },
    { key: 'achievements' as const, label: '游戏成就', icon: Trophy },
    { key: 'compare' as const, label: '好友对比', icon: ArrowLeftRight },
    { key: 'activity' as const, label: '动态监控', icon: Activity },
    { key: 'stats' as const, label: '游玩统计', icon: BarChart3 },
    { key: 'ranking' as const, label: '排行榜', icon: Trophy },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">社交扩展</h1>
        <p className="mt-1 text-sm text-muted-foreground">管理好友列表、好友对比、动态监控与游玩统计</p>
      </div>

      <div className="flex flex-wrap rounded-xl border border-border bg-card p-1 gap-1">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors min-w-0',
              activeTab === key ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
              tabs.length > 5 && 'flex-1 sm:flex-none',
            )}
          >
            <Icon size={16} className="flex-shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>
      {activeTab === 'friends' && <FriendsList />}
      {activeTab === 'achievements' && <AchievementTab />}
      {activeTab === 'compare' && <FriendCompareTab />}
      {activeTab === 'activity' && <FriendActivityTimeline />}
      {activeTab === 'stats' && <FriendStatsCompare />}
      {activeTab === 'ranking' && <FriendRankingTab />}
    </div>
  );
}
