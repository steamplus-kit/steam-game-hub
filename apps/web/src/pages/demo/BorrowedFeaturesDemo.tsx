/**
 * 组件功能演示页
 *
 * 展示项目内置的各类可复用组件:
 *   - 玩家档案 Hero(渐变 + 等级徽章 + 4 列统计)
 *   - XP 等级进度条(Steam 官方分段公式)
 *   - 战绩/游戏人生双大卡
 *   - AI 游戏人格分析面板
 *   - 12 项预制成就面板
 *   - 徽章价值分析仪表板
 *   - Steam 官方动态流
 *   - AI 价格预测面板
 *   - 历史价格卡片(ITAD + seen_cuts)
 *   - 家庭共享支持指示器
 *   - 快捷链接面板
 *
 * 路由:/demo/borrowed
 */

import { useMemo, useState } from 'react';
import { Sparkles, RefreshCw, Award, TrendingDown, Brain, Users, Megaphone, BarChart3, Target } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { ScrollReveal } from '../../components/animations';
import { useGameStore, useBadgeStore, useAchievementStore } from '../../store';
import { PlayerHero } from '../../components/profile/PlayerHero';
import { XpProgressCard } from '../../components/profile/XpProgressCard';
import { GameLifeFeatureGrid } from '../../components/profile/GameLifeFeatureGrid';
import { AiPersonaPanel } from '../../components/profile/AiPersonaPanel';
import { SelfAchievementsPanel } from '../../components/profile/SelfAchievementsPanel';
import { QuickLinksPanel, buildSteamProfileLinks } from '../../components/profile/QuickLinksPanel';
import { BadgeValueDashboard } from '../../components/badges/BadgeValueDashboard';
import { RarityBadge } from '../../components/badges/RarityBadge';
import { RainbowAchievementRing } from '../../components/achievements/RainbowAchievementRing';
import { SteamOfficialActivity } from '../../components/social/SteamOfficialActivity';
import { AiPricePredictPanel } from '../../components/low-price/AiPricePredictPanel';
import { HistoryPriceCard } from '../../components/low-price/HistoryPriceCard';
import { FamilyShareIndicator } from '../../components/games/FamilyShareIndicator';
import { computeBadgeScores, getTopValueBadges } from '../../services/badgeValueEngine';
import { computeXpProgress } from '../../lib/steamLevelXp';

