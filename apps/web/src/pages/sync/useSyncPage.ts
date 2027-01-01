/**
 * useSyncPage — DataSyncPage 的自定义 Hook
 *
 * 从 DataSyncPage.tsx 中抽取的所有状态、副作用和业务逻辑。
 * 凭证（steamId / apiKey）直接从 useSettingsStore 读取，
 * 不再维护本地凭证状态。
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import {
  useSettingsStore,
  useGameStore,
  usePriceStore,
  useReviewStore,
} from '@/store';
import {
  SyncEngine,
  abortCurrentSync,
  loadSyncConfig,
  loadSyncStatus,
  loadSyncLogs,
  clearSyncLogs,
  addSyncLog,
  formatSyncTime,
  formatSyncDuration,
  type SyncConfig,
  type SyncResult,
  type SyncStatus,
  type SyncLogEntry,
  type SyncProgress,
  type MergeStrategy,
} from '@/services/sync/SyncEngine';
import {
  fetchExchangeRates,
  startAutoSync,
  stopAutoSync,
  isAutoSyncRunning,
  isRatesExpired,
  getLastUpdateTime,
  getCachedCurrencyCount,
  getAllRatesInfo,
  exportRatesToCSV,
  importRatesFromCSV,
  type RateInfo,
} from '@/services/exchange-rate-service';
import { DEFAULT_SYNC_REGIONS } from '@/lib/regionMapping';

export function useSyncPage() {
  // ─── Store ───
  const { settings } = useSettingsStore();
  const { games } = useGameStore();
  const { prices, syncMultiRegionPrices } = usePriceStore();
  const { reviews, syncReviews } = useReviewStore();

  // 凭证直接从 settingsStore 读取
  const steamId = settings.steam.steamId;
  const apiKey = settings.steam.apiKey;

  // ─── 全量同步状态 ───
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(null);
  const [mergeStrategy, setMergeStrategy] = useState<MergeStrategy>('max');

  // ─── 快速同步状态 ───
  const [priceSyncing, setPriceSyncing] = useState(false);
  const [priceProgress, setPriceProgress] = useState<{ done: number; total: number } | null>(null);
  const [reviewSyncing, setReviewSyncing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number } | null>(null);

  // 快速同步 AbortController 引用
  const priceAbortRef = useRef<AbortController | null>(null);
  const reviewAbortRef = useRef<AbortController | null>(null);

  // ─── 消息 ───
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // ─── 汇率状态 ───
  const [ratesInfo, setRatesInfo] = useState<RateInfo[]>([]);
  const [ratesExpired, setRatesExpired] = useState(false);
  const [rateCurrencyCount, setRateCurrencyCount] = useState(0);
  const [lastRateUpdate, setLastRateUpdate] = useState(0);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [ratesLoading, setRatesLoading] = useState(false);

  // ─── 日志 ───
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);

  // ─── 文件引用 ───
  const csvFileRef = useRef<HTMLInputElement>(null);

  // ═══ 初始化 ═══

  useEffect(() => {
    const init = async () => {
      const config = await loadSyncConfig();
      setSyncConfig(config);
      setMergeStrategy(config.mergeStrategy);

      const status = await loadSyncStatus();
      setSyncStatus(status);

      const logs = await loadSyncLogs(20);
      setSyncLogs(logs);

      setRatesExpired(isRatesExpired());
      setRateCurrencyCount(getCachedCurrencyCount());
      setLastRateUpdate(getLastUpdateTime());
      setAutoSyncEnabled(isAutoSyncRunning());
      setRatesInfo(getAllRatesInfo('steam'));
    };

    init();

    const timer = setInterval(async () => {
      const status = await loadSyncStatus();
      setSyncStatus(status);
      const logs = await loadSyncLogs(20);
      setSyncLogs(logs);
      setAutoSyncEnabled(isAutoSyncRunning());
    }, 30000);

    return () => clearInterval(timer);
  }, []);

  // ═══ 最后同步时间 ═══

  const lastSyncTimeDisplay = syncStatus && syncStatus.lastSyncTime > 0
    ? formatSyncTime(syncStatus.lastSyncTime)
    : '从未同步';

  // ═══ 全量同步 ═══

  const handleFullSync = useCallback(async () => {
    if (!steamId || !apiKey) {
      setMessage({ type: 'error', text: '请先在设置页面中填写 Steam ID 和 API Key' });
      return;
    }

    setSyncing(true);
    setSyncProgress(null);
    setSyncResult(null);
    setMessage(null);

    try {
      const engine = new SyncEngine(
        {
          steamId,
          apiKey,
          mode: 'full',
          mergeStrategy,
        },
        (p) => setSyncProgress(p),
      );

      const result = await engine.fullSync();
      setSyncResult(result);

      const status = await loadSyncStatus();
      setSyncStatus(status);
      const logs = await loadSyncLogs(20);
      setSyncLogs(logs);

      if (result.success) {
        setMessage({
          type: 'success',
          text: `全量同步完成：${result.stats.totalGames} 款游戏，耗时 ${formatSyncDuration(result.stats.duration)}`,
        });
      } else {
        const errMsg = result.errors[0]?.message || '同步失败';
        setMessage({ type: 'error', text: errMsg });
      }
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : '同步失败' });
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  }, [steamId, apiKey, mergeStrategy]);

  const handleCancelSync = useCallback(() => {
    abortCurrentSync();
    setMessage({ type: 'info', text: '正在取消同步...' });
  }, []);

  // ═══ 快速同步 — 价格 ═══

  const handlePriceSync = useCallback(async () => {
    if (priceSyncing) return;
    const appIds = games.map((g) => g.appId).filter((id): id is number => id != null);
    if (appIds.length === 0) {
      setMessage({ type: 'info', text: '没有游戏数据，请先执行全量同步' });
      return;
    }

    const abortCtrl = new AbortController();
    priceAbortRef.current = abortCtrl;

    setPriceSyncing(true);
    setPriceProgress({ done: 0, total: appIds.length });
    addSyncLog('info', `开始同步 ${appIds.length} 款游戏的多区域价格（${DEFAULT_SYNC_REGIONS.length} 个区域）...`);

    try {
      await syncMultiRegionPrices(appIds, DEFAULT_SYNC_REGIONS, {
        signal: abortCtrl.signal,
        onProgress: (done, total) => {
          setPriceProgress({ done, total });
          if (done % 20 === 0 || done === total) {
            addSyncLog('info', `价格同步进度: ${done}/${total}`);
          }
        },
      });
      const count = usePriceStore.getState().prices.length;
      addSyncLog('info', `价格同步完成，共 ${count} 条记录`);
      setMessage({ type: 'success', text: `价格同步完成，共 ${count} 条记录` });
    } catch (err) {
      if (abortCtrl.signal.aborted) {
        // 用户取消 — 已抓取的数据已按批次持久化
        const savedCount = usePriceStore.getState().prices.length;
        const done = priceProgress?.done ?? 0;
        addSyncLog('warn', `价格同步已取消，已保存 ${savedCount} 条记录（${done}/${appIds.length} 款游戏）`);
        setMessage({ type: 'info', text: `同步已取消，已保存 ${savedCount} 条价格数据` });
      } else {
        const msg = err instanceof Error ? err.message : '价格同步失败';
        addSyncLog('error', `价格同步失败: ${msg}`);
        setMessage({ type: 'error', text: `价格同步失败: ${msg}` });
      }
    } finally {
      priceAbortRef.current = null;
      setPriceSyncing(false);
      setPriceProgress(null);
    }
  }, [priceSyncing, games, syncMultiRegionPrices]);

  const handleCancelPriceSync = useCallback(() => {
    priceAbortRef.current?.abort();
    setMessage({ type: 'info', text: '正在取消价格同步...' });
  }, []);

  // ═══ 快速同步 — 评测 ═══

  const handleReviewSync = useCallback(async () => {
    if (reviewSyncing) return;
    const appIds = games.map((g) => g.appId).filter((id): id is number => id != null);
    if (appIds.length === 0) {
      setMessage({ type: 'info', text: '没有游戏数据，请先执行全量同步' });
      return;
    }

    const abortCtrl = new AbortController();
    reviewAbortRef.current = abortCtrl;

    setReviewSyncing(true);
    setReviewProgress({ done: 0, total: appIds.length });
    addSyncLog('info', `开始同步 ${appIds.length} 款游戏的评测数据...`);

    try {
      await syncReviews(
        appIds,
        (current, total) => {
          setReviewProgress({ done: current, total });
        },
        abortCtrl.signal,
      );
      const count = useReviewStore.getState().reviews.length;
      addSyncLog('info', `评测同步完成，共 ${count} 条记录`);
      setMessage({ type: 'success', text: `评测同步完成，共 ${count} 条记录` });
    } catch (err) {
      if (abortCtrl.signal.aborted) {
        const savedCount = useReviewStore.getState().reviews.length;
        const done = reviewProgress?.done ?? 0;
        addSyncLog('warn', `评测同步已取消，已保存 ${savedCount} 条记录（${done}/${appIds.length} 款游戏）`);
        setMessage({ type: 'info', text: `同步已取消，已保存 ${savedCount} 条评测数据` });
      } else {
        const msg = err instanceof Error ? err.message : '评测同步失败';
        addSyncLog('error', `评测同步失败: ${msg}`);
        setMessage({ type: 'error', text: `评测同步失败: ${msg}` });
      }
    } finally {
      reviewAbortRef.current = null;
      setReviewSyncing(false);
      setReviewProgress(null);
    }
  }, [reviewSyncing, games, syncReviews]);

  const handleCancelReviewSync = useCallback(() => {
    reviewAbortRef.current?.abort();
    setMessage({ type: 'info', text: '正在取消评测同步...' });
  }, []);

  // ═══ 汇率操作 ═══

  const handleFetchRates = useCallback(async () => {
    setRatesLoading(true);
    try {
      const rates = await fetchExchangeRates();
      if (rates) {
        setRatesInfo(getAllRatesInfo('steam'));
        setRatesExpired(false);
        setRateCurrencyCount(getCachedCurrencyCount());
        setLastRateUpdate(getLastUpdateTime());
        setMessage({ type: 'success', text: `汇率更新成功：${Object.keys(rates).length} 种货币` });
      } else {
        setMessage({ type: 'error', text: '汇率获取失败，请检查网络' });
      }
    } catch {
      setMessage({ type: 'error', text: '汇率获取失败' });
    } finally {
      setRatesLoading(false);
    }
  }, []);

  const handleToggleAutoSync = useCallback(() => {
    if (autoSyncEnabled) {
      stopAutoSync();
      setAutoSyncEnabled(false);
      setMessage({ type: 'info', text: '汇率自动同步已关闭' });
    } else {
      startAutoSync();
      setAutoSyncEnabled(true);
      setMessage({ type: 'info', text: '汇率自动同步已开启（每小时）' });
    }
  }, [autoSyncEnabled]);

  const handleExportRatesCsv = useCallback(() => {
    const csv = exportRatesToCSV();
    if (!csv) {
      setMessage({ type: 'error', text: '无汇率数据可导出' });
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exchange-rates-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage({ type: 'success', text: '汇率数据已导出为 CSV' });
  }, []);

  const handleImportRatesCsv = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const count = importRatesFromCSV(text);
        if (count > 0) {
          setRatesInfo(getAllRatesInfo('steam'));
          setRatesExpired(false);
          setRateCurrencyCount(getCachedCurrencyCount());
          setLastRateUpdate(getLastUpdateTime());
          setMessage({ type: 'success', text: `成功导入 ${count} 种货币汇率` });
        } else {
          setMessage({ type: 'error', text: 'CSV 格式不正确' });
        }
      } catch {
        setMessage({ type: 'error', text: '文件解析失败' });
      }
      if (csvFileRef.current) csvFileRef.current.value = '';
    },
    [],
  );

  // ═══ 日志 ═══

  const handleClearLogs = useCallback(async () => {
    await clearSyncLogs();
    setSyncLogs([]);
  }, []);

  // ═══ 高级设置 ═══

  const handleExportData = useCallback(async () => {
    try {
      const json = await SyncEngine.exportData();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `steam-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage({ type: 'success', text: '数据已导出' });
    } catch {
      setMessage({ type: 'error', text: '导出失败' });
    }
  }, []);

  const handleClearCache = useCallback(async () => {
    if (!confirm('确定要清除所有同步缓存数据吗？')) return;
    await SyncEngine.clearAllCache();
    setSyncResult(null);
    setMessage({ type: 'info', text: '缓存数据已清除' });
  }, []);

  // ═══ 进度计算值 ═══

  const progressText = syncProgress
    ? syncProgress.message
    : syncing
      ? '准备同步...'
      : '';

  const progressPercent = syncProgress?.percent ?? 0;

  // ═══ 返回值 ═══

  return {
    // 同步状态
    syncing,
    syncProgress,
    syncResult,
    syncStatus,
    syncConfig,
    mergeStrategy,
    setMergeStrategy,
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

    // 汇率
    ratesInfo,
    ratesExpired,
    rateCurrencyCount,
    lastRateUpdate,
    autoSyncEnabled,
    ratesLoading,
    handleFetchRates,
    handleToggleAutoSync,
    handleExportRatesCsv,
    handleImportRatesCsv,
    csvFileRef,

    // 日志
    syncLogs,
    handleClearLogs,

    // 高级
    handleExportData,
    handleClearCache,

    // 数据
    games,
    prices,
    reviews,
  };
}
