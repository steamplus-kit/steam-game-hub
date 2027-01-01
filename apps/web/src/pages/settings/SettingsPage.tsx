import {
  useSettingsStore,
  useGameStore,
  useTransactionStore,
  usePriceStore,
  useBadgeStore,
  useReviewStore,
} from '../../store';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Save,
  Key,
  Palette,
  Database,
  Bell,
  Globe,
  Shield,
  Info,
  Upload,
  RefreshCw,
  TrendingUp,
  History,
  Trash2,
  Gamepad2,
  Coins,
  Image,
  Users,
  Settings,
} from 'lucide-react';
import { isTauri, getTauriInvoke } from '../../lib/tauri';
import { getCurrentTenant } from '../../lib/tauri-commands';
import { useFamilyStore } from '../../store/familyStore';
import type { ImageCdnSource, CurrencyDetectionStrategy, DbMaintenanceConfig } from '../../store/settingsStore';
import { cn } from '../../lib/utils';
import { UnifiedImportModal } from '../../components/import';
import { AITestButton } from '../../components/AITestButton';
import { DataMigrationUI } from '../../components/DataMigrationUI';
import { NotificationSettingsPanel } from './NotificationSettingsPanel';
import { DEFAULT_SYNC_REGIONS, REGION_CODE_NAME } from '../../lib/regionMapping';
import {
  loadSyncConfig,
  saveSyncConfig,
  loadSyncLogs,
  clearSyncLogs,
  type MergeStrategy,
  type SyncLogEntry,
} from '../../services/sync/SyncEngine';