export default function BorrowedFeaturesDemo() {
  const { games } = useGameStore();
  const { badges } = useBadgeStore();
  const { records: achievementRecords } = useAchievementStore();

  // 模拟玩家数据(无 playerStore 时用默认值)
  const mockPlayer = {
    personaName: '示例玩家',
    avatarUrl: 'https://avatars.akamai.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg',
    steamId: '76561198000000000',
    level: 42,
    profileUrl: 'https://steamcommunity.com/profiles/76561198000000000/',
  };

  // 统计计算
  const stats = useMemo(() => {
    const totalGames = games.length;
    const playedGames = games.filter((g) => (g.playtime || 0) > 0);
    const totalPlaytime = games.reduce((s, g) => s + (g.playtime || 0), 0);
    const totalHours = Math.floor(totalPlaytime / 60);
    const longGames = playedGames.filter((g) => (g.playtime || 0) >= 600).length;
    const completeRate = playedGames.length > 0 ? Math.round((longGames / playedGames.length) * 100) : 0;
    const avgHours = playedGames.length > 0 ? Math.round(totalHours / playedGames.length) : 0;
    const totalAch = achievementRecords.reduce((s, r) => s + r.total, 0);
    return {
      totalGames,
      playedGames: playedGames.length,
      totalHours,
      completeRate,
      avgHours,
      achievementCount: totalAch,
      unplayedGames: Math.max(0, totalGames - playedGames.length),
    };
  }, [games, achievementRecords]);

  // 徽章评分
  const scores = useMemo(() => computeBadgeScores(badges, {}), [badges]);
  // topValue 暂未在 Demo 中直接展示,保留供后续扩展
  useMemo(() => getTopValueBadges(scores, 6), [scores]);

  // 演示用 AI 价格预测(取第一款游戏)
  const demoAppId = games[0]?.appId || 1245620; // Elden Ring 默认
  const demoGameName = games[0]?.name?.cn || games[0]?.name?.en || 'Elden Ring';

  return (
    <div className="relative min-h-screen overflow-x-hidden p-4 sm:p-6 space-y-6">
      {/* 顶部介绍 */}
      <ScrollReveal>
        <Card className="overflow-hidden border-violet-500/20">
          <div className="relative bg-gradient-to-br from-[#1a1633] via-[#16142b] to-[#0f0d20] p-5">
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.3)_0%,transparent_60%)]" />
            <div className="relative z-10 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 shadow-[0_4px_12px_rgba(139,92,246,0.5)]">
                <Sparkles size={24} className="text-white" />
              </div>
              <div className="flex-1">
                <h1 className="text-2xl font-bold text-white">组件功能演示</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  项目内置的 20+ 组件，覆盖社交 / 徽章 / 低价 / 仪表盘 / UI
                </p>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5">
                <RefreshCw size={12} />
                刷新数据
              </Button>
            </div>
          </div>
        </Card>
      </ScrollReveal>

      {/* ═══ 区块 1:玩家档案 Hero + XP 进度条 ═══ */}
      <ScrollReveal delay={0.1}>
        <Section title="玩家档案 Hero + XP 进度条" icon={Users} subtitle="借鉴 sgis-profile-main-card + sgis-xp-card">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <PlayerHero
                personaName={mockPlayer.personaName}
                avatarUrl={mockPlayer.avatarUrl}
                steamId={mockPlayer.steamId}
                level={mockPlayer.level}
                profileUrl={mockPlayer.profileUrl}
                stats={{
                  gameCount: stats.totalGames,
                  badgeCount: badges.length,
                  friendCount: 156,
                  totalHours: stats.totalHours,
                }}
              />
            </div>
            <div className="space-y-4">
              <XpProgressCard totalXp={computeXpProgress(0, mockPlayer.level).effectiveXp} fallbackLevel={mockPlayer.level} />
              <QuickLinksPanel links={buildSteamProfileLinks(mockPlayer.steamId, mockPlayer.profileUrl)} />
            </div>
          </div>
        </Section>
      </ScrollReveal>

      {/* ═══ 区块 2:战绩 / 游戏人生 + AI 人格 + 12 项成就 ═══ */}
      <ScrollReveal delay={0.15}>
        <Section title="战绩总览 / 游戏人生 / AI 人格" icon={Brain} subtitle="借鉴 sgis-feature-grid + renderAiPersonaSection">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <GameLifeFeatureGrid
                stats={{
                  playedGames: stats.playedGames,
                  completeRate: stats.completeRate,
                  avgHours: stats.avgHours,
                  totalHours: stats.totalHours,
                  achievementCount: stats.achievementCount,
                  unplayedGames: stats.unplayedGames,
                }}
              />
              <AiPersonaPanel games={games} personaName={mockPlayer.personaName} level={mockPlayer.level} />
            </div>
            <SelfAchievementsPanel games={games} />
          </div>
        </Section>
      </ScrollReveal>

      {/* ═══ 区块 3:成就环 + 稀有度 + 12 项 SVG 图标 ═══ */}
      <ScrollReveal delay={0.2}>
        <Section title="彩虹成就环 + 稀有度徽章" icon={Award} subtitle="借鉴 sgis-ach-donut 彩虹强度 + rarityLabel">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[10, 30, 55, 80, 100].map((pct) => (
              <div key={pct} className="flex flex-col items-center gap-2">
                <RainbowAchievementRing
                  percent={pct}
                  size={100}
                  label={`${pct}%`}
                  subLabel="完成度"
                />
                <div className="text-[10px] text-muted-foreground">
                  强度 {(0.25 + (pct / 100) * 0.85).toFixed(2)}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4">
            <div className="mb-2 text-xs font-medium text-muted-foreground">稀有度分级(基于价值评分)</div>
            <div className="flex flex-wrap gap-2">
              {[5, 30, 50, 70, 90].map((score) => {
                return (
                  <div key={score} className="flex items-center gap-1.5 rounded-md border border-white/5 bg-white/[0.02] px-2 py-1.5 text-[10px]">
                    <span className="text-muted-foreground">分 {score}</span>
                    <RarityBadge score={score} />
                  </div>
                );
              })}
            </div>
          </div>
        </Section>
      </ScrollReveal>

      {/* ═══ 区块 4:徽章价值分析仪表板 ═══ */}
      <ScrollReveal delay={0.25}>
        <Section title="徽章价值分析仪表板" icon={BarChart3} subtitle="借鉴 computeBadgeValueScores + sgis-value-cards (4 维度评分)">
          <BadgeValueDashboard badges={badges} scores={scores} />
        </Section>
      </ScrollReveal>

      {/* ═══ 区块 5:Steam 官方动态流 + 家庭共享 ═══ */}
      <ScrollReveal delay={0.3}>
        <Section title="Steam 官方动态流 + 家庭共享检测" icon={Megaphone} subtitle="借鉴 fetchSteamOfficialNews + renderFamilyShareIndicator">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <SteamOfficialActivity />
            </div>
            <Card className="p-4">
              <div className="mb-2 text-sm font-semibold">家庭共享检测示例</div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-md bg-white/[0.02] p-2">
                  <span>Elden Ring (1245620)</span>
                  <FamilyShareIndicator appId={1245620} />
                </div>
                <div className="flex items-center justify-between rounded-md bg-white/[0.02] p-2">
                  <span>Portal 2 (620)</span>
                  <FamilyShareIndicator appId={620} />
                </div>
                <div className="flex items-center justify-between rounded-md bg-white/[0.02] p-2">
                  <span>Half-Life 2 (220)</span>
                  <FamilyShareIndicator appId={220} />
                </div>
              </div>
              <div className="mt-3 text-[10px] text-muted-foreground">
                节日活动 appid 检测表(已收录 50+ 活动)
              </div>
            </Card>
          </div>
        </Section>
      </ScrollReveal>

      {/* ═══ 区块 6:AI 价格预测 + 历史价格 ═══ */}
      <ScrollReveal delay={0.35}>
        <Section title="AI 价格预测 + ITAD 历史价格" icon={TrendingDown} subtitle="借鉴 callAiPricePredict (5 模式) + fetchHistoryPrices (seen_cuts)">
          <DemoPriceSection appId={demoAppId} gameName={demoGameName} />
        </Section>
      </ScrollReveal>

      {/* ═══ 区块 7:本次实现清单 ═══ */}
      <ScrollReveal delay={0.4}>
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Target size={16} className="text-emerald-400" />
            本次实现清单
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {IMPLEMENTED.map((item) => (
              <div
                key={item.name}
                className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] p-3"
              >
                <div className="flex items-start gap-2">
                  <div className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{item.name}</div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">{item.desc}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </ScrollReveal>
    </div>
  );
}

function Section({
  title,
  subtitle,
  icon: Icon,
  children,
}: {
  title: string;
  subtitle: string;
  icon: typeof Users;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2 border-b border-white/5 pb-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-violet-500/20 to-blue-500/10">
            <Icon size={14} className="text-violet-300" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-white">{title}</div>
            <div className="text-[10px] text-muted-foreground">{subtitle}</div>
          </div>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function DemoPriceSection({ appId, gameName }: { appId: number; gameName: string }) {
  // 使用预制数据触发 AI 预测(实际项目走 ITAD 接口)
  const [historyData, setHistoryData] = useState<null | {
    history: Array<{ date: string; cut: number; price: number; regular: number; currency: string; store: string }>;
    discounts: Array<{ cut: number; price: number; regular: number; currency: string; store: string; date: string; daysFromRelease: number | null }>;
    lowest: { price: number; cut: number; currency: string; date: string; store: string } | null;
    releaseDate: string;
    gameTitle: string;
    source: 'itad';
  }>(null);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div>
        <AiPricePredictPanel
          appId={appId}
          gameName={gameName}
          historyData={historyData as any}
          currentPrice={199}
          originalPrice={298}
        />
        <div className="mt-3">
          <Button
            variant="outline"
            size="sm"
            className="w-full gap-1.5"
            onClick={() => {
              // 预制模拟数据(实际项目调用 fetchHistoryPrices)
              setHistoryData({
                history: [
                  { date: '2026-07-01', cut: 30, price: 139, regular: 199, currency: 'CNY', store: 'Steam' },
                  { date: '2026-06-15', cut: 50, price: 99, regular: 199, currency: 'CNY', store: 'Steam' },
                  { date: '2026-05-20', cut: 20, price: 159, regular: 199, currency: 'CNY', store: 'Steam' },
                  { date: '2025-12-22', cut: 60, price: 79, regular: 199, currency: 'CNY', store: 'Steam' },
                  { date: '2025-06-29', cut: 40, price: 119, regular: 199, currency: 'CNY', store: 'Steam' },
                ],
                discounts: [
                  { cut: 60, price: 79, regular: 199, currency: 'CNY', store: 'Steam', date: '2025-12-22', daysFromRelease: 1200 },
                  { cut: 50, price: 99, regular: 199, currency: 'CNY', store: 'Steam', date: '2026-06-15', daysFromRelease: 1370 },
                  { cut: 40, price: 119, regular: 199, currency: 'CNY', store: 'Steam', date: '2025-06-29', daysFromRelease: 1030 },
                  { cut: 30, price: 139, regular: 199, currency: 'CNY', store: 'Steam', date: '2026-07-01', daysFromRelease: 1390 },
                  { cut: 20, price: 159, regular: 199, currency: 'CNY', store: 'Steam', date: '2026-05-20', daysFromRelease: 1340 },
                ],
                lowest: { price: 79, cut: 60, currency: 'CNY', date: '2025-12-22', store: 'Steam' },
                releaseDate: '2022-02-25',
                gameTitle: gameName,
                source: 'itad',
              });
            }}
          >
            加载模拟历史价格数据
          </Button>
          <div className="mt-1.5 text-center text-[10px] text-muted-foreground">
            演示用模拟数据(实际项目调用 fetchHistoryPrices)
          </div>
        </div>
      </div>
      <HistoryPriceCard appId={appId} gameName={gameName} />
    </div>
  );
}

const IMPLEMENTED: Array<{ name: string; desc: string }> = [
  { name: '玩家档案 Hero', desc: '渐变 + 等级徽章 + 4 列统计' },
  { name: 'XP 等级进度条', desc: 'Steam 官方分段公式 + MAX 态' },
  { name: '战绩/游戏人生双大卡', desc: 'sgis-feature-grid 紫蓝配色' },
  { name: 'AI 游戏人格分析', desc: '12 项预制成就 + 玩家画像' },
  { name: '12 项炫彩 SVG 成就', desc: 'ACHIEVEMENT_SVG_ICONS' },
  { name: '彩虹强度成就环', desc: '7 色 + glow + 脉动' },
  { name: '徽章价值评分引擎', desc: 'XP+等级+卡价+完成 4 维' },
  { name: 'Top 6 价值仪表板', desc: '悬停展示 4 维分布' },
  { name: '稀有度徽章', desc: '史诗/极稀有/稀有/少见/普通' },
  { name: 'AI 价格预测 (5 模式)', desc: 'seasonal/trend/lowest/review/similar' },
  { name: 'ITAD 历史价格', desc: '主源 + Aug 兜底' },
  { name: 'seen_cuts 折扣记录', desc: '每个折扣%首次出现 + 距发行 N 天' },
  { name: '节日活动 appid 表', desc: '50+ 历史活动分类' },
  { name: 'Steam 官方动态', desc: '促销/更新/活动自动分类' },
  { name: '家庭共享检测', desc: 'DOM + appdetails API' },
  { name: '快捷链接面板', desc: '6 入口 Steam 官方页面' },
  { name: 'AI JSON 鲁棒解析', desc: '处理 markdown/截断/未转义' },
  { name: 'UI 渐变 Hero 样式', desc: '光晕 + 装饰条 + 玻璃态' },
];
