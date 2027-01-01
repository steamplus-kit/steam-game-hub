/**
 * FriendRankingTab — 好友社交排行榜
 *
 * 参考 steam-friend-manager 1.0.17 社交仪表盘：
 *   - 好友的好友总数排行
 *   - 好友游戏总数排行
 *   - 最近好友游戏时长排行（近 2 周）
 *
 * 数据由 services/rankingService 提供，含 1 小时本地缓存。
 *
 * 视觉风格：
 *   - 数量类排行：紧凑行（参考 sfd-dash-owned-row）
 *   - 时长类排行：大卡片（参考 sfd-dash-rank）— Top3 居左胶囊图 + Top3 游戏列表
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users, Gamepad2, Clock, RefreshCw, Crown, AlertCircle, Package, TrendingUp,
  ExternalLink, Info, X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Progress } from '../../components/ui/progress';
import { useFriendsStore, useSettingsStore } from '../../store';
import {
  loadFriendsRanking,
  clearRankingCache,
  getCachedRanking,
  hydrateRankingCache,
  isRankingHydrated,
  subscribeRanking,
  type FriendRankingData,
  type RankingProgress,
  type RecentPlaytimeEntry,
} from '../../services/rankingService';

// ═════ 工具 ═════

function formatHours(minutes: number): string {
  if (!minutes || minutes <= 0) return '0h';
  const h = minutes / 60;
  if (h < 1) return `${Math.round(minutes)}m`;
  if (h < 10) return `${h.toFixed(1)}h`;
  return `${Math.round(h)}h`;
}

function formatGeneratedAt(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

const DEFAULT_AVATAR = 'https://avatars.akamai.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb.jpg';

const STEAM_PROFILE_BASE = 'https://steamcommunity.com/profiles/';

// ═════ 排名序号样式（参考 sfd-dash-rank-no） ═════

function RankBadge({ rank, size = 'sm' }: { rank: number; size?: 'sm' | 'md' }) {
  const cls = rank === 0
    ? 'bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-[0_2px_8px_rgba(245,158,11,0.4)]'
    : rank === 1
      ? 'bg-gradient-to-br from-slate-300 to-slate-500 text-slate-900 shadow-[0_2px_8px_rgba(148,163,184,0.35)]'
      : rank === 2
        ? 'bg-gradient-to-br from-orange-400 to-orange-700 text-white shadow-[0_2px_8px_rgba(217,119,6,0.35)]'
        : 'bg-secondary text-muted-foreground';
  const dim = size === 'md' ? 'h-7 w-7 text-xs' : 'h-6 w-6 text-[10px]';
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md font-extrabold tabular-nums',
        dim, cls,
      )}
    >
      {rank + 1}
    </div>
  );
}

// ═════ 紧凑行（数量类排行） ═════

function CompactRankRow({
  rank,
  avatar,
  name,
  profileUrl,
  bar,
  valueLabel,
  hint,
}: {
  rank: number;
  avatar: string;
  name: string;
  profileUrl?: string;
  bar: number;
  valueLabel: React.ReactNode;
  hint?: string;
}) {
  const isTop3 = rank < 3;
  const widthPct = Math.max(3, Math.min(100, bar));

  const openProfile = () => {
    if (profileUrl) window.open(profileUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      role={profileUrl ? 'button' : undefined}
      onClick={openProfile}
      onKeyDown={(e) => { if (e.key === 'Enter') openProfile(); }}
      tabIndex={profileUrl ? 0 : undefined}
      className={cn(
        'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-all',
        profileUrl && 'cursor-pointer hover:bg-foreground/[0.04]',
        isTop3 && 'bg-gradient-to-r from-primary/[0.04] to-transparent',
      )}
    >
      <RankBadge rank={rank} />
      <img
        src={avatar || DEFAULT_AVATAR}
        alt={name}
        loading="lazy"
        className="h-8 w-8 shrink-0 rounded-md object-cover ring-1 ring-foreground/5"
        onError={(e) => { (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR; }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium text-foreground/90" title={name}>{name}</span>
          <span className={cn(
            'shrink-0 text-sm font-bold tabular-nums',
            isTop3 ? 'text-amber-500' : 'text-foreground/80',
          )}>
            {valueLabel}
          </span>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-foreground/[0.05]">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-500',
              isTop3
                ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                : 'bg-gradient-to-r from-cyan-400 to-blue-500',
            )}
            style={{ width: `${widthPct}%` }}
          />
        </div>
        {hint && <div className="mt-0.5 text-[10px] text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}

// ═════ 大卡片（时长类排行） ═════

function CapsuleImg({ appId, alt }: { appId: number; alt: string }) {
  const fallback = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_184x69.jpg`;
  return (
    <div className="hidden h-[42px] w-[110px] shrink-0 overflow-hidden rounded-md bg-[#1b2838] ring-1 ring-foreground/10 sm:block">
      <img
        src={fallback}
        alt={alt}
        loading="lazy"
        className="h-full w-full object-cover"
        onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0.3'; }}
      />
    </div>
  );
}

function BigRankCard({
  rank,
  entry,
  max,
}: {
  rank: number;
  entry: RecentPlaytimeEntry;
  max: number;
}) {
  const widthPct = Math.max(2, Math.round((entry.total2WeeksMinutes / Math.max(max, 1)) * 100));
  const isTop3 = rank < 3;

  return (
    <div
      className={cn(
        'group flex items-center gap-3 rounded-xl border p-3 transition-all',
        isTop3
          ? 'border-amber-500/30 bg-gradient-to-r from-amber-500/[0.04] to-transparent'
          : 'border-border/50 bg-card/40 hover:border-foreground/10',
      )}
    >
      <RankBadge rank={rank} size="md" />
      <img
        src={entry.avatar || DEFAULT_AVATAR}
        alt={entry.name}
        loading="lazy"
        className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-foreground/10"
        onError={(e) => { (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR; }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground" title={entry.name}>{entry.name}</span>
            {entry.profileUrl && (
              <a
                href={entry.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 text-muted-foreground transition-colors hover:text-primary"
                title="打开 Steam 资料"
              >
                <ExternalLink size={11} />
              </a>
            )}
          </div>
          <span className="shrink-0 text-sm font-bold text-amber-500 tabular-nums">
            {formatHours(entry.total2WeeksMinutes)}
          </span>
        </div>
        {entry.topGames.length > 0 && (
          <div className="mt-1 space-y-0.5">
            {entry.topGames.map((g) => (
              <div key={g.appid} className="flex items-center justify-between gap-2 text-[11px] leading-snug text-muted-foreground">
                <span className="truncate" title={g.name}>· {g.name}</span>
                <span className="shrink-0 font-semibold text-foreground/70 tabular-nums">{formatHours(g.playtime2Weeks)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-foreground/[0.05]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-500"
            style={{ width: `${widthPct}%` }}
          />
        </div>
        <div className="mt-0.5 text-right text-[10px] text-muted-foreground tabular-nums">
          为第 1 名的 {widthPct}%
        </div>
      </div>
      {entry.topGames[0] && <CapsuleImg appId={entry.topGames[0].appid} alt={entry.topGames[0].name} />}
    </div>
  );
}

// ═════ KPI 小卡片 ═════

function KpiCard({ icon: Icon, label, value, accent }: { icon: React.ComponentType<{ size?: number; className?: string }>; label: string; value: string | number; accent: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/50 bg-card/60 p-3">
      <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', accent)}>
        <Icon size={18} className="text-current" />
      </div>
      <div>
        <p className="text-lg font-bold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

// ═════ 错误/空状态 ═════

function EmptyState({ hint }: { hint: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/60 bg-card/30 px-6 py-12 text-center">
      <Info size={28} className="text-muted-foreground/40" />
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

function ApiKeyMissingState() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-6 text-center">
      <AlertCircle size={28} className="text-amber-500" />
      <p className="text-sm font-medium text-amber-600 dark:text-amber-400">尚未配置 Steam Web API Key</p>
      <p className="text-xs text-muted-foreground">前往「数据同步」页配置 API Key 后,即可拉取好友的社交排行数据</p>
    </div>
  );
}

// ═════ 视图类型 ═════

type RankingView = 'friends' | 'games' | 'recent';

// ═════ 主组件 ═════

export default function FriendRankingTab() {
  const { friends, hydrated } = useFriendsStore();
  const { settings } = useSettingsStore();
  const apiKey = settings.steam.apiKey;

  const [view, setView] = useState<RankingView>('recent');
  // 关键：初始化时同步读内存缓存，切回 tab 时直接显示数据，无 loading 闪烁
  const [data, setData] = useState<FriendRankingData | null>(() => getCachedRanking());
  const [cacheHydrated, setCacheHydrated] = useState<boolean>(() => isRankingHydrated());
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<RankingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const hasAutoLoadedRef = useRef(false);

  // 订阅内存缓存变更：组件间共享、强制刷新、清缓存等场景下数据会实时同步
  useEffect(() => {
    const unsub = subscribeRanking((newData) => {
      setData(newData);
    });
    return unsub;
  }, []);

  const load = useCallback(async (force: boolean) => {
    if (!apiKey) {
      setError('NO_API_KEY');
      return;
    }
    if (!friends.length) {
      setError('NO_FRIENDS');
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);
    setProgress(null);

    try {
      const result = await loadFriendsRanking(friends, apiKey, {
        force,
        signal: ctrl.signal,
        onProgress: (p) => setProgress(p),
      });
      if (!ctrl.signal.aborted) {
        setData(result);
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        const msg = err instanceof Error ? err.message : '加载失败';
        setError(msg);
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setLoading(false);
        setProgress(null);
      }
    }
  }, [apiKey, friends]);

  // 1) 首次挂载时,如果内存缓存还没从 IndexedDB 灌入,先异步 hydrate
  useEffect(() => {
    if (cacheHydrated) return;
    let cancelled = false;
    void hydrateRankingCache().then((d) => {
      if (cancelled) return;
      setCacheHydrated(true);
      if (d) setData(d);
    });
    return () => { cancelled = true; };
  }, [cacheHydrated]);

  // 2) 触发自动加载的条件:有数据 / 正在加载 → 跳过
  //    其余场景:首次进入 + (无缓存) + (有 API Key + 有好友) 才拉一次
  useEffect(() => {
    if (!hydrated) return;
    if (!cacheHydrated) return;
    if (hasAutoLoadedRef.current) return;
    if (!apiKey || !friends.length) return;
    // 内存或已 hydrate 出来的 IndexedDB 数据存在 → 不重复拉
    if (getCachedRanking()) return;
    hasAutoLoadedRef.current = true;
    // 推到下一个 tick 触发,避免 effect 同步 setState 触发级联渲染
    const timer = window.setTimeout(() => { void load(false); }, 0);
    return () => window.clearTimeout(timer);
  }, [hydrated, cacheHydrated, apiKey, friends.length, load]);

  // 卸载时取消
  useEffect(() => () => abortRef.current?.abort(), []);

  const hasApiKey = !!apiKey;
  const hasFriends = friends.length > 0;

  const viewConfig = useMemo(() => {
    switch (view) {
      case 'friends':
        return {
          label: '好友数量',
          icon: Users,
          accent: 'text-cyan-400',
          accentBg: 'bg-cyan-500/10',
          desc: '基于 ISteamUser/GetFriendList · 展示好友的好友总数',
        };
      case 'games':
        return {
          label: '好友游戏',
          icon: Package,
          accent: 'text-violet-400',
          accentBg: 'bg-violet-500/10',
          desc: '基于 IPlayerService/GetOwnedGames · 展示好友拥有的游戏总数',
        };
      case 'recent':
        return {
          label: '最近游玩',
          icon: TrendingUp,
          accent: 'text-amber-400',
          accentBg: 'bg-amber-500/10',
          desc: '基于 GetRecentlyPlayedGames · 近 2 周游玩时长排行',
        };
    }
  }, [view]);

  const stageProgress = useMemo(() => {
    if (!progress || progress.total === 0) return 0;
    // 三段式: friend(0-33) + owned(33-66) + recent(66-99) + merge(99-100)
    switch (progress.stage) {
      case 'friend': return Math.round((progress.done / progress.total) * 33);
      case 'owned': return 33 + Math.round((progress.done / progress.total) * 33);
      case 'recent': return 66 + Math.round((progress.done / progress.total) * 33);
      case 'merge': return 99;
      default: return 0;
    }
  }, [progress]);

  return (
    <div className="space-y-4">
      {/* 顶部控制栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Crown className="h-5 w-5 text-amber-400" />
          <h2 className="text-lg font-semibold">好友社交排行</h2>
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="ml-1 rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="说明"
            aria-label="说明"
          >
            <Info size={14} />
          </button>
          {data && (
            <span className="rounded-full bg-foreground/5 px-2 py-0.5 text-[10px] text-muted-foreground">
              更新于 {formatGeneratedAt(data.generatedAt)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 子视图切换 */}
          <div className="flex rounded-lg border border-border bg-muted p-0.5">
            {([
              { key: 'recent' as const, label: '最近游玩', icon: TrendingUp },
              { key: 'games' as const, label: '好友游戏', icon: Package },
              { key: 'friends' as const, label: '好友数量', icon: Users },
            ]).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.key}
                  onClick={() => setView(opt.key)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors',
                    view === opt.key
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon size={13} />
                  {opt.label}
                </button>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void load(true)}
            disabled={loading || !hasApiKey || !hasFriends}
            className="gap-1.5"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            强制刷新
          </Button>
        </div>
      </div>

      {/* 进度提示 */}
      {loading && progress && (
        <div className="rounded-lg border border-border/50 bg-card/40 p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
            <span>{progress.message}</span>
            <span className="tabular-nums">{stageProgress}%</span>
          </div>
          <Progress value={stageProgress} />
        </div>
      )}

      {/* 帮助说明 */}
      {showHelp && (
        <div className="relative rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 text-xs text-muted-foreground">
          <button
            onClick={() => setShowHelp(false)}
            className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
            aria-label="关闭说明"
          >
            <X size={12} />
          </button>
          <p className="mb-1.5 font-medium text-foreground/90">数据说明</p>
          <ul className="ml-4 list-disc space-y-0.5">
            <li>每个排行榜展示 Top 10，按对应指标降序排列</li>
            <li>私密档案（好友列表/游戏库不可见）的好友不会进入排行</li>
            <li>首次加载需要遍历所有好友，好友较多时可能耗时 10-30 秒</li>
            <li>数据会缓存在本地 1 小时，强制刷新可绕过缓存</li>
            <li>API 限流来自 Steam Web API（100k/天），高频刷新可能触发 429</li>
          </ul>
        </div>
      )}

      {/* 异常状态 */}
      {!hasApiKey && <ApiKeyMissingState />}
      {hasApiKey && !hasFriends && hydrated && (
        <EmptyState hint="暂无好友数据,请先在「好友」标签页同步好友列表" />
      )}
      {error && error !== 'NO_API_KEY' && error !== 'NO_FRIENDS' && !loading && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-500">
          <AlertCircle size={16} />
          <span>加载失败：{error}</span>
        </div>
      )}

      {/* 主体：KPI + 排行列表 */}
      {data && hasApiKey && hasFriends && !loading && (
        <>
          <RankingBody view={view} data={data} viewConfig={viewConfig} />
        </>
      )}

      {/* 隐私统计提示 */}
      {data && (data.privateCount > 0 || data.errorCount > 0) && !loading && (
        <p className="text-center text-[11px] text-muted-foreground">
          公开档案 <span className="font-semibold text-foreground/80">{data.publicCount}</span> 个 · 私密档案 <span className="font-semibold text-foreground/80">{data.privateCount}</span> 个
          {data.errorCount > 0 && <> · 错误 <span className="font-semibold text-amber-500">{data.errorCount}</span> 个</>}
        </p>
      )}

      {/* 缓存管理 */}
      {data && !loading && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { void clearRankingCache(); }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            清除缓存
          </Button>
        </div>
      )}
    </div>
  );
}