/** AI 模型供应商预设 */
const AI_PRESETS: Record<string, { protocol: 'openai' | 'gemini'; endpoint: string; model: string }> = {
  'OpenAI': {
    protocol: 'openai',
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  'Gemini': {
    protocol: 'gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    model: 'gemini-2.0-flash',
  },
  'DeepSeek': {
    protocol: 'openai',
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  'Moonshot (Kimi)': {
    protocol: 'openai',
    endpoint: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
  },
  'Qwen (通义千问)': {
    protocol: 'openai',
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-turbo',
  },
  'Zhipu (智谱)': {
    protocol: 'openai',
    endpoint: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
  },
  'SiliconFlow': {
    protocol: 'openai',
    endpoint: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
  },
  'Custom (自定义)': {
    protocol: 'openai',
    endpoint: '',
    model: '',
  },
};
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
} from '../../services/exchange-rate-service';

export default function SettingsPage() {
  const { settings, updateSettings } = useSettingsStore();
  const { games } = useGameStore();
  const { transactions } = useTransactionStore();
  const [localSettings, setLocalSettings] = useState(settings);
  const [activeTab, setActiveTab] = useState<
    'api' | 'sync' | 'view' | 'game' | 'data' | 'notification' | 'about'
  >('api');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [clearStatus, setClearStatus] = useState<'idle' | 'clearing' | 'done'>('idle');

  // ─── 同步设置状态 ───
  const [mergeStrategyLocal, setMergeStrategyLocal] = useState<MergeStrategy>('max');
  const initializedRef = useRef(false);

  // ─── 汇率状态 ───
  const [ratesInfo, setRatesInfo] = useState<RateInfo[]>([]);
  const [ratesExpired, setRatesExpired] = useState(false);
  const [rateCurrencyCount, setRateCurrencyCount] = useState(0);
  const [lastRateUpdate, setLastRateUpdate] = useState(0);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [ratesLoading, setRatesLoading] = useState(false);
  const csvFileRef = useRef<HTMLInputElement>(null);

  // ─── 同步日志状态 ───
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);

  // ─── 分项清除状态 ───
  const [clearPricesConfirm, setClearPricesConfirm] = useState(false);
  const [clearReviewsConfirm, setClearReviewsConfirm] = useState(false);
  
  // ─── 数据库维护配置状态 ───
  const [dbMaintenanceConfig, setDbMaintenanceConfig] = useState<DbMaintenanceConfig>({
    enabled: false,
    hour: 3,
    vacuum: true,
    analyze: true,
    integrityCheck: true,
  });
  const [dbMaintenanceLoading, setDbMaintenanceLoading] = useState(false);
  const [dbHealthStatus, setDbHealthStatus] = useState<any>(null);

  // ═══ 初始化加载 mergeStrategy ═══

  useEffect(() => {
    const loadConfig = async () => {
      const config = await loadSyncConfig();
      setMergeStrategyLocal(config.mergeStrategy);
      initializedRef.current = true;
    };
    loadConfig();
  }, []);

  // ═══ 保存 mergeStrategy（跳过初始化） ═══

  useEffect(() => {
    if (!initializedRef.current) return;
    const saveConfig = async () => {
      const config = await loadSyncConfig();
      await saveSyncConfig({ ...config, mergeStrategy: mergeStrategyLocal });
    };
    saveConfig();
  }, [mergeStrategyLocal]);

  // ═══ 初始化加载数据库维护配置 ═══

  useEffect(() => {
    const loadDbMaintenanceConfig = async () => {
      if (!isTauri()) return; // 非 Tauri 环境跳过
      try {
        const invoke = await getTauriInvoke();
        if (!invoke) return;
        const config = await invoke<DbMaintenanceConfig>('get_db_maintenance_config');
        setDbMaintenanceConfig(config);
      } catch (err) {
        console.error('Failed to load db maintenance config:', err);
      }
    };
    loadDbMaintenanceConfig();
  }, []);

  // ═══ 数据管理 Tab 激活时加载数据库健康状态 ═══

  useEffect(() => {
    if (activeTab !== 'data') return;
    const loadDbHealth = async () => {
      if (!isTauri()) return; // 非 Tauri 环境跳过
      try {
        const invoke = await getTauriInvoke();
        if (!invoke) return;
        const health = await invoke<Record<string, unknown>>('db_get_health');
        setDbHealthStatus(health);
      } catch (err) {
        console.error('Failed to load db health:', err);
      }
    };
    loadDbHealth();
  }, [activeTab]);

  // ═══ 保存数据库维护配置 ═══

  const handleSaveDbMaintenance = useCallback(async () => {
    if (!isTauri()) return;
    setDbMaintenanceLoading(true);
    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;
      await invoke('update_db_maintenance_config', { config: dbMaintenanceConfig });
    } catch (err) {
      console.error('Failed to save db maintenance config:', err);
    } finally {
      setDbMaintenanceLoading(false);
    }
  }, [dbMaintenanceConfig]);

  // ═══ 手动执行数据库维护 ═══

  const handleRunMaintenance = useCallback(async (type: 'checkpoint' | 'analyze' | 'vacuum' | 'integrity_check') => {
    if (!isTauri()) {
      alert('数据库维护功能仅在桌面应用环境中可用');
      return;
    }
    try {
      const invoke = await getTauriInvoke();
      if (!invoke) return;
      if (type === 'integrity_check') {
        const result = await invoke<boolean>('db_integrity_check');
        alert(result ? '数据库完整性检查通过' : '数据库完整性检查失败');
      } else if (type === 'checkpoint') {
        await invoke('db_checkpoint');
        alert('WAL 检查点执行完成');
      } else if (type === 'analyze') {
        await invoke('db_analyze');
        alert('ANALYZE 执行完成');
      } else if (type === 'vacuum') {
        await invoke('db_vacuum');
        alert('VACUUM 执行完成');
      }
      // 刷新健康状态
      const health = await invoke<Record<string, unknown>>('db_get_health');
      setDbHealthStatus(health);
    } catch (err) {
      console.error('Maintenance operation failed:', err);
      alert('维护操作失败: ' + err);
    }
  }, []);

  // ═══ 同步设置 Tab 激活时加载数据 ═══

  useEffect(() => {
    if (activeTab !== 'sync') return;

    const loadSyncData = async () => {
      const logs = await loadSyncLogs(50);
      setSyncLogs(logs);
      setRatesExpired(isRatesExpired());
      setRateCurrencyCount(getCachedCurrencyCount());
      setLastRateUpdate(getLastUpdateTime());
      setAutoSyncEnabled(isAutoSyncRunning());
      setRatesInfo(getAllRatesInfo('steam'));
    };
    loadSyncData();
  }, [activeTab]);

  // ═══ 通用操作 ═══

  const handleSave = async () => {
    setSaveStatus('saving');
    await updateSettings(localSettings);
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus('idle'), 2000);
  };

  const handleExportData = () => {
    const data = {
      games,
      transactions,
      settings: localSettings,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `steam-hub-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearAllData = async () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    setClearStatus('clearing');
    try {
      await Promise.all([
        useGameStore.getState().clearAll(),
        useTransactionStore.getState().clearAll(),
        usePriceStore.getState().clearAll(),
        useBadgeStore.getState().clearAll(),
      ]);
      setClearStatus('done');
      setTimeout(() => {
        setClearStatus('idle');
        setClearConfirm(false);
      }, 2000);
    } catch (err) {
      console.error('清除数据失败:', err);
      setClearStatus('idle');
      setClearConfirm(false);
    }
  };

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
      }
    } catch {
      console.error('汇率获取失败');
    } finally {
      setRatesLoading(false);
    }
  }, []);

  const handleToggleAutoSync = useCallback(() => {
    if (autoSyncEnabled) {
      stopAutoSync();
      setAutoSyncEnabled(false);
    } else {
      startAutoSync();
      setAutoSyncEnabled(true);
    }
  }, [autoSyncEnabled]);

  const handleExportRatesCsv = useCallback(() => {
    const csv = exportRatesToCSV();
    if (!csv) return;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exchange-rates-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
        }
      } catch {
        console.error('汇率 CSV 解析失败');
      }
      if (csvFileRef.current) csvFileRef.current.value = '';
    },
    [],
  );

  // ═══ 同步日志操作 ═══

  const handleClearLogs = useCallback(async () => {
    await clearSyncLogs();
    setSyncLogs([]);
  }, []);

  // ═══ 同步数据管理 ═══

  const handleExportSyncData = useCallback(async () => {
    const { SyncEngine } = await import('../../services/sync/SyncEngine');
    const json = await SyncEngine.exportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `steam-data-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleClearSyncCache = useCallback(async () => {
    if (!confirm('确定要清除所有同步缓存数据吗？此操作不可撤销。')) return;
    const { SyncEngine } = await import('../../services/sync/SyncEngine');
    await SyncEngine.clearAllCache();
    await Promise.all([
      useGameStore.getState().clearAll(),
      usePriceStore.getState().clearAll(),
      useReviewStore.getState().clearAll(),
    ]);
  }, []);

  // ═══ 分项清除操作 ═══

  const handleClearPricesOnly = useCallback(async () => {
    if (!clearPricesConfirm) {
      setClearPricesConfirm(true);
      return;
    }
    await usePriceStore.getState().clearAll();
    setClearPricesConfirm(false);
  }, [clearPricesConfirm]);

  const handleClearReviewsOnly = useCallback(async () => {
    if (!clearReviewsConfirm) {
      setClearReviewsConfirm(true);
      return;
    }
    await useReviewStore.getState().clearAll();
    setClearReviewsConfirm(false);
  }, [clearReviewsConfirm]);

  // ═══ Tab 定义 ═══

  const tabs = [
    { key: 'api', label: 'API 配置', icon: Key },
    { key: 'sync', label: '同步设置', icon: RefreshCw },
    { key: 'view', label: '视图偏好', icon: Palette },
    { key: 'game', label: '游戏与货币', icon: Coins },
    { key: 'notification', label: '通知', icon: Bell },
    { key: 'data', label: '数据管理', icon: Database },
    { key: 'about', label: '关于', icon: Info },
  ] as const;

  // ═══ 数据统计（useMemo 缓存，避免大数组每次渲染都 reduce） ═══

  const dataStats = useMemo(() => {
    const totalPlaytimeHours = Math.round(
      games.reduce((sum, g) => sum + (g.playtime || 0), 0) / 60,
    );
    const totalSpending = transactions
      .reduce((sum, t) => sum + (parseFloat(t.total) || 0), 0)
      .toFixed(0);
    return {
      gameCount: games.length,
      transactionCount: transactions.length,
      totalPlaytimeHours,
      totalSpending,
    };
  }, [games, transactions]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">设置</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            配置 API Key、同步策略、视图偏好与数据管理
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={saveStatus === 'saving'}
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors',
            saveStatus === 'saved'
              ? 'bg-success text-white'
              : 'bg-primary text-primary-foreground hover:bg-primary/90',
          )}
        >
          <Save size={16} />
          {saveStatus === 'saving' ? '保存中...' : saveStatus === 'saved' ? '已保存' : '保存'}
        </button>
      </div>

      {/* Tab 切换 */}
      <div className="flex rounded-xl border border-border bg-card p-1">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              activeTab === key
                ? 'bg-primary text-primary-foreground'
                : 'hover:bg-accent',
            )}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {/* ═══════════════════════════════════════
          API 配置
         ═══════════════════════════════════════ */}
      {activeTab === 'api' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Key size={20} />
              Steam API 配置
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              配置 Steam API 以同步游戏库、好友列表等数据
            </p>
            <div className="mt-4 space-y-4">
              <div>
                <label className="text-sm font-medium">Steam API Key</label>
                <input
                  type="password"
                  value={localSettings.steam.apiKey || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      steam: { ...localSettings.steam, apiKey: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="输入 Steam API Key"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  可从 https://steamcommunity.com/dev/apikey 获取
                </p>
              </div>
              <div>
                <label className="text-sm font-medium">Steam ID</label>
                <input
                  type="text"
                  value={localSettings.steam.steamId || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      steam: { ...localSettings.steam, steamId: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="输入 Steam ID (例如: 76561198000000000)"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Globe size={20} />
              AI 服务配置
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              配置 AI 服务以启用智能分析功能，支持 OpenAI 兼容的模型服务
            </p>
            <div className="mt-4 space-y-4">
              {/* 快速选择预设 */}
              <div>
                <label className="text-sm font-medium">快速选择供应商</label>
                <select
                  onChange={(e) => {
                    const preset = AI_PRESETS[e.target.value];
                    if (preset) {
                      setLocalSettings({
                        ...localSettings,
                        ai: {
                          ...localSettings.ai,
                          provider: preset.protocol,
                          apiEndpoint: preset.endpoint,
                          modelName: preset.model,
                        },
                      });
                    }
                  }}
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                >
                  <option value="">-- 选择供应商预设 --</option>
                  {Object.keys(AI_PRESETS).map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>

              {/* API 协议 */}
              <div>
                <label className="text-sm font-medium">API 协议</label>
                <div className="mt-2 flex gap-2">
                  {(['openai', 'gemini'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() =>
                        setLocalSettings({
                          ...localSettings,
                          ai: { ...localSettings.ai, provider: p },
                        })
                      }
                      className={cn(
                        'rounded-lg border px-4 py-2 text-sm transition-colors',
                        localSettings.ai.provider === p
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background hover:bg-accent',
                      )}
                    >
                      {p === 'openai' ? 'OpenAI 兼容' : 'Gemini'}
                    </button>
                  ))}
                </div>
              </div>

              {/* API Key */}
              <div>
                <label className="text-sm font-medium">API Key</label>
                <input
                  type="password"
                  value={localSettings.ai.openaiApiKey || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      ai: { ...localSettings.ai, openaiApiKey: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="输入 API Key"
                />
              </div>

              {/* API 端点 */}
              <div>
                <label className="text-sm font-medium">API 端点地址</label>
                <input
                  type="text"
                  value={localSettings.ai.apiEndpoint || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      ai: { ...localSettings.ai, apiEndpoint: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="https://api.openai.com/v1"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  支持 OpenAI 兼容的服务地址（如 DeepSeek、Moonshot、通义千问等）
                </p>
              </div>

              {/* 模型名称 */}
              <div>
                <label className="text-sm font-medium">模型名称</label>
                <input
                  type="text"
                  value={localSettings.ai.modelName || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      ai: { ...localSettings.ai, modelName: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="gpt-4o-mini"
                />
              </div>

              {/* 连接测试 */}
              <AITestButton apiKey={localSettings.ai.openaiApiKey} endpoint={localSettings.ai.apiEndpoint} model={localSettings.ai.modelName} provider={localSettings.ai.provider} />

              {/* ITAD API Key */}
              <div>
                <label className="text-sm font-medium">ITAD API Key</label>
                <input
                  type="password"
                  value={localSettings.integration.itadApiKey || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      integration: { ...localSettings.integration, itadApiKey: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="输入 IsThereAnyDeal API Key（可选）"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  用于获取游戏历史价格和低价信息
                </p>
              </div>

              {/* ExchangeRate API Key */}
              <div>
                <label className="text-sm font-medium">汇率 API Key</label>
                <input
                  type="password"
                  value={localSettings.integration.exchangeRateApiKey || ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      integration: { ...localSettings.integration, exchangeRateApiKey: e.target.value },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                  placeholder="输入 ExchangeRate-API Key（可选）"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  留空时使用免密钥的公共汇率源
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════
          同步设置（新增）
         ═══════════════════════════════════════ */}
      {activeTab === 'sync' && (
        <div className="space-y-6">
          {/* 区块 1：合并策略 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <RefreshCw size={20} />
              同步合并策略
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              控制同步时如何处理已存在的数据
            </p>
            <div className="mt-4 space-y-4">
              {/* 合并策略选择 */}
              <div>
                <label className="text-sm font-medium">游玩时长合并策略</label>
                <p className="mb-2 text-xs text-muted-foreground">
                  当游戏已存在时，如何合并游玩时长数据
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: 'max', label: '取最大值', desc: '保留更高的游玩时长（推荐）' },
                      { key: 'sum', label: '累加时长', desc: '将新旧时长相加' },
                      { key: 'replace', label: '替换为新', desc: '直接使用最新同步的值' },
                      { key: 'keep-old', label: '保留旧值', desc: '忽略新数据，保留原有值' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setMergeStrategyLocal(s.key)}
                      title={s.desc}
                      className={cn(
                        'rounded-lg border px-4 py-2 text-sm transition-colors',
                        mergeStrategyLocal === s.key
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background hover:bg-accent',
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 自动识别提示 */}
              <div className="rounded-lg bg-blue-500/10 p-3 text-sm text-blue-600">
                <p className="font-medium">自动识别合并与追加</p>
                <p className="mt-1 text-xs">
                  同一来源（如 Steam API）的数据会自动合并；不同来源（如 JSON
                  导入）的数据会自动追加，不会覆盖已有数据。
                </p>
              </div>

              {/* 同步区域显示 */}
              <div>
                <label className="text-sm font-medium">价格同步区域</label>
                <p className="mb-2 text-xs text-muted-foreground">
                  当前同步 {DEFAULT_SYNC_REGIONS.length} 个低价区域的价格
                </p>
                <div className="flex flex-wrap gap-2">
                  {DEFAULT_SYNC_REGIONS.map((code) => (
                    <span
                      key={code}
                      className="rounded-lg border border-border bg-background px-3 py-1 text-xs"
                    >
                      {REGION_CODE_NAME[code] || code}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 区块 2：汇率管理 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <TrendingUp size={20} />
              汇率管理
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              管理多货币汇率缓存，支持自动同步与 CSV 导入导出
            </p>
            <div className="mt-4 space-y-4">
              {/* 汇率状态卡片 */}
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-primary/10 p-3 text-center">
                  <p className="text-xl font-bold">{rateCurrencyCount}</p>
                  <p className="text-xs text-muted-foreground">已缓存货币</p>
                </div>
                <div className="rounded-lg bg-blue-500/10 p-3 text-center">
                  <p className="text-xs font-medium">
                    {lastRateUpdate
                      ? new Date(lastRateUpdate).toLocaleString('zh-CN')
                      : '从未更新'}
                  </p>
                  <p className="text-xs text-muted-foreground">上次更新</p>
                </div>
                <div className="rounded-lg bg-green-500/10 p-3 text-center">
                  <p className="text-xs font-medium">{ratesExpired ? '已过期' : '有效'}</p>
                  <p className="text-xs text-muted-foreground">缓存状态</p>
                </div>
                <div className="rounded-lg bg-orange-500/10 p-3 text-center">
                  <p className="text-xs font-medium">{autoSyncEnabled ? '运行中' : '已停止'}</p>
                  <p className="text-xs text-muted-foreground">自动同步</p>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleToggleAutoSync}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm transition-colors',
                    autoSyncEnabled
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background hover:bg-accent',
                  )}
                >
                  <RefreshCw
                    size={14}
                    className={autoSyncEnabled ? 'animate-spin' : ''}
                  />
                  {autoSyncEnabled ? '自动同步中' : '开启自动同步'}
                </button>
                <button
                  onClick={handleFetchRates}
                  disabled={ratesLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent disabled:opacity-50"
                >
                  {ratesLoading ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <TrendingUp size={14} />
                  )}
                  更新汇率
                </button>
                <button
                  onClick={handleExportRatesCsv}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  导出 CSV
                </button>
                <label className="cursor-pointer">
                  <input
                    ref={csvFileRef}
                    type="file"
                    accept=".csv"
                    onChange={handleImportRatesCsv}
                    className="hidden"
                  />
                  <span className="inline-block rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent">
                    导入 CSV
                  </span>
                </label>
              </div>

              {/* 汇率表 */}
              {ratesInfo.length > 0 && (
                <div className="max-h-[300px] overflow-y-auto rounded-lg border border-border/50">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-card">
                      <tr className="border-b border-border">
                        <th className="py-2 pl-3 text-left font-medium text-muted-foreground">
                          货币
                        </th>
                        <th className="py-2 text-left font-medium text-muted-foreground">
                          地区
                        </th>
                        <th className="py-2 pr-3 text-right font-medium text-muted-foreground">
                          1 单位 = CNY
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ratesInfo.map((rate) => (
                        <tr key={rate.code} className="border-b border-border/50">
                          <td className="py-1.5 pl-3 font-mono font-medium">{rate.code}</td>
                          <td className="py-1.5 text-muted-foreground">{rate.region}</td>
                          <td className="py-1.5 pr-3 text-right font-mono">
                            {rate.rateToCNY.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* 区块 3：同步日志 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <History size={20} />
              同步日志
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              最近的同步操作记录
            </p>
            <div className="mt-4 space-y-3">
              {syncLogs.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">暂无同步日志</p>
              ) : (
                <div className="max-h-[400px] space-y-1.5 overflow-y-auto">
                  {syncLogs.map((log) => (
                    <div
                      key={log.id}
                      className={cn(
                        'flex items-start gap-2 rounded-lg p-2 text-sm',
                        log.level === 'error'
                          ? 'bg-red-500/10'
                          : log.level === 'warn'
                            ? 'bg-yellow-500/10'
                            : 'bg-card',
                      )}
                    >
                      {log.level === 'error' && (
                        <span className="mt-0.5 shrink-0 text-xs text-red-500">!</span>
                      )}
                      {log.level === 'warn' && (
                        <span className="mt-0.5 shrink-0 text-xs text-yellow-500">!</span>
                      )}
                      {log.level === 'info' && (
                        <span className="mt-0.5 shrink-0 text-xs text-green-500">i</span>
                      )}
                      <div className="flex-1">
                        <p className="leading-snug">{log.message}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(log.timestamp).toLocaleString('zh-CN')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {syncLogs.length > 0 && (
                <div className="flex justify-end">
                  <button
                    onClick={handleClearLogs}
                    className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                  >
                    <Trash2 size={14} />
                    清除日志
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════
          视图偏好
         ═══════════════════════════════════════ */}
      {activeTab === 'view' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Palette size={20} />
              界面设置
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="text-sm font-medium">默认视图模式</label>
                <select
                  value={localSettings.ui.defaultViewMode || 'card'}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      ui: {
                        ...localSettings.ui,
                        defaultViewMode: e.target.value as 'card' | 'list',
                      },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                >
                  <option value="card">卡片视图</option>
                  <option value="list">列表视图</option>
                </select>
              </div>
              <div>
                <label className="text-sm font-medium">主题</label>
                <select
                  value={localSettings.ui.theme || 'dark'}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      ui: {
                        ...localSettings.ui,
                        theme: e.target.value as 'light' | 'dark' | 'system',
                      },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                >
                  <option value="light">浅色</option>
                  <option value="dark">深色</option>
                  <option value="system">跟随系统</option>
                </select>
              </div>
              <div>
                <label className="text-sm font-medium">语言</label>
                <select
                  value={localSettings.ui.language || 'zh-CN'}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      ui: {
                        ...localSettings.ui,
                        language: e.target.value as 'zh-CN' | 'en-US',
                      },
                    })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-4 text-sm"
                >
                  <option value="zh-CN">简体中文</option>
                  <option value="en-US">English</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Bell size={20} />
              通知设置
            </h2>
            <div className="mt-4">
              <p className="text-sm text-muted-foreground">
                通知设置已迁移至独立的「通知」标签页，支持价格变动、游戏打折、卡牌挂卡、好友游玩等场景的精细化配置。
              </p>
              <button
                onClick={() => setActiveTab('notification')}
                className="mt-3 flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Bell size={14} />
                前往通知设置
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════
          游戏与货币（新增）
         ═══════════════════════════════════════ */}
      {activeTab === 'game' && (
        <div className="space-y-6">
          {/* 多货币配置 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Coins size={20} />
              多货币配置
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              设置主货币和检测策略，影响消费分析中的货币转换
            </p>
            <div className="mt-4 space-y-4">
              {/* 主货币 */}
              <div>
                <label className="text-sm font-medium">主货币</label>
                <p className="mb-2 text-xs text-muted-foreground">
                  用于汇总统计和图表显示的基础货币
                </p>
                <select
                  value={settings.currency?.primaryCurrency || 'CNY'}
                  onChange={(e) =>
                    updateSettings({
                      currency: {
                        ...settings.currency!,
                        primaryCurrency: e.target.value,
                      },
                    })
                  }
                  className="w-full max-w-xs rounded-lg border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="CNY">🇨🇳 CNY - 人民币</option>
                  <option value="USD">🇺🇸 USD - 美元</option>
                  <option value="EUR">🇪🇺 EUR - 欧元</option>
                  <option value="GBP">🇬🇧 GBP - 英镑</option>
                  <option value="JPY">🇯🇵 JPY - 日元</option>
                  <option value="KRW">🇰🇷 KRW - 韩元</option>
                  <option value="TWD">🇹🇼 TWD - 新台币</option>
                  <option value="HKD">🇭🇰 HKD - 港币</option>
                </select>
              </div>

              {/* 检测策略 */}
              <div>
                <label className="text-sm font-medium">主货币自动检测策略</label>
                <p className="mb-2 text-xs text-muted-foreground">
                  当导入多货币数据时，如何自动确定主货币
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: 'latest_record', label: '最新记录', desc: '使用最近一笔交易的货币' },
                      { key: 'most_frequent', label: '最高频次', desc: '使用交易笔数最多的货币' },
                      { key: 'highest_amount', label: '最大金额', desc: '使用消费总额最高的货币' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.key}
                      onClick={() =>
                        updateSettings({
                          currency: {
                            ...settings.currency!,
                            detectionStrategy: s.key as CurrencyDetectionStrategy,
                          },
                        })
                      }
                      title={s.desc}
                      className={cn(
                        'rounded-lg border px-4 py-2 text-sm transition-colors',
                        (settings.currency?.detectionStrategy || 'latest_record') === s.key
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background hover:bg-accent',
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 游戏封面来源 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Image size={20} />
              游戏封面来源
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              选择游戏封面图的 CDN 源，切换后立即生效
            </p>
            <div className="mt-4">
              <div className="flex flex-wrap gap-3">
                {(
                  [
                    { key: 'akamai', label: 'Akamai', desc: '默认 CDN，全球覆盖广' },
                    { key: 'fastly', label: 'Fastly', desc: '备选 CDN，部分地区更快' },
                  ] as const
                ).map((cdn) => (
                  <button
                    key={cdn.key}
                    onClick={() =>
                      updateSettings({
                        library: {
                          ...settings.library!,
                          imageCdnSource: cdn.key as ImageCdnSource,
                        },
                      })
                    }
                    className={cn(
                      'rounded-lg border px-5 py-3 text-sm transition-colors',
                      (settings.library?.imageCdnSource || 'akamai') === cdn.key
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background hover:bg-accent',
                    )}
                  >
                    <span className="font-medium">{cdn.label}</span>
                    <span className="ml-2 text-xs opacity-70">{cdn.desc}</span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                当前:{' '}
                {settings.library?.imageCdnSource === 'fastly'
                  ? 'shared.fastly.steamstatic.com'
                  : 'shared.akamai.steamstatic.com'}
              </p>
            </div>
          </div>

          {/* 家庭组游戏合并 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Users size={20} />
              家庭组游戏合并
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              控制家庭组共享游戏是否合并到游戏库中
            </p>
            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-border bg-background p-4">
                <div>
                  <p className="text-sm font-medium">合并家庭组共享游戏</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    开启后，家庭组成员共享的游戏将合并显示在游戏库中
                  </p>
                </div>
                <button
                  onClick={() =>
                    updateSettings({
                      library: {
                        ...settings.library!,
                        mergeFamilyGames: !settings.library?.mergeFamilyGames,
                      },
                    })
                  }
                  className={cn(
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    settings.library?.mergeFamilyGames !== false
                      ? 'bg-primary'
                      : 'bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-4 w-4 rounded-full bg-white transition-transform',
                      settings.library?.mergeFamilyGames !== false
                        ? 'translate-x-6'
                        : 'translate-x-1',
                    )}
                  />
                </button>
              </div>

              {/* 家庭组状态提示 */}
              <FamilyStatusHint />

              <div className="rounded-lg bg-blue-500/10 p-3 text-sm text-blue-600">
                <p className="font-medium">合并策略说明</p>
                <ul className="mt-1 list-disc list-inside text-xs space-y-0.5">
                  <li>
                    <strong>开启（默认）</strong>：游戏库显示自己的游戏 + 家庭组共享游戏
                  </li>
                  <li>
                    <strong>关闭</strong>：游戏库仅显示自己购买及入库的游戏
                  </li>
                  <li>设置变更后需刷新页面生效</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════
          通知设置
         ═══════════════════════════════════════ */}
      {activeTab === 'notification' && (
        <NotificationSettingsPanel />
      )}

      {/* ═══════════════════════════════════════
          数据管理（增强）
         ═══════════════════════════════════════ */}
      {activeTab === 'data' && (
        <div className="space-y-6">
          {/* 数据统计 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Database size={20} />
              数据统计
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-lg bg-accent p-4 text-center">
                <p className="text-2xl font-bold">{dataStats.gameCount}</p>
                <p className="text-xs text-muted-foreground">游戏数量</p>
              </div>
              <div className="rounded-lg bg-accent p-4 text-center">
                <p className="text-2xl font-bold">{dataStats.transactionCount}</p>
                <p className="text-xs text-muted-foreground">消费记录</p>
              </div>
              <div className="rounded-lg bg-accent p-4 text-center">
                <p className="text-2xl font-bold">{dataStats.totalPlaytimeHours}h</p>
                <p className="text-xs text-muted-foreground">总时长</p>
              </div>
              <div className="rounded-lg bg-accent p-4 text-center">
                <p className="text-2xl font-bold">¥{dataStats.totalSpending}</p>
                <p className="text-xs text-muted-foreground">总消费</p>
              </div>
            </div>
          </div>

          {/* 数据操作 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Shield size={20} />
              数据操作
            </h2>
            <div className="mt-4 space-y-4">
              <button
                onClick={handleExportData}
                className="w-full rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
              >
                导出数据备份
              </button>
              <button
                onClick={() => setImportModalOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
              >
                <Upload size={16} />
                导入数据
              </button>
            </div>
          </div>

          {/* 新增：V2 数据迁移（仅 Tauri 环境显示） */}
          {isTauri() && (
            <div className="rounded-xl border border-border bg-card p-6">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Database size={20} />
                数据迁移 (V2 SQLite)
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                将 IndexedDB 中的旧数据迁移到 V2 SQLite 数据库。迁移后可通过 V2 Store 访问。
              </p>
              <div className="mt-4">
                <DataMigrationUI
                  platform={getCurrentTenant().platform}
                  userId={getCurrentTenant().userId}
                />
              </div>
            </div>
          )}

          {/* 新增：同步数据管理 */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Gamepad2 size={20} />
              同步数据管理
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">管理通过 Steam API 同步的数据</p>
            <div className="mt-4 space-y-4">
              <button
                onClick={handleExportSyncData}
                className="w-full rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
              >
                导出同步数据（JSON）
              </button>
              <button
                onClick={handleClearSyncCache}
                className="w-full rounded-lg border border-danger bg-background px-4 py-2 text-sm text-danger hover:bg-danger/10"
              >
                清除同步缓存
              </button>
            </div>
          </div>

          {/* 新增：数据库维护配置（仅 Tauri 环境显示） */}
          {isTauri() && (
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Settings size={20} />
              数据库维护
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              配置自动维护计划，优化数据库性能和存储空间
            </p>
            <div className="mt-4 space-y-4">
              {/* 启用开关 */}
              <div className="flex items-center justify-between rounded-lg border border-border bg-background p-4">
                <div>
                  <p className="text-sm font-medium">启用自动维护</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    自动执行定期维护任务，保持数据库健康
                  </p>
                </div>
                <button
                  onClick={() =>
                    setDbMaintenanceConfig({
                      ...dbMaintenanceConfig,
                      enabled: !dbMaintenanceConfig.enabled,
                    })
                  }
                  className={cn(
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    dbMaintenanceConfig.enabled ? 'bg-primary' : 'bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-4 w-4 rounded-full bg-white transition-transform',
                      dbMaintenanceConfig.enabled ? 'translate-x-6' : 'translate-x-1',
                    )}
                  />
                </button>
              </div>

              {/* 维护时间 */}
              {dbMaintenanceConfig.enabled && (
                <div>
                  <label className="text-sm font-medium">维护执行时间</label>
                  <p className="mb-2 text-xs text-muted-foreground">
                    选择每天执行维护检查的时间
                  </p>
                  <select
                    value={dbMaintenanceConfig.hour}
                    onChange={(e) =>
                      setDbMaintenanceConfig({
                        ...dbMaintenanceConfig,
                        hour: parseInt(e.target.value),
                      })
                    }
                    className="w-full max-w-xs rounded-lg border border-border bg-background px-3 py-2 text-sm"
                  >
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={i}>
                        {i.toString().padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 维护任务配置 */}
              {dbMaintenanceConfig.enabled && (
                <div className="space-y-3">
                  <label className="text-sm font-medium">维护任务</label>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={dbMaintenanceConfig.analyze}
                        onChange={(e) =>
                          setDbMaintenanceConfig({
                            ...dbMaintenanceConfig,
                            analyze: e.target.checked,
                          })
                        }
                        className="rounded border-border"
                      />
                      <span className="text-sm">ANALYZE（每周日，更新查询统计信息）</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={dbMaintenanceConfig.integrityCheck}
                        onChange={(e) =>
                          setDbMaintenanceConfig({
                            ...dbMaintenanceConfig,
                            integrityCheck: e.target.checked,
                          })
                        }
                        className="rounded border-border"
                      />
                      <span className="text-sm">完整性检查（每周日，验证数据完整性）</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={dbMaintenanceConfig.vacuum}
                        onChange={(e) =>
                          setDbMaintenanceConfig({
                            ...dbMaintenanceConfig,
                            vacuum: e.target.checked,
                          })
                        }
                        className="rounded border-border"
                      />
                      <span className="text-sm">VACUUM（每月1号，释放存储空间）</span>
                    </label>
                  </div>
                </div>
              )}

              {/* 保存按钮 */}
              <button
                onClick={handleSaveDbMaintenance}
                disabled={dbMaintenanceLoading}
                className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {dbMaintenanceLoading ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                {dbMaintenanceLoading ? '保存中...' : '保存配置'}
              </button>
            </div>
          </div>
          )}

          {/* 新增：数据库健康状态（仅 Tauri 环境显示） */}
          {isTauri() && (
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Database size={20} />
              数据库状态
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              查看数据库健康状态和手动执行维护操作
            </p>
            <div className="mt-4 space-y-4">
              {/* 健康状态卡片 */}
              {dbHealthStatus && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-accent p-3 text-center">
                    <p className="text-sm font-medium">
                      {dbHealthStatus.integrity_ok ? '✅ 正常' : '❌ 异常'}
                    </p>
                    <p className="text-xs text-muted-foreground">完整性检查</p>
                  </div>
                  <div className="rounded-lg bg-accent p-3 text-center">
                    <p className="text-sm font-mono">
                      {(dbHealthStatus.db_size / 1024 / 1024).toFixed(2)} MB
                    </p>
                    <p className="text-xs text-muted-foreground">数据库大小</p>
                  </div>
                  <div className="rounded-lg bg-accent p-3 text-center">
                    <p className="text-sm font-mono">
                      {(dbHealthStatus.wal_size / 1024).toFixed(2)} KB
                    </p>
                    <p className="text-xs text-muted-foreground">WAL 文件大小</p>
                  </div>
                </div>
              )}

              {/* 手动操作按钮 */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => handleRunMaintenance('checkpoint')}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  执行 WAL 检查点
                </button>
                <button
                  onClick={() => handleRunMaintenance('analyze')}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  执行 ANALYZE
                </button>
                <button
                  onClick={() => handleRunMaintenance('integrity_check')}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  完整性检查
                </button>
                <button
                  onClick={() => handleRunMaintenance('vacuum')}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  执行 VACUUM
                </button>
              </div>
            </div>
          </div>
          )}

          {/* 增强：全局清空选项 */}
          <div className="rounded-lg border border-danger/20 bg-danger/5 p-4">
            <p className="text-sm font-medium text-danger">危险操作</p>
            <p className="mt-1 text-xs text-muted-foreground">以下操作不可撤销，请谨慎操作</p>

            <div className="mt-3 space-y-2">
              {/* 清除所有数据 */}
              <button
                onClick={handleClearAllData}
                disabled={clearStatus === 'clearing'}
                className={cn(
                  'w-full rounded-lg border px-4 py-2 text-sm transition-colors',
                  clearStatus === 'done'
                    ? 'border-success bg-success/10 text-success'
                    : clearConfirm
                      ? 'border-danger bg-danger text-white hover:bg-danger/90'
                      : 'border-danger bg-background text-danger hover:bg-danger/10',
                )}
              >
                {clearStatus === 'clearing'
                  ? '清除中...'
                  : clearStatus === 'done'
                    ? '已清除'
                    : clearConfirm
                      ? '确认清除所有数据？'
                      : '清除所有数据'}
              </button>
              {clearConfirm && clearStatus === 'idle' && (
                <button
                  onClick={() => setClearConfirm(false)}
                  className="w-full rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  取消
                </button>
              )}

              {/* 仅清除价格数据 */}
              <button
                onClick={handleClearPricesOnly}
                className={cn(
                  'w-full rounded-lg border px-4 py-2 text-sm transition-colors',
                  clearPricesConfirm
                    ? 'border-danger bg-danger text-white hover:bg-danger/90'
                    : 'border-danger/50 bg-background text-danger/80 hover:bg-danger/10',
                )}
              >
                {clearPricesConfirm ? '确认仅清除价格数据？' : '仅清除价格数据'}
              </button>
              {clearPricesConfirm && (
                <button
                  onClick={() => setClearPricesConfirm(false)}
                  className="w-full rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  取消
                </button>
              )}

              {/* 仅清除评测数据 */}
              <button
                onClick={handleClearReviewsOnly}
                className={cn(
                  'w-full rounded-lg border px-4 py-2 text-sm transition-colors',
                  clearReviewsConfirm
                    ? 'border-danger bg-danger text-white hover:bg-danger/90'
                    : 'border-danger/50 bg-background text-danger/80 hover:bg-danger/10',
                )}
              >
                {clearReviewsConfirm ? '确认仅清除评测数据？' : '仅清除评测数据'}
              </button>
              {clearReviewsConfirm && (
                <button
                  onClick={() => setClearReviewsConfirm(false)}
                  className="w-full rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
                >
                  取消
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════
          关于
         ═══════════════════════════════════════ */}
      {activeTab === 'about' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Info size={20} />
              关于 Steam Game Hub
            </h2>
            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">版本</span>
                <span className="text-sm font-medium">2.0.0</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">技术栈</span>
                <span className="text-sm font-medium">React + TypeScript + TailwindCSS</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">数据存储</span>
                <span className="text-sm font-medium">IndexedDB (Dexie)</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="text-sm font-medium">功能特性</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
              <li>- 统一游戏库管理与浏览</li>
              <li>- 消费分析与低价追踪</li>
              <li>- 游戏时长与成就统计</li>
              <li>- AI 智能分析与玩家画像</li>
              <li>- 社交扩展与家庭组管理</li>
              <li>- 多货币汇率换算</li>
              <li>- 数据同步与报表导出</li>
            </ul>
          </div>
        </div>
      )}

      {/* 统一导入弹窗 */}
      <UnifiedImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
      />
    </div>
  );
}

/** 家庭组状态提示组件 */
function FamilyStatusHint() {
  const { familyInfo, gameList } = useFamilyStore();

  if (!familyInfo) {
    return (
      <div className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
        <p>尚未同步家庭组数据</p>
        <p className="mt-1 text-xs">请先在数据同步页面同步家庭组信息</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-muted/50 p-3 text-sm">
      <p className="font-medium">{familyInfo.familyName}</p>
      <div className="mt-1 flex gap-4 text-xs text-muted-foreground">
        <span>成员: {familyInfo.members.length} 人</span>
        <span>共享游戏: {gameList?.totalGames || 0} 款</span>
      </div>
    </div>
  );
}
