/**
 * 我的贡献标签页
 *
 * 参考 steam-family-game-analysis-v1.83.js 的"我的贡献"功能（v1.75），
 * 在 hub 2.0 中以 React 重新实现并增强。
 *
 * 功能：
 * 1. 个人 KPI 卡片行（贡献总数 / 独占 / 共享 / 近30天 / DLC）
 * 2. 成员贡献排名（高亮我的位置）
 * 3. 最近贡献列表（封面 + 入库日期 + 独占/共享标签）
 * 4. 最近游玩列表（近两周时长 / 总时长）
 */

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter } from '@/components/ui-animations';
import {
  Gamepad2,
  Lock,
  Share2,
  Calendar,
  Package,
  Trophy,
  Clock,
  RefreshCw,
  AlertTriangle,
  Loader2,
  Crown,
} from 'lucide-react';
import type {
  FamilyInfo,
  FamilyGameList,
} from '@/services/family-service';
import {
  fetchValueInsightsData,
  computeMyContribution,
  fmtPlaytime,
  type ValueInsightsData,
  type MyContributionResult,
} from '@/services/family-value-service';

// ═══ KPI 卡片 ═══

interface ContribKpiProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub: string;
  accent: string;
}

function ContribKpiCard({ icon, label, value, sub, accent }: ContribKpiProps) {
  return (
    <div
      className="relative overflow-hidden rounded-lg border p-3 text-center"
      style={{
        background: `linear-gradient(135deg, ${accent}18 0%, ${accent}06 100%)`,
        borderColor: `${accent}25`,
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
      />
      <div className="mb-1.5 flex justify-center" style={{ color: accent }}>
        {icon}
      </div>
      <p className="text-2xl font-bold tabular-nums" style={{ color: accent }}>
        <AnimatedCounter to={value} />
      </p>
      <p className="mt-1 text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-[9px] leading-tight text-muted-foreground/70">{sub}</p>
    </div>
  );
}

// ═══ 成员排名 ═══

function MemberRankingList({
  result,
  mySteamId,
}: {
  result: MyContributionResult;
  mySteamId: string;
}) {
  const maxCount = Math.max(1, ...result.memberRanking.map((m) => m.count));

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Trophy className="h-4 w-4 text-amber-500" />
          成员贡献排名
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {result.memberRanking.map((m, idx) => {
            const isMe = m.steamid === mySteamId;
            const pct = maxCount > 0 ? (m.count / maxCount) * 100 : 0;
            return (
              <div
                key={m.steamid}
                className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition-all ${
                  isMe
                    ? 'border-primary/40 bg-primary/10 ring-1 ring-primary/20'
                    : 'border-border/50 bg-card/30 hover:border-primary/20'
                }`}
              >
                <span
                  className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    idx === 0 ? 'bg-amber-500/20 text-amber-500' :
                    idx === 1 ? 'bg-gray-500/20 text-gray-400' :
                    idx === 2 ? 'bg-orange-500/20 text-orange-500' :
                    'bg-muted text-muted-foreground'
                  }`}
                >
                  {idx === 0 ? <Crown className="h-3.5 w-3.5" /> : idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{m.name}</span>
                    {isMe && (
                      <Badge variant="default" className="px-1.5 py-0 text-[9px]">我</Badge>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <Progress value={pct} className="h-1.5 flex-1" />
                    <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">
                      {m.count} 款
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ═══ 最近贡献列表 ═══

function RecentContributionsList({ result }: { result: MyContributionResult }) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-shrink-0">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-cyan-500" />
            最近贡献
          </span>
          <Badge variant="outline" className="tabular-nums">
            {result.kpi.totalGames}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 overflow-hidden">
        {result.recentContributions.length > 0 ? (
          <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
            {result.recentContributions.map((g) => {
              const dateStr = g.acquiredAt > 0
                ? new Date(g.acquiredAt * 1000).toLocaleDateString('zh-CN')
                : '未知';
              const tagColor = g.isExclusive ? '#ff9f43' : '#a78bfa';
              const tagText = g.isExclusive ? '独占' : `${g.owners.length}人共享`;
              return (
                <div
                  key={g.appid}
                  className="flex items-center gap-2.5 border-b border-border/30 py-1.5 transition-colors hover:bg-card/40"
                >
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded bg-gradient-to-br from-primary/20 to-primary/5">
                    <Gamepad2 className="h-4 w-4 text-primary/60" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <a
                      href={`https://store.steampowered.com/app/${g.appid}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-xs font-semibold text-foreground transition-colors hover:text-primary"
                    >
                      {g.name}
                    </a>
                    <p className="mt-0.5 text-[9px] text-muted-foreground">
                      购入于 {dateStr}
                    </p>
                  </div>
                  <span
                    className="flex-shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold"
                    style={{ background: `${tagColor}20`, color: tagColor }}
                  >
                    {tagText}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center py-8 text-center text-xs text-muted-foreground">
            暂无贡献记录
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ═══ 最近游玩列表 ═══

function RecentPlaytimeList({ result }: { result: MyContributionResult }) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-shrink-0">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-blue-500" />
            最近游玩
          </span>
          {result.recentPlaytime.length > 0 && (
            <Badge variant="outline" className="tabular-nums">
              {result.recentPlaytime.length}+
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 overflow-hidden">
        {result.recentPlaytime.length > 0 ? (
          <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
            {result.recentPlaytime.map((g) => (
              <div
                key={g.appid}
                className="flex items-center gap-2.5 border-b border-border/30 py-1.5 transition-colors hover:bg-card/40"
              >
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded bg-gradient-to-br from-blue-500/20 to-blue-500/5">
                  <Gamepad2 className="h-4 w-4 text-blue-500/60" />
                </div>
                <div className="min-w-0 flex-1">
                  <a
                    href={`https://store.steampowered.com/app/${g.appid}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-xs font-semibold text-foreground transition-colors hover:text-primary"
                  >
                    {g.name}
                  </a>
                  <p className="mt-0.5 text-[9px] text-muted-foreground">
                    近2周 <span className="font-semibold text-cyan-500">{fmtPlaytime(g.playtime2weeks)}</span>
                    {' / '}总计 <span className="font-semibold text-amber-500">{fmtPlaytime(g.playtimeForever)}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center py-8 text-center text-xs text-muted-foreground">
            游玩数据加载中…
            <br />
            若长时间无数据，请先在"价值洞察"标签页加载
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ═══ 主组件 ═══

export interface MyContributionTabProps {
  mySteamId: string;
  familyInfo: FamilyInfo;
  gameList: FamilyGameList;
  memberProfiles: Map<string, { name: string; avatar: string }>;
  accessToken: string;
  /** 预加载的价值数据（可选，由父组件传入，用于获取游玩时长） */
  preloadedData?: ValueInsightsData | null;
}

export default function MyContributionTab({
  mySteamId,
  familyInfo,
  gameList,
  memberProfiles,
  accessToken,
  preloadedData,
}: MyContributionTabProps) {
  const [valueData, setValueData] = useState<ValueInsightsData | null>(preloadedData || null);
  const [loading, setLoading] = useState(false);
  const fetchedRef = useRef(false);

  const result = useMemo<MyContributionResult | null>(() => {
    if (!mySteamId || !familyInfo || !gameList) return null;
    return computeMyContribution(mySteamId, familyInfo, gameList, valueData || undefined, memberProfiles);
  }, [mySteamId, familyInfo, gameList, valueData, memberProfiles]);

  const loadPlaytimeData = useCallback(async () => {
    if (!accessToken || fetchedRef.current) return;
    setLoading(true);
    try {
      const data = await fetchValueInsightsData(accessToken, gameList, familyInfo.members);
      setValueData(data);
      fetchedRef.current = true;
    } catch {
      // 静默失败——我的贡献的基础数据不依赖游玩时长
    } finally {
      setLoading(false);
    }
  }, [accessToken, gameList, familyInfo.members]);

  // 自动加载游玩时长数据（用于最近游玩列表）
  useEffect(() => {
    if (preloadedData) {
      return; // State 已通过 useState 初始化
    }
    if (accessToken && !fetchedRef.current) {
      loadPlaytimeData();
    }
  }, [preloadedData, accessToken, loadPlaytimeData]);

  if (!mySteamId) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <AlertTriangle className="mb-4 h-12 w-12 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            未检测到您的 Steam ID，请先在数据同步页面登录
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!result) return null;

  const kpi = result.kpi;

  return (
    <div className="space-y-4">
      {/* 个人 KPI 卡片行 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <ContribKpiCard
          icon={<Gamepad2 className="h-4 w-4" />}
          label="贡献游戏总数"
          value={kpi.totalGames}
          sub={`占家庭库 ${kpi.contributionPct}% · 排名第${kpi.rank || '-'}名`}
          accent="#06cfbe"
        />
        <ContribKpiCard
          icon={<Lock className="h-4 w-4" />}
          label="独占贡献"
          value={kpi.exclusiveCount}
          sub="仅我拥有"
          accent="#ff9f43"
        />
        <ContribKpiCard
          icon={<Share2 className="h-4 w-4" />}
          label="共享贡献"
          value={kpi.sharedCount}
          sub="与他人共有"
          accent="#a78bfa"
        />
        <ContribKpiCard
          icon={<Calendar className="h-4 w-4" />}
          label="近30日新增"
          value={kpi.recent30Count}
          sub={kpi.totalGames > 0 ? `${Math.round(kpi.recent30Count / kpi.totalGames * 100)}% 增量` : '暂无新增'}
          accent="#2ed573"
        />
        <ContribKpiCard
          icon={<Package className="h-4 w-4" />}
          label="DLC 数量"
          value={kpi.dlcCount}
          sub="名称估算检测"
          accent="#ff6b6b"
        />
      </div>

      {/* 成员排名 + 最近贡献 + 最近游玩 */}
      <div className="grid gap-4 lg:grid-cols-3">
        <ScrollReveal>
          <MemberRankingList
            result={result}
            mySteamId={mySteamId}
          />
        </ScrollReveal>
        <ScrollReveal delay={0.1}>
          <RecentContributionsList result={result} />
        </ScrollReveal>
        <ScrollReveal delay={0.2}>
          <RecentPlaytimeList result={result} />
        </ScrollReveal>
      </div>

      {/* 底部状态栏 */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {loading ? (
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              游玩时长数据加载中…
            </span>
          ) : valueData ? (
            `游玩数据更新于 ${new Date(valueData.fetchedAt).toLocaleString('zh-CN')}`
          ) : (
            '游玩数据未加载，最近游玩列表可能为空'
          )}
        </p>
        <button
          onClick={() => { fetchedRef.current = false; loadPlaytimeData(); }}
          className="flex items-center gap-1 text-xs text-primary transition-colors hover:text-primary/80"
          disabled={loading}
        >
          {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
          刷新游玩数据
        </button>
      </div>
    </div>
  );
}
