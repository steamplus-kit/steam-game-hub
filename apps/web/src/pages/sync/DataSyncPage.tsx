/**
 * 数据同步页面 — 简化版（3 个 Section）
 *
 * Section 1: Hero 同步卡片（全量同步 / 取消 / 凭证未配置警告）
 * Section 2: 数据概览 KPI 卡片
 * Section 3: 快速操作（同步价格 / 同步评测 / 同步配置需求）
 *
 * 已迁移至设置页：凭证配置、同步日志、汇率管理、高级设置
 */

import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { ScrollReveal } from '@/components/animations/ScrollReveal';
import { AnimatedCounter } from '@/components/ui-animations/AnimatedCounter';
import { HoverCard } from '@/components/ui-animations/HoverCard';
import { useSyncPage } from './useSyncPage';
import { useSettingsStore, useFriendsStore, usePlayerStore } from '@/store';
import { DEFAULT_SYNC_REGIONS, REGION_CODE_NAME } from '@/lib/regionMapping';
import { Download, RefreshCw, X, DollarSign, MessageSquare, Clock, AlertCircle, CheckCircle2, Gamepad2, Users, Coins, Cpu } from 'lucide-react';
import { useHardwareRequirementsSync } from '@/hooks/useHardwareAnalysis';

// ═══ 进度环 SVG ═══
function ProgressRing({ percent, size = 120, strokeWidth = 8 }: { percent: number; size?: number; strokeWidth?: number }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <svg width={size} height={size} className="rotate-[-90deg]">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-primary/20"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className="text-primary transition-all duration-500 ease-out"
      />
    </svg>
  );
}
// ═══ 主页面 ═══
export default function DataSyncPage() {
  const {
    // 全量同步
    syncing,
    syncStatus,
    syncProgress,
    handleFullSync,
    handleCancelSync,
    progressText,
    progressPercent,
    lastSyncTimeDisplay,

    // 快速同步
    priceSyncing,
    priceProgress,
    reviewSyncing,
    reviewProgress,
    handlePriceSync,
    handleReviewSync,
    handleCancelPriceSync,
    handleCancelReviewSync,

    // 消息
    message,
    setMessage,

    // 数据
    games,
    prices,
    reviews,
  } = useSyncPage();

  // 硬件配置需求同步
  const {
    isSyncing: reqSyncing,
    progress: reqProgress,
    syncRequirements,
    cancelSync: cancelReqSync,
  } = useHardwareRequirementsSync();

  const handleReqSync = async (forceRefetch = false) => {
    if (games.length === 0) {
      setMessage({ type: 'info', text: '没有游戏数据，请先执行全量同步' });
      return;
    }
    try {
      const result = await syncRequirements(forceRefetch);
      if (result) {
        const { synced, skipped, failed } = result;
        if (synced > 0) {
          setMessage({
            type: 'success',
            text: `配置需求同步完成：成功 ${synced} 款，跳过 ${skipped} 款${failed > 0 ? `，失败 ${failed} 款` : ''}`,
          });
        } else if (skipped > 0 && failed === 0) {
          setMessage({
            type: 'info',
            text: `所有 ${skipped} 款游戏已有配置需求数据，无需重复同步。如需强制刷新请点击「强制刷新」按钮。`,
          });
        } else if (failed > 0) {
          setMessage({
            type: 'error',
            text: `配置需求同步失败：${failed} 款游戏获取失败，请检查网络后重试。`,
          });
        }
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : '配置需求同步失败',
      });
    }
  };

  // 凭证状态
  const { settings } = useSettingsStore();
  const steamId = settings.steam.steamId;
  const apiKey = settings.steam.apiKey;

  // 好友和玩家数据
  const { friends } = useFriendsStore();
  usePlayerStore();

  // 计算游戏价值估算
  const gameValueStats = useMemo(() => {
    const ownedGames = games.filter(g => g.playtime && g.playtime > 0);
    let totalValue = 0;
    let matchedCount = 0;
    
    for (const game of ownedGames) {
      // 从价格数据中查找
      const priceRecord = prices.find(p => p.appId === game.appId);
      if (priceRecord && priceRecord.currentPrice != null && priceRecord.currentPrice > 0) {
        totalValue += priceRecord.currentPrice;
        matchedCount++;
      } else if (game.pricing?.cnPrice != null && game.pricing.cnPrice > 0) {
        totalValue += game.pricing.cnPrice;
        matchedCount++;
      }
    }
    
    return {
      totalValue,
      matchedCount,
      totalOwned: ownedGames.length,
    };
  }, [games, prices]);

  // 区域列表 memo
  const regionBadges = useMemo(
    () =>
      DEFAULT_SYNC_REGIONS.map((code) => (
        <Badge key={code} variant="outline" className="text-[10px]">
          {REGION_CODE_NAME[code] || code}
        </Badge>
      )),
    [],
  );
  return (
    <div className="space-y-8">
      {/* ─── 消息提示 ─── */}
      {message && (
        <div
          className={`flex items-center gap-2 rounded-lg p-3 text-sm ${
            message.type === 'success'
              ? 'bg-green-500/10 text-green-600'
              : message.type === 'error'
                ? 'bg-red-500/10 text-red-600'
                : 'bg-blue-500/10 text-blue-600'
          }`}
        >
          {message.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          {message.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0" />}
          {message.type === 'info' && <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* ════════════════════════════════════════════
          Section 1: Hero 同步卡片
         ════════════════════════════════════════════ */}
      <ScrollReveal>
        <Card className="relative overflow-hidden border-primary/30 bg-gradient-to-br from-card via-card to-primary/5">
          <CardContent className="flex flex-col items-center gap-6 p-8 md:flex-row md:items-start">
            {/* 进度环 / 图标 */}
            <div className="relative flex shrink-0 items-center justify-center">
              {syncing ? (
                <>
                  <ProgressRing percent={progressPercent} size={140} strokeWidth={10} />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-primary">{Math.round(progressPercent)}%</span>
                    <span className="text-xs text-muted-foreground">同步中</span>
                  </div>
                </>
              ) : (
                <div className="flex h-[140px] w-[140px] items-center justify-center rounded-full border-2 border-dashed border-primary/30">
                  <Download className="h-10 w-10 text-primary/60" />
                </div>
              )}
            </div>

            {/* 右侧内容 */}
            <div className="flex flex-1 flex-col items-center gap-4 text-center md:items-start md:text-left">
              <div>
                <h2 className="text-xl font-bold tracking-tight">Steam 全量数据同步</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  一键同步游戏库、玩家资料、徽章、好友等核心数据
                  <span className="block mt-1 text-xs">价格和评测数据请在下方「快速操作」中单独同步，避免同步卡顿</span>
                </p>
              </div>

              {/* 凭证未配置警告 */}
              {(!steamId || !apiKey) && (
                <div className="flex items-center gap-3 rounded-lg bg-amber-500/10 p-4 text-sm text-amber-600">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>尚未配置 Steam 凭证，请先在设置页面中填写 Steam ID 和 API Key</span>
                  <Link to="/settings" className="ml-auto text-sm font-medium underline">前往设置</Link>
                </div>
              )}

              {/* 进度条 */}
              {syncing && syncProgress && (
                <div className="w-full max-w-md space-y-2">
                  <Progress value={progressPercent} className="h-2" />
                  <p className="text-xs text-muted-foreground">{progressText}</p>
                </div>
              )}

              {/* 上次同步时间 */}
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
                <span>上次同步：{lastSyncTimeDisplay}</span>
                {syncStatus && syncStatus.lastSyncTime > 0 && (
                  <Badge variant={syncStatus.lastSyncSuccess ? 'success' : 'danger'}>
                    {syncStatus.lastSyncSuccess ? '成功' : '失败'}
                  </Badge>
                )}
              </div>

              {/* 按钮 */}
              {syncing ? (
                <Button onClick={handleCancelSync} variant="destructive" size="lg" className="gap-2">
                  <X className="h-4 w-4" />
                  取消同步
                </Button>
              ) : (
                <Button onClick={handleFullSync} size="lg" className="gap-2 px-8">
                  <Download className="h-4 w-4" />
                  一键全量同步
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ════════════════════════════════════════════
          Section 2: 数据概览 KPI 卡片
         ════════════════════════════════════════════ */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <ScrollReveal delay={0}>
          <HoverCard glowColor="rgba(59, 130, 246, 0.4)">
            <div className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <Gamepad2 className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">游戏总数</p>
                <p className="text-2xl font-bold"><AnimatedCounter to={games.length} duration={1.5} /></p>
              </div>
            </div>
          </HoverCard>
        </ScrollReveal>
        <ScrollReveal delay={0.1}>
          <HoverCard glowColor="rgba(168, 85, 247, 0.4)">
            <div className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-500/10">
                <DollarSign className="h-6 w-6 text-purple-600" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">已同步价格</p>
                <p className="text-2xl font-bold"><AnimatedCounter to={prices.length} duration={1.5} /></p>
              </div>
            </div>
          </HoverCard>
        </ScrollReveal>
        <ScrollReveal delay={0.2}>
          <HoverCard glowColor="rgba(236, 72, 153, 0.4)">
            <div className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-pink-500/10">
                <MessageSquare className="h-6 w-6 text-pink-600" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">已同步评测</p>
                <p className="text-2xl font-bold"><AnimatedCounter to={reviews.length} duration={1.5} /></p>
              </div>
            </div>
          </HoverCard>
        </ScrollReveal>
        <ScrollReveal delay={0.3}>
          <HoverCard glowColor="rgba(34, 197, 94, 0.4)">
            <div className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-500/10">
                <Users className="h-6 w-6 text-green-600" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">好友数量</p>
                <p className="text-2xl font-bold"><AnimatedCounter to={friends.length} duration={1.5} /></p>
              </div>
            </div>
          </HoverCard>
        </ScrollReveal>
        <ScrollReveal delay={0.4}>
          <HoverCard glowColor="rgba(251, 146, 60, 0.4)">
            <div className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500/10">
                <Coins className="h-6 w-6 text-orange-600" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">游戏价值估算</p>
                <p className="text-2xl font-bold tabular-nums">
                  ¥<AnimatedCounter to={gameValueStats.totalValue} duration={1.5} decimals={2} />
                </p>
                <p className="text-xs text-muted-foreground">
                  {gameValueStats.matchedCount}/{gameValueStats.totalOwned} 款已匹配
                </p>
              </div>
            </div>
          </HoverCard>
        </ScrollReveal>
        <ScrollReveal delay={0.5}>
          <HoverCard glowColor="rgba(6, 182, 212, 0.4)">
            <div className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-500/10">
                <Clock className="h-6 w-6 text-cyan-600" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">最后同步</p>
                <p className="text-sm font-semibold leading-6">{lastSyncTimeDisplay}</p>
              </div>
            </div>
          </HoverCard>
        </ScrollReveal>
      </div>
      {/* ════════════════════════════════════════════
          Section 3: 快速操作
         ════════════════════════════════════════════ */}
      <ScrollReveal>
        <Card className="border-border/50 bg-card/60 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <RefreshCw className="h-4 w-4" />
              快速操作
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-3">
              {/* 同步价格 */}
              <div className="flex flex-col gap-2">
                <div className="flex gap-1">
                  <Button
                    onClick={handlePriceSync}
                    disabled={priceSyncing || games.length === 0}
                    variant="default"
                    size="sm"
                    className="gap-2 bg-purple-600 hover:bg-purple-700"
                  >
                    {priceSyncing ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        价格同步中...
                      </>
                    ) : (
                      <>
                        <DollarSign className="h-4 w-4" />
                        同步价格
                      </>
                    )}
                  </Button>
                  {priceSyncing && (
                    <Button
                      onClick={handleCancelPriceSync}
                      variant="destructive"
                      size="sm"
                      className="gap-1"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                {priceSyncing && priceProgress && (
                  <div className="w-48 space-y-1">
                    <Progress value={(priceProgress.done / priceProgress.total) * 100} className="h-1" />
                    <p className="text-xs text-muted-foreground">
                      {priceProgress.done}/{priceProgress.total} 款游戏
                    </p>
                  </div>
                )}
              </div>

              {/* 同步评测 */}
              <div className="flex flex-col gap-2">
                <div className="flex gap-1">
                  <Button
                    onClick={handleReviewSync}
                    disabled={reviewSyncing || games.length === 0}
                    variant="default"
                    size="sm"
                    className="gap-2 bg-pink-600 hover:bg-pink-700"
                  >
                    {reviewSyncing ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        评测同步中...
                      </>
                    ) : (
                      <>
                        <MessageSquare className="h-4 w-4" />
                        同步评测
                      </>
                    )}
                  </Button>
                  {reviewSyncing && (
                    <Button
                      onClick={handleCancelReviewSync}
                      variant="destructive"
                      size="sm"
                      className="gap-1"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                {reviewSyncing && reviewProgress && (
                  <div className="w-48 space-y-1">
                    <Progress value={(reviewProgress.done / reviewProgress.total) * 100} className="h-1" />
                    <p className="text-xs text-muted-foreground">
                      {reviewProgress.done}/{reviewProgress.total} 款游戏
                    </p>
                  </div>
                )}
              </div>

              {/* 同步配置需求 */}
              <div className="flex flex-col gap-2">
                <div className="flex gap-1">
                  <Button
                    onClick={() => handleReqSync(false)}
                    disabled={reqSyncing || games.length === 0}
                    variant="default"
                    size="sm"
                    className="gap-2 bg-cyan-600 hover:bg-cyan-700"
                  >
                    {reqSyncing ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        配置需求同步中...
                      </>
                    ) : (
                      <>
                        <Cpu className="h-4 w-4" />
                        同步配置需求
                      </>
                    )}
                  </Button>
                  {!reqSyncing && (
                    <Button
                      onClick={() => handleReqSync(true)}
                      disabled={games.length === 0}
                      variant="outline"
                      size="sm"
                      className="gap-1 text-cyan-600 border-cyan-600/30 hover:bg-cyan-500/5"
                      title="强制重新获取所有游戏的配置需求"
                    >
                      <RefreshCw className="h-3 w-3" />
                      强制刷新
                    </Button>
                  )}
                  {reqSyncing && (
                    <Button
                      onClick={cancelReqSync}
                      variant="destructive"
                      size="sm"
                      className="gap-1"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                {reqSyncing && reqProgress.total > 0 && (
                  <div className="w-48 space-y-1">
                    <Progress value={(reqProgress.done / reqProgress.total) * 100} className="h-1" />
                    <p className="text-xs text-muted-foreground">
                      {reqProgress.done}/{reqProgress.total} 款游戏
                    </p>
                  </div>
                )}
              </div>

              {/* 区域提示 */}
              {prices.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span>当前同步区域：</span>
                  {regionBadges}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>
    </div>
  );
}
