import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { usePriceStore, useGameStore } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { AnimatedCounter, HoverCard } from '@/components/ui-animations';
import { cn } from '@/lib/utils';
import {
  Globe,
  Search,
  ExternalLink,
  TrendingDown,
  MapPin,
  DollarSign,
  BarChart3,
  Upload,
  ArrowRightLeft,
  FileSpreadsheet,
  Download,
  FileDown,
  AlertCircle,
  CheckCircle2,
  X,
  Loader2,
} from 'lucide-react';
import {
  parseCSVPriceData,
  getCSVSummary,
  downloadCSVTemplate,
  exportPriceCSV,
  REGION_NAME_MAP,
  REGION_FLAG_MAP,
  REGION_DISPLAY_ORDER,
  type CSVPriceRecord,
  type CSVImportResult,
} from '@/services/csv-price-import';
import { REGION_CODE_NAME, REGION_FLAGS } from '@/lib/regionMapping';

const PAGE_SIZE = 50;
const LOAD_AHEAD_PX = 200;

// ── 组件 ──

export function MultiRegionCompare() {
  const { prices, importCSVPrices, getMultiRegionPrices } = usePriceStore();
  const [csvRecords, setCSVRecords] = useState<CSVPriceRecord[] | null>(null);
  const [importResult, setImportResult] = useState<CSVImportResult | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'regionDiff' | 'cnPrice' | 'cheapest'>('regionDiff');
  const [importing, setImporting] = useState(false);
  const [parseProgress, setParseProgress] = useState<{ phase: string; current: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);

  // ── 从 priceStore 加载已有的多区域数据 ──
  const storeRecords = useMemo(() => {
    if (csvRecords) return null;
    const multiRegion = getMultiRegionPrices();
    if (multiRegion.length === 0) return null;

    return multiRegion.map((p) => ({
      appId: p.appId,
      gameName: `App ${p.appId}`,
      steamUrl: '',
      discount: p.currentDiscount,
      reviewRate: 0,
      reviewCount: 0,
      cheapestRegion: p.historicalLowRegion || '',
      regionDiff: 0,
      regions: Object.fromEntries(
        Object.entries(p.regionPrices).map(([code, info]) => [code, info.price_cny])
      ),
    }));
  }, [csvRecords, prices, getMultiRegionPrices]);

  // ── 合并 store 中的游戏名 ──
  const data = useMemo(() => {
    const source = csvRecords || storeRecords;
    if (!source) return [];

    const games = useGameStore.getState().games;
    if (games && games.length > 0) {
      const gameMap = new Map(games.map((g) => [g.appId, g.name?.cn || g.name?.en || '']));
      return source.map((r) => ({
        ...r,
        gameName: gameMap.get(r.appId) || r.gameName || `App ${r.appId}`,
      }));
    }
    return source;
  }, [csvRecords, storeRecords]);

  // ── 汇总统计 ──
  const summary = useMemo(() => getCSVSummary(data), [data]);

  // ── 区域统计（按展示顺序排列） ──
  const regionStatsArray = useMemo(() => {
    return REGION_DISPLAY_ORDER
      .filter((code) => summary.regionStats[code])
      .map((code) => ({
        code,
        name: REGION_FLAG_MAP[code]
          ? `${REGION_FLAG_MAP[code]} ${REGION_NAME_MAP[code] || code}`
          : REGION_NAME_MAP[code] || code,
        ...summary.regionStats[code],
      }));
  }, [summary]);

  // ── 最低价区排行榜 ──
  const cheapestRanking = useMemo(() => {
    return [...regionStatsArray]
      .sort((a, b) => b.cheapestCount - a.cheapestCount)
      .slice(0, 8);
  }, [regionStatsArray]);

  // ── 筛选与排序 ──
  const filteredData = useMemo(() => {
    let list = data;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (item) =>
          item.gameName.toLowerCase().includes(q) ||
          item.appId.toString().includes(q),
      );
    }
    switch (sortBy) {
      case 'regionDiff':
        list = [...list].sort((a, b) => b.regionDiff - a.regionDiff);
        break;
      case 'cnPrice':
        list = [...list].sort((a, b) => (a.regions['CN'] ?? 999) - (b.regions['CN'] ?? 999));
        break;
      case 'cheapest':
        list = [...list].sort((a, b) => getGameMinPrice(a) - getGameMinPrice(b));
        break;
    }
    return list;
  }, [data, searchQuery, sortBy]);

  // 搜索/排序变化时重置可见数量
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    loadingMoreRef.current = false;
    setIsLoadingMore(false);
  }, [searchQuery, sortBy, data.length]);

  const visibleData = useMemo(
    () => filteredData.slice(0, visibleCount),
    [filteredData, visibleCount]
  );

  // 滚动/分页加载更多
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || filteredData.length <= PAGE_SIZE) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          visibleCount < filteredData.length &&
          !loadingMoreRef.current
        ) {
          loadingMoreRef.current = true;
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredData.length));
            loadingMoreRef.current = false;
            setIsLoadingMore(false);
          }, 16);
        }
      },
      { rootMargin: `0px 0px ${LOAD_AHEAD_PX}px 0px` }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredData.length, visibleCount]);

  const hasMore = visibleCount < filteredData.length;

  // ── CSV 文件处理 ──
  const handleFile = useCallback(async (file: File) => {
    setImporting(true);
    setParseProgress({ phase: 'parsing', current: 0, total: 0 });
    setShowErrors(false);

    try {
      const text = await file.text();
      const result = await parseCSVPriceData(text, (phase, current, total) => {
        setParseProgress({ phase, current, total });
      });

      setImportResult(result);

      if (result.records.length > 0) {
        setCSVRecords(result.records);
        setParseProgress({ phase: 'importing', current: 0, total: result.records.length });

        await importCSVPrices(result.records);

        setParseProgress({ phase: 'done', current: result.records.length, total: result.records.length });
      }
    } catch (err) {
      setImportResult({
        records: [],
        totalLines: 0,
        validLines: 0,
        skippedLines: 0,
        errors: [`文件读取失败: ${err instanceof Error ? err.message : String(err)}`],
      });
    } finally {
      setImporting(false);
      setTimeout(() => setParseProgress(null), 2000);
    }
  }, [importCSVPrices]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith('.csv') || file.type === 'text/csv')) {
      handleFile(file);
    }
  }, [handleFile]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [handleFile]);

  // ── 清除导入数据，恢复到 store 数据 ──
  const clearImport = useCallback(() => {
    setCSVRecords(null);
    setImportResult(null);
    setShowErrors(false);
  }, []);

  // ── ECharts: 各区域平均价格对比柱状图 ──
  const barChartOption: EChartsOption = useMemo(() => {
    const sortedRegions = [...regionStatsArray].sort((a, b) => a.avgPrice - b.avgPrice);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(22,32,44,0.95)',
        borderColor: 'rgba(102,192,244,0.2)',
        textStyle: { color: '#c7d5e0', fontSize: 12 },
        formatter: (params: unknown) => {
          const p = Array.isArray(params) ? params[0] : null;
          if (!p || typeof p !== 'object' || !('name' in p)) return '';
          const d = p as { name: string; value: number; dataIndex: number };
          const region = sortedRegions[d.dataIndex];
          return `<div style="font-size:12px">
            <strong>${d.name}</strong><br/>
            平均价格: ¥${d.value.toFixed(1)}<br/>
            可用游戏: ${region?.availableCount ?? '-'}<br/>
            最低价次数: ${region?.cheapestCount ?? '-'}
          </div>`;
        },
      },
      grid: { top: 15, right: 20, bottom: 40, left: 50 },
      xAxis: {
        type: 'category',
        data: sortedRegions.map((r) => r.name),
        axisLabel: { color: '#55606d', fontSize: 11, rotate: 30 },
        axisLine: { lineStyle: { color: 'rgba(102,192,244,0.1)' } },
      },
      yAxis: {
        type: 'value',
        name: 'CNY',
        nameTextStyle: { color: '#55606d', fontSize: 11 },
        axisLabel: { color: '#55606d', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(102,192,244,0.06)' } },
      },
      series: [
        {
          type: 'bar',
          data: sortedRegions.map((r) => r.avgPrice),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: '#66c0f4' },
                { offset: 1, color: '#1a9fff' },
              ],
            },
          },
          barMaxWidth: 36,
        },
      ],
    };
  }, [regionStatsArray]);

  // ── ECharts: 最低价区分布饼图 ──
  const pieChartOption: EChartsOption = useMemo(() => ({
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(22,32,44,0.95)',
      borderColor: 'rgba(102,192,244,0.2)',
      textStyle: { color: '#c7d5e0', fontSize: 12 },
    },
    series: [
      {
        type: 'pie',
        radius: ['42%', '70%'],
        center: ['50%', '50%'],
        padAngle: 2 as unknown as number,
        itemStyle: { borderRadius: 6 },
        label: {
          show: true,
          color: '#8b939c',
          fontSize: 11,
          formatter: '{b}\n{c} 款',
        },
        data: cheapestRanking.map((r) => ({
          value: r.cheapestCount,
          name: r.name,
        })),
        color: ['#66c0f4', '#10b981', '#a855f7', '#f59e0b', '#f43f5e', '#06b6d4', '#3b82f6', '#84cc16'],
      },
    ],
  }), [cheapestRanking]);

  // ── 获取游戏最低价 ──
  const getGameMinPrice = (record: CSVPriceRecord): number => {
    let min: number | null = null;
    for (const price of Object.values(record.regions)) {
      if (price !== null && (min === null || price < min)) {
        min = price;
      }
    }
    return min ?? 0;
  };

  // ── 获取游戏最低价区域 ──
  const getGameCheapestRegion = (record: CSVPriceRecord): string => {
    let minCode: string | null = null;
    let minPrice: number | null = null;
    for (const [code, price] of Object.entries(record.regions)) {
      if (price !== null && (minPrice === null || price < minPrice)) {
        minPrice = price;
        minCode = code;
      }
    }
    if (!minCode) return '-';
    const flag = REGION_FLAG_MAP[minCode] || REGION_FLAGS[minCode] || '';
    const name = REGION_NAME_MAP[minCode] || REGION_CODE_NAME[minCode] || minCode;
    return `${flag} ${name}`;
  };

  const hasData = data.length > 0;
  const isFromCSV = csvRecords !== null;

  return (
    <div className="space-y-6">
      {/* ── 文件上传区域 ── */}
      <ScrollReveal>
        <Card className={cn(
          'transition-colors',
          dragOver ? 'border-primary bg-primary/5' : '',
        )}>
          <CardContent className="py-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div
                className={cn(
                  'flex flex-1 items-center gap-3 rounded-lg border-2 border-dashed p-4 transition-colors cursor-pointer',
                  dragOver
                    ? 'border-primary bg-primary/5'
                    : 'border-muted-foreground/20 hover:border-primary/50 hover:bg-muted/30',
                  importing && 'opacity-50 pointer-events-none',
                )}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-blue">
                  <Upload size={18} className="text-white" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">
                    {importing ? '导入中...' : '拖放 CSV 文件到此处，或点击选择文件'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    支持 ALL.csv 格式，包含 16 个区域的价格数据
                  </p>
                  {parseProgress && (
                    <div className="mt-2">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{parseProgress.phase === 'parsing' ? '解析中' : parseProgress.phase === 'importing' ? '导入中' : '完成'}</span>
                        {parseProgress.total > 0 && (
                          <span>{parseProgress.current}/{parseProgress.total}</span>
                        )}
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-300"
                          style={{
                            width: parseProgress.total > 0
                              ? `${Math.round((parseProgress.current / parseProgress.total) * 100)}%`
                              : '100%',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={downloadCSVTemplate}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-muted"
                >
                  <FileDown size={13} />
                  下载模板
                </button>
                {hasData && (
                  <>
                    <button
                      onClick={() => exportPriceCSV(data)}
                      className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-muted"
                    >
                      <Download size={13} />
                      导出 CSV
                    </button>
                    {isFromCSV && (
                      <button
                        onClick={clearImport}
                        className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
                      >
                        <X size={13} />
                        清除导入
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {importResult && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-muted/50 p-3">
                {importResult.validLines > 0 ? (
                  <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0 text-success" />
                ) : (
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-destructive" />
                )}
                <div className="flex-1 text-xs">
                  <p className="font-medium">
                    解析完成：{importResult.validLines} 条有效记录
                    {importResult.skippedLines > 0 && `，跳过 ${importResult.skippedLines} 行`}
                  </p>
                  {importResult.errors.length > 0 && (
                    <div className="mt-1">
                      <button
                        onClick={() => setShowErrors(!showErrors)}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        {showErrors ? '收起' : '查看'} {importResult.errors.length} 个警告
                      </button>
                      {showErrors && (
                        <ul className="mt-1 space-y-0.5 text-muted-foreground">
                          {importResult.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* ── 无数据空状态 ── */}
      {!hasData && !importing && (
        <ScrollReveal>
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <FileSpreadsheet className="mb-4 h-16 w-16 text-muted-foreground/30" />
              <h3 className="mb-2 text-lg font-medium">导入 CSV 开始多区域比价</h3>
              <p className="mb-6 max-w-lg text-sm text-muted-foreground">
                上传 steam-price-tools 生成的 ALL.csv 文件，即可查看 16 个区域的价格对比、最低价区分布、差价排行等分析数据。
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:brightness-110"
                >
                  <Upload size={15} />
                  选择 CSV 文件
                </button>
                <button
                  onClick={downloadCSVTemplate}
                  className="inline-flex items-center gap-2 rounded-lg border border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <FileDown size={15} />
                  下载模板
                </button>
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* ── 概览卡片 ── */}
      {hasData && (
        <ScrollReveal>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <HoverCard glowColor="rgba(102,192,244,0.15)">
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-blue">
                    <Globe size={18} className="text-white" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-bold">
                  <AnimatedCounter to={summary.totalGames} suffix=" 款" duration={1.5} />
                </p>
                <p className="text-sm text-muted-foreground">
                  多区域比价{isFromCSV ? '' : '（已同步）'}
                </p>
              </div>
            </HoverCard>

            <HoverCard glowColor="rgba(16,185,129,0.15)">
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-emerald">
                    <TrendingDown size={18} className="text-white" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-bold">
                  <AnimatedCounter to={summary.totalSavings} prefix="¥" duration={1.5} />
                </p>
                <p className="text-sm text-muted-foreground">潜在节省</p>
              </div>
            </HoverCard>

            <HoverCard glowColor="rgba(168,85,247,0.15)">
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-purple">
                    <ArrowRightLeft size={18} className="text-white" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-bold">
                  <AnimatedCounter to={Math.round(summary.avgRegionDiff)} suffix="%" duration={1.5} />
                </p>
                <p className="text-sm text-muted-foreground">平均国区差价</p>
              </div>
            </HoverCard>

            <HoverCard glowColor="rgba(245,158,11,0.15)">
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-amber">
                    <MapPin size={18} className="text-white" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-bold">
                  {summary.mostCheapestRegion
                    ? `${REGION_FLAG_MAP[summary.mostCheapestRegion] || ''} ${REGION_NAME_MAP[summary.mostCheapestRegion] || summary.mostCheapestRegion}`
                    : '-'}
                </p>
                <p className="text-sm text-muted-foreground">最常最低价区</p>
              </div>
            </HoverCard>
          </div>
        </ScrollReveal>
      )}

      {/* ── 图表区域 ── */}
      {hasData && (
        <div className="grid gap-6 lg:grid-cols-2">
          <ScrollReveal delay={0.05}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 size={18} className="text-primary" />
                  各区域平均价格对比
                </CardTitle>
              </CardHeader>
              <CardContent>
                {regionStatsArray.length > 0 ? (
                  <ReactECharts option={barChartOption} style={{ height: 280 }} opts={{ renderer: 'svg' }} />
                ) : (
                  <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                    暂无区域数据
                  </div>
                )}
              </CardContent>
            </Card>
          </ScrollReveal>

          <ScrollReveal delay={0.1}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign size={18} className="text-success" />
                  最低价区分布
                </CardTitle>
              </CardHeader>
              <CardContent>
                {cheapestRanking.length > 0 ? (
                  <ReactECharts option={pieChartOption} style={{ height: 280 }} opts={{ renderer: 'svg' }} />
                ) : (
                  <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                    暂无数据
                  </div>
                )}
              </CardContent>
            </Card>
          </ScrollReveal>
        </div>
      )}

      {/* ── 最低价区排行榜 ── */}
      {hasData && (
        <ScrollReveal delay={0.15}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin size={18} className="text-warning" />
                最低价区排行
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {cheapestRanking.map((region, i) => (
                  <div
                    key={region.code}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border p-3',
                      i < 3
                        ? 'border-primary/30 bg-primary/5'
                        : 'border-border bg-background/50',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold',
                        i < 3 ? 'bg-primary/20 text-primary' : 'bg-secondary text-muted-foreground',
                      )}
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{region.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {region.cheapestCount} 款最低 &middot; 均价 ¥{region.avgPrice.toFixed(0)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* ── 游戏列表 ── */}
      {hasData && (
        <ScrollReveal delay={0.2}>
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Globe size={18} className="text-primary" />
                  多区域价格列表 ({filteredData.length})
                </CardTitle>
                <div className="flex items-center gap-3">
                  <div className="relative w-56">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="搜索游戏名称..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background py-1.5 pl-9 pr-3 text-xs outline-none focus:border-primary transition-colors"
                    />
                  </div>
                  <div className="flex rounded-lg border border-border bg-card p-1">
                    {[
                      { value: 'regionDiff' as const, label: '差价最大' },
                      { value: 'cnPrice' as const, label: '国区最低' },
                      { value: 'cheapest' as const, label: '全球最低' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => setSortBy(opt.value)}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                          sortBy === opt.value
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredData.length > 0 ? (
                <div className="space-y-2">
                  {visibleData.map((item) => {
                    const cnPrice = item.regions['CN'];
                    const minPrice = getGameMinPrice(item);
                    const cheapestRegion = getGameCheapestRegion(item);
                    const canSave = cnPrice !== null && cnPrice > minPrice;

                    return (
                      <div
                        key={item.appId}
                        className="card-hover rounded-lg border border-border bg-background/50 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={`https://cdn.akamai.steamstatic.com/steam/apps/${item.appId}/header.jpg`}
                            alt={item.gameName}
                            className="h-10 w-16 rounded object-cover flex-shrink-0"
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{item.gameName}</p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              {item.discount > 0 && (
                                <Badge variant="success" className="text-[10px]">
                                  -{item.discount}%
                                </Badge>
                              )}
                              {item.reviewRate > 0 && (
                                <span>{item.reviewRate}% 好评</span>
                              )}
                              {item.reviewCount > 0 && (
                                <span>{item.reviewCount.toLocaleString()} 评论</span>
                              )}
                            </div>
                          </div>

                          <div className="text-right hidden sm:block">
                            <p className="text-[10px] text-muted-foreground">国区</p>
                            <p className="text-sm font-bold">
                              {cnPrice !== null ? `¥${cnPrice.toFixed(1)}` : '锁区'}
                            </p>
                          </div>

                          <div className="text-right hidden sm:block">
                            <p className="text-[10px] text-muted-foreground">最低</p>
                            <p className="text-sm font-bold text-success">
                              ¥{minPrice.toFixed(1)}
                            </p>
                            <p className="text-[10px] text-muted-foreground">{cheapestRegion}</p>
                          </div>

                          {canSave && (
                            <div className="text-right">
                              <Badge variant="warning" className="text-[10px]">
                                省 ¥{(cnPrice! - minPrice).toFixed(1)}
                              </Badge>
                              {item.regionDiff > 0 && (
                                <p className="mt-0.5 text-[10px] text-muted-foreground">
                                  差价 {item.regionDiff.toFixed(0)}%
                                </p>
                              )}
                            </div>
                          )}

                          <a
                            href={`https://store.steampowered.com/app/${item.appId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                          >
                            <ExternalLink size={14} />
                          </a>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {REGION_DISPLAY_ORDER.map((code) => {
                            const price = item.regions[code];
                            if (price === undefined) return null;
                            const isLocked = price === null;
                            const isMin = price === minPrice;
                            const isCN = code === 'CN';
                            const flag = REGION_FLAG_MAP[code] || REGION_FLAGS[code] || '';

                            return (
                              <span
                                key={code}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px]',
                                  isLocked
                                    ? 'bg-secondary/50 text-muted-foreground line-through'
                                    : isMin
                                      ? 'bg-success/15 text-success font-medium'
                                      : isCN
                                        ? 'bg-primary/10 text-primary'
                                        : 'bg-secondary text-muted-foreground',
                                )}
                              >
                                {flag} {REGION_NAME_MAP[code] || code}
                                {isLocked ? '锁区' : `¥${price.toFixed(0)}`}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  {hasMore && (
                    <div
                      ref={loadMoreRef}
                      className="flex items-center justify-center py-4 text-sm text-muted-foreground"
                    >
                      {isLoadingMore ? (
                        <span className="inline-flex items-center gap-2">
                          <Loader2 size={16} className="animate-spin" /> 加载更多…
                        </span>
                      ) : (
                        <span>滚动加载更多</span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  {searchQuery ? '未找到匹配的游戏' : '暂无多区域价格数据'}
                </div>
              )}
            </CardContent>
          </Card>
        </ScrollReveal>
      )}
    </div>
  );
}