// ═════ 排行主体 ═════

function RankingBody({
  view, data, viewConfig,
}: {
  view: RankingView;
  data: FriendRankingData;
  viewConfig: { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; accent: string; accentBg: string; desc: string };
}) {
  if (view === 'friends') {
    return <FriendsCountBody data={data} viewConfig={viewConfig} />;
  }
  if (view === 'games') {
    return <OwnedGamesBody data={data} viewConfig={viewConfig} />;
  }
  return <RecentPlaytimeBody data={data} viewConfig={viewConfig} />;
}

function ViewHeader({ viewConfig, count }: { viewConfig: { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; accent: string; accentBg: string; desc: string }; count: number }) {
  const Icon = viewConfig.icon;
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-foreground/90">
      <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', viewConfig.accentBg, viewConfig.accent)}>
        <Icon size={14} />
      </span>
      {viewConfig.label} <span className="text-muted-foreground font-normal">· Top {Math.min(count, 10)}</span>
    </div>
  );
}

// ═════ 好友数量排行 ═════

function FriendsCountBody({ data, viewConfig }: { data: FriendRankingData; viewConfig: { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; accent: string; accentBg: string; desc: string } }) {
  const top = data.friendsCount.slice(0, 10);
  const max = top[0]?.friendCount || 1;
  const totalFriends = data.friendsCount.reduce((s, e) => s + e.friendCount, 0);

  return (
    <div className="space-y-3">
      <ViewHeader viewConfig={viewConfig} count={top.length} />
      <p className="text-xs text-muted-foreground">{viewConfig.desc}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard icon={Users} label="上榜好友" value={data.friendsCount.length} accent="bg-cyan-500/10 text-cyan-500" />
        <KpiCard icon={Crown} label="榜首" value={`${data.friendsCount[0]?.friendCount || 0} 人`} accent="bg-amber-500/10 text-amber-500" />
        <KpiCard icon={TrendingUp} label="好友总数" value={totalFriends.toLocaleString()} accent="bg-violet-500/10 text-violet-500" />
        <KpiCard icon={Users} label="平均好友" value={data.friendsCount.length ? Math.round(totalFriends / data.friendsCount.length) : 0} accent="bg-emerald-500/10 text-emerald-500" />
      </div>
      <Card>
        <CardContent className="p-3">
          {top.length === 0 ? (
            <EmptyState hint="暂无公开好友列表的好友,无法生成排行" />
          ) : (
            <div className="space-y-1">
              {top.map((entry, i) => (
                <CompactRankRow
                  key={entry.steamId}
                  rank={i}
                  avatar={entry.avatar}
                  name={entry.name}
                  profileUrl={entry.profileUrl || (entry.steamId ? `${STEAM_PROFILE_BASE}${entry.steamId}` : undefined)}
                  bar={(entry.friendCount / max) * 100}
                  valueLabel={
                    <span className="inline-flex items-baseline gap-0.5">
                      {entry.friendCount}<span className="text-[10px] font-normal text-muted-foreground">人</span>
                    </span>
                  }
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ═════ 好友游戏数量排行 ═════

function OwnedGamesBody({ data, viewConfig }: { data: FriendRankingData; viewConfig: { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; accent: string; accentBg: string; desc: string } }) {
  const top = data.ownedGames.slice(0, 10);
  const max = top[0]?.gameCount || 1;
  const totalGames = data.ownedGames.reduce((s, e) => s + e.gameCount, 0);
  const totalHours = data.ownedGames.reduce((s, e) => s + e.totalMinutes, 0) / 60;

  return (
    <div className="space-y-3">
      <ViewHeader viewConfig={viewConfig} count={top.length} />
      <p className="text-xs text-muted-foreground">{viewConfig.desc}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard icon={Package} label="上榜好友" value={data.ownedGames.length} accent="bg-violet-500/10 text-violet-500" />
        <KpiCard icon={Crown} label="榜首" value={`${data.ownedGames[0]?.gameCount || 0} 款`} accent="bg-amber-500/10 text-amber-500" />
        <KpiCard icon={Gamepad2} label="游戏总数" value={totalGames.toLocaleString()} accent="bg-blue-500/10 text-blue-500" />
        <KpiCard icon={Clock} label="总时长" value={`${totalHours.toFixed(0)}h`} accent="bg-emerald-500/10 text-emerald-500" />
      </div>
      <Card>
        <CardContent className="p-3">
          {top.length === 0 ? (
            <EmptyState hint="暂无公开游戏库的好友,无法生成排行" />
          ) : (
            <div className="space-y-1">
              {top.map((entry, i) => (
                <CompactRankRow
                  key={entry.steamId}
                  rank={i}
                  avatar={entry.avatar}
                  name={entry.name}
                  profileUrl={entry.profileUrl || (entry.steamId ? `${STEAM_PROFILE_BASE}${entry.steamId}` : undefined)}
                  bar={(entry.gameCount / max) * 100}
                  valueLabel={
                    <span className="inline-flex items-baseline gap-1">
                      {entry.gameCount}<span className="text-[10px] font-normal text-muted-foreground">款</span>
                      <span className="ml-1 text-[10px] font-normal text-muted-foreground/70">· {formatHours(entry.totalMinutes)}</span>
                    </span>
                  }
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ═════ 最近游玩排行 ═════

function RecentPlaytimeBody({ data, viewConfig }: { data: FriendRankingData; viewConfig: { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; accent: string; accentBg: string; desc: string } }) {
  const top = data.recentPlaytime.slice(0, 10);
  const max = top[0]?.total2WeeksMinutes || 1;
  const totalAll = data.recentPlaytime.reduce((s, e) => s + e.total2WeeksMinutes, 0);

  return (
    <div className="space-y-3">
      <ViewHeader viewConfig={viewConfig} count={top.length} />
      <p className="text-xs text-muted-foreground">{viewConfig.desc}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard icon={Users} label="上榜好友" value={data.recentPlaytime.length} accent="bg-amber-500/10 text-amber-500" />
        <KpiCard icon={Crown} label="榜首" value={formatHours(top[0]?.total2WeeksMinutes || 0)} accent="bg-amber-500/10 text-amber-500" />
        <KpiCard icon={Clock} label="近 2 周总时长" value={formatHours(totalAll)} accent="bg-cyan-500/10 text-cyan-500" />
        <KpiCard icon={Gamepad2} label="涉及游戏" value={data.recentPlaytime.reduce((s, e) => s + e.topGames.length, 0)} accent="bg-violet-500/10 text-violet-500" />
      </div>
      <Card>
        <CardContent className="p-3">
          {top.length === 0 ? (
            <EmptyState hint="近 2 周暂无好友公开游玩记录(或好友游戏详情为私密)" />
          ) : (
            <div className="space-y-2">
              {top.map((entry, i) => (
                <BigRankCard
                  key={entry.steamId}
                  rank={i}
                  entry={entry}
                  max={max}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
