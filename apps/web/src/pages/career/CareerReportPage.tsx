import React from 'react';
import { useCareerList } from './hooks/useCareerList';
import { useCareerFilters } from './hooks/useCareerFilters';
import { CareerStatBar } from './components/CareerStatBar';
import { CareerFilterBar } from './components/CareerFilterBar';
import { CareerTimeline } from './components/CareerTimeline';
import { CareerDebugPanel } from './components/CareerDebugPanel';
import { ScrollReveal } from '@/components/animations';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  Loader2, 
  AlertCircle, 
  RefreshCw, 
  Sparkles, 
  Database,
  Clock,
  Activity
} from 'lucide-react';

const CareerReportPage: React.FC = () => {
  const { 
    events, 
    stats, 
    loading, 
    rebuilding, 
    hasMore, 
    initPhase,
    errorMsg,
    loadMore, 
    rebuild 
  } = useCareerList();

  const {
    filterType,
    setFilterType,
    search,
    setSearch,
    grouped
  } = useCareerFilters(events);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Hero Header */}
      <ScrollReveal delay={0} direction="down">
        <div className="flex-shrink-0 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-600/10 via-purple-600/5 to-transparent" />
          <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-bl from-violet-500/8 to-transparent rounded-full blur-3xl" />
          <div className="relative px-6 pt-6 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-lg shadow-indigo-500/25">
                  <Sparkles size={24} className="text-white" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">生涯报告</h1>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    记录你在 Steam 上的成长足迹
                  </p>
                </div>
              </div>
              
              {/* 右侧状态指示 */}
              <div className="flex items-center gap-2">
                {rebuilding && initPhase === 'ready' && (
                  <Badge variant="secondary" className="gap-1.5 bg-indigo-500/10 text-indigo-500 border-indigo-500/20">
                    <Loader2 size={12} className="animate-spin" />
                    同步中
                  </Badge>
                )}
                {initPhase === 'ready' && stats && (
                  <Badge variant="outline" className="gap-1.5 text-muted-foreground">
                    <Database size={12} />
                    {stats.total} 条记录
                  </Badge>
                )}
              </div>
            </div>
            
            {/* 错误提示 */}
            {errorMsg && (
              <div className="mt-3">
                <Card className="border-amber-500/20 bg-amber-500/5">
                  <CardContent className="p-3 flex items-center gap-2">
                    <AlertCircle size={14} className="text-amber-500 flex-shrink-0" />
                    <span className="text-xs text-amber-600">{errorMsg}</span>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      </ScrollReveal>

      {/* Content Area */}
      <div className="flex-1 flex flex-col px-6 pb-6 overflow-hidden min-h-0">
        {/* 初始化加载状态 */}
        {initPhase === 'loading-cache' && (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center space-y-4">
              <div className="relative">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
                  <Loader2 size={28} className="animate-spin text-indigo-500" />
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">正在加载本地缓存</p>
                <p className="text-xs text-muted-foreground mt-1">读取生涯数据中...</p>
              </div>
            </div>
          </div>
        )}

        {/* 首次重建状态 */}
        {initPhase === 'rebuilding' && events.length === 0 && (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center space-y-4">
              <div className="relative">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
                  <RefreshCw size={28} className="animate-spin text-indigo-500" />
                </div>
                <div className="absolute inset-0 w-16 h-16 mx-auto rounded-2xl bg-indigo-500/10 animate-ping" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">首次生成生涯报告</p>
                <p className="text-xs text-muted-foreground mt-1">正在分析你的 Steam 数据，这可能需要几秒钟...</p>
              </div>
              <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <Activity size={12} className="text-indigo-400" />
                  <span>分析交易记录</span>
                </div>
                <div className="w-1 h-1 rounded-full bg-border" />
                <div className="flex items-center gap-1.5">
                  <Clock size={12} className="text-purple-400" />
                  <span>统计游玩时长</span>
                </div>
                <div className="w-1 h-1 rounded-full bg-border" />
                <div className="flex items-center gap-1.5">
                  <Database size={12} className="text-violet-400" />
                  <span>整理好友数据</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 错误状态 */}
        {initPhase === 'error' && (
          <div className="flex-1 flex items-center justify-center">
            <Card className="max-w-sm border-destructive/20">
              <CardContent className="p-8 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-destructive/10 flex items-center justify-center">
                  <AlertCircle size={28} className="text-destructive" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">加载失败</p>
                  <p className="text-xs text-muted-foreground mt-1">{errorMsg || '无法加载生涯数据'}</p>
                </div>
                <Button 
                  onClick={rebuild}
                  variant="outline"
                  size="sm"
                  className="gap-2"
                >
                  <RefreshCw size={14} />
                  重试
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* 正常内容 */}
        {(initPhase === 'ready' || events.length > 0) && (
          <>
            <ScrollReveal delay={100}>
              <CareerStatBar stats={stats} />
            </ScrollReveal>
            
            <ScrollReveal delay={200}>
              <CareerFilterBar 
                filterType={filterType}
                setFilterType={setFilterType}
                search={search}
                setSearch={setSearch}
                onRebuild={rebuild}
                rebuilding={rebuilding}
              />
            </ScrollReveal>

            <ScrollReveal delay={300} className="flex-1 min-h-0">
              <CareerTimeline 
                groups={grouped}
                onLoadMore={loadMore}
                hasMore={hasMore}
                loading={loading}
              />
            </ScrollReveal>
          </>
        )}
      </div>

      <CareerDebugPanel />
    </div>
  );
};

export default CareerReportPage;
