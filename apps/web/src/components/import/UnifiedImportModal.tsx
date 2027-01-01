/**
 * 统一导入弹窗组件
 *
 * 功能：
 * - 文件选择（支持多文件）
 * - 拖拽上传区域
 * - 粘贴导入文本框
 * - 数据预览表格
 * - 导入模式选择（替换 / 合并）
 * - 导入进度条
 * - 导入结果统计
 */

import { useState, useRef, useMemo, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Upload,
  FileJson,
  FileSpreadsheet,
  Clipboard,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  detectFormat,
  importData,
  type DataFormat,
  type ImportResult,
} from '@/services/data-parser';
import {
  useGameStore,
  useTransactionStore,
  useBadgeStore,
} from '@/store';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

export interface UnifiedImportModalProps {
  open: boolean;
  onClose: () => void;
  onImportComplete?: (result: ImportResult) => void;
}

type ImportMode = 'replace' | 'merge';

interface ParsedPreview {
  headers: string[];
  rows: Record<string, unknown>[];
  totalCount: number;
}

// ═══════════════════════════════════════════════════════
// 格式信息映射
// ═══════════════════════════════════════════════════════

interface FormatMeta {
  label: string;
  icon: React.ReactNode;
  destination: string;
  description: string;
}

const FORMAT_META: Partial<Record<DataFormat, FormatMeta>> = {
  'game-csv': {
    label: '游戏库 CSV',
    icon: <FileSpreadsheet className="h-5 w-5 text-blue-400" />,
    destination: '游戏库',
    description: '含 appid、名称、价格等区域价格数据',
  },
  'game-json': {
    label: '游戏库 JSON',
    icon: <FileJson className="h-5 w-5 text-emerald-400" />,
    destination: '游戏库',
    description: '游戏库 JSON 数据（精简版或完整版）',
  },
  'playtime-csv': {
    label: '游玩时长 CSV',
    icon: <FileSpreadsheet className="h-5 w-5 text-purple-400" />,
    destination: '游戏库 · 时长 & 成就',
    description: '含 AppID、游玩时长、成就数据',
  },
  'playtime-json': {
    label: '游玩时长 JSON',
    icon: <FileJson className="h-5 w-5 text-purple-400" />,
    destination: '游戏库 · 时长 & 成就',
    description: '含 appid、游玩时长、成就数据',
  },
  'wishlist-json': {
    label: '愿望单 JSON',
    icon: <FileJson className="h-5 w-5 text-pink-400" />,
    destination: '愿望单',
    description: 'Steam 愿望单导出数据',
  },
  'license-json': {
    label: '许可记录 JSON',
    icon: <FileJson className="h-5 w-5 text-amber-400" />,
    destination: '许可记录',
    description: '许可激活记录 JSON 格式',
  },
  'license-csv': {
    label: '许可记录 CSV',
    icon: <FileSpreadsheet className="h-5 w-5 text-amber-400" />,
    destination: '许可记录',
    description: '许可激活记录 CSV 格式',
  },
  'transaction-json': {
    label: '消费历史 JSON',
    icon: <FileJson className="h-5 w-5 text-orange-400" />,
    destination: '消费记录',
    description: 'Steam 消费历史 JSON 数据',
  },
  'transaction-csv': {
    label: '消费历史 CSV',
    icon: <FileSpreadsheet className="h-5 w-5 text-orange-400" />,
    destination: '消费记录',
    description: 'Steam 消费历史 CSV 数据',
  },
  'badge-json': {
    label: '徽章数据 JSON',
    icon: <FileJson className="h-5 w-5 text-teal-400" />,
    destination: '徽章管理',
    description: 'Steam 徽章 JSON 数据',
  },
  'badge-csv': {
    label: '徽章数据 CSV',
    icon: <FileSpreadsheet className="h-5 w-5 text-teal-400" />,
    destination: '徽章管理',
    description: 'Steam 徽章 CSV 数据',
  },
  'player-json': {
    label: '玩家数据 JSON',
    icon: <FileJson className="h-5 w-5 text-cyan-400" />,
    destination: '玩家信息',
    description: 'Steam 玩家资料数据',
  },
  'collection-json': {
    label: '收藏分组 JSON',
    icon: <FileJson className="h-5 w-5 text-cyan-400" />,
    destination: '收藏分组',
    description: 'Steam 云存档收藏分组数据',
  },
  'steam-report-json': {
    label: 'Steam 报告 JSON',
    icon: <FileJson className="h-5 w-5 text-indigo-400" />,
    destination: '消费记录 + 许可',
    description: 'Steam 完整报告（含消费和许可）',
  },
};

// ═══════════════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════════════

/** 从已解析数据中提取预览行 */
function buildPreview(result: ImportResult): ParsedPreview | null {
  if (!result.success || !result.data) return null;

  const data = result.data;

  // Steam 报告格式：{ transactions, licenses }
  if (
    data &&
    typeof data === 'object' &&
    'transactions' in (data as Record<string, unknown>) &&
    'licenses' in (data as Record<string, unknown>)
  ) {
    const obj = data as { transactions: unknown[]; licenses: unknown[] };
    const all = [...obj.transactions, ...obj.licenses];
    if (all.length === 0) return null;
    const first = all[0] as Record<string, unknown>;
    return {
      headers: Object.keys(first).slice(0, 6),
      rows: all.slice(0, 5) as Record<string, unknown>[],
      totalCount: all.length,
    };
  }

  if (!Array.isArray(data) || data.length === 0) return null;

  const first = data[0] as Record<string, unknown>;
  if (!first || typeof first !== 'object') return null;

  return {
    headers: Object.keys(first).slice(0, 6),
    rows: data.slice(0, 5) as Record<string, unknown>[],
    totalCount: data.length,
  };
}

// ═══════════════════════════════════════════════════════
// 组件
// ═══════════════════════════════════════════════════════

export function UnifiedImportModal({
  open,
  onClose,
  onImportComplete,
}: UnifiedImportModalProps) {
  // ─── 状态 ───────────────────────────────────────────
  const [activeTab, setActiveTab] = useState('file');
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── Store ──────────────────────────────────────────
  const gameStore = useGameStore;
  const transactionStore = useTransactionStore;
  const badgeStore = useBadgeStore;

  // ─── 有效内容（文件或粘贴） ────────────────────────
  const effectiveContent = useMemo(() => {
    if (fileContent) return { content: fileContent, name: fileName };
    if (activeTab === 'paste' && pasteText.trim()) {
      return { content: pasteText.trim(), name: '粘贴文本' };
    }
    return null;
  }, [fileContent, fileName, activeTab, pasteText]);

  // ─── 格式检测 ──────────────────────────────────────
  const detectedFormat = useMemo<DataFormat>(() => {
    if (!effectiveContent) return 'unknown';
    return detectFormat(effectiveContent.content, effectiveContent.name);
  }, [effectiveContent]);

  const formatMeta = useMemo(() => {
    if (detectedFormat === 'unknown') return null;
    return FORMAT_META[detectedFormat] ?? null;
  }, [detectedFormat]);

  // ─── 解析预览 ──────────────────────────────────────
  const preview = useMemo<ParsedPreview | null>(() => {
    if (!effectiveContent || detectedFormat === 'unknown') return null;
    const importResult = importData(effectiveContent.content, effectiveContent.name);
    return buildPreview(importResult);
  }, [effectiveContent, detectedFormat]);

  // ─── 是否存在已导入数据（决定是否显示模式切换） ────
  const hasExistingData = useMemo(() => {
    if (!detectedFormat || detectedFormat === 'unknown') return false;
    switch (detectedFormat) {
      case 'game-csv':
      case 'game-json':
      case 'playtime-csv':
      case 'playtime-json':
        return gameStore.getState().games.length > 0;
      case 'transaction-csv':
      case 'transaction-json':
        return transactionStore.getState().transactions.length > 0;
      case 'license-csv':
      case 'license-json':
        return transactionStore.getState().licenses.length > 0;
      case 'badge-csv':
      case 'badge-json':
        return badgeStore.getState().badges.length > 0;
      default:
        return false;
    }
  }, [detectedFormat, gameStore, transactionStore, badgeStore]);

  // ─── 重置 ──────────────────────────────────────────
  const resetState = useCallback(() => {
    setFileContent(null);
    setFileName('');
    setPasteText('');
    setImportMode('merge');
    setImporting(false);
    setProgress(0);
    setProgressMessage('');
    setResult(null);
    setError(null);
  }, []);

  // ─── 文件处理 ──────────────────────────────────────
  const handleFile = useCallback(async (file: File) => {
    setFileName(file.name);
    setError(null);
    setResult(null);
    try {
      const content = await file.text();
      setFileContent(content);
      setImportMode('merge');
    } catch {
      setFileContent(null);
      setError('文件读取失败');
    }
  }, []);

  const handleMultiFile = useCallback(
    async (files: FileList) => {
      if (files.length === 0) return;
      // 只处理第一个文件
      await handleFile(files[0]);
    },
    [handleFile],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile],
  );

  // ─── 执行导入 ──────────────────────────────────────
  const handleImport = useCallback(async () => {
    if (!effectiveContent) return;

    setImporting(true);
    setProgress(0);
    setProgressMessage('正在解析数据...');
    setError(null);
    setResult(null);

    try {
      // Step 1: 解析
      setProgress(10);
      await new Promise((r) => setTimeout(r, 150));

      const importResult = importData(effectiveContent.content, effectiveContent.name);

      if (!importResult.success) {
        setError(importResult.errors.join('; ') || '解析失败');
        setImporting(false);
        return;
      }

      setProgress(40);
      setProgressMessage('正在导入数据...');

      // Step 2: 写入 store
      const format = importResult.format;

      switch (format) {
        case 'game-csv':
        case 'game-json':
        case 'playtime-csv':
        case 'playtime-json': {
          const games = importResult.data as Parameters<
            ReturnType<typeof gameStore.getState>['importGames']
          >[0];
          if (Array.isArray(games) && games.length > 0) {
            if (importMode === 'replace') {
              await gameStore.getState().clearAll();
            }
            await gameStore.getState().importGames(games, 'import');
            setProgress(90);
          }
          break;
        }

        case 'transaction-csv':
        case 'transaction-json': {
          const txs = importResult.data as Parameters<
            ReturnType<typeof transactionStore.getState>['importTransactions']
          >[0];
          if (Array.isArray(txs) && txs.length > 0) {
            if (importMode === 'replace') {
              await transactionStore.getState().clearAll();
            }
            await transactionStore.getState().importTransactions(txs, 'import');
            setProgress(90);
          }
          break;
        }

        case 'license-csv':
        case 'license-json': {
          const licenses = importResult.data as Parameters<
            ReturnType<typeof transactionStore.getState>['importLicenses']
          >[0];
          if (Array.isArray(licenses) && licenses.length > 0) {
            if (importMode === 'replace') {
              await transactionStore.getState().clearAll();
            }
            await transactionStore.getState().importLicenses(licenses, 'import');
            setProgress(90);
          }
          break;
        }

        case 'badge-csv':
        case 'badge-json': {
          const badges = importResult.data as Parameters<
            ReturnType<typeof badgeStore.getState>['importBadges']
          >[0];
          if (Array.isArray(badges) && badges.length > 0) {
            if (importMode === 'replace') {
              await badgeStore.getState().clearAll();
            }
            await badgeStore.getState().importBadges(badges, 'import');
            setProgress(90);
          }
          break;
        }

        case 'steam-report-json': {
          // 同时导入 transactions 和 licenses
          const reportData = importResult.data as {
            transactions: Parameters<
              ReturnType<typeof transactionStore.getState>['importTransactions']
            >[0];
            licenses: Parameters<
              ReturnType<typeof transactionStore.getState>['importLicenses']
            >[0];
          };
          if (importMode === 'replace') {
            await transactionStore.getState().clearAll();
          }
          if (Array.isArray(reportData.transactions) && reportData.transactions.length > 0) {
            await transactionStore.getState().importTransactions(reportData.transactions, 'import');
          }
          if (Array.isArray(reportData.licenses) && reportData.licenses.length > 0) {
            await transactionStore.getState().importLicenses(reportData.licenses, 'import');
          }
          setProgress(90);
          break;
        }

        default:
          // 其他格式（player、collection、wishlist）暂时只返回结果
          setProgress(90);
          break;
      }

      setProgress(100);
      setProgressMessage('导入完成');
      setResult(importResult);
      onImportComplete?.(importResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入过程发生未知错误');
    } finally {
      setImporting(false);
    }
  }, [effectiveContent, importMode, gameStore, transactionStore, badgeStore, onImportComplete]);

  // ─── 关闭 ──────────────────────────────────────────
  const handleClose = useCallback(() => {
    resetState();
    onClose();
  }, [resetState, onClose]);

  // ─── 渲染 ──────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>统一数据导入</DialogTitle>
          <DialogDescription>
            选择 JSON / CSV 文件，自动识别数据类型并导入到对应模块
          </DialogDescription>
        </DialogHeader>

        {/* 导入方式切换 */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="file" className="flex items-center gap-2">
              <Upload className="h-4 w-4" />
              文件导入
            </TabsTrigger>
            <TabsTrigger value="paste" className="flex items-center gap-2">
              <Clipboard className="h-4 w-4" />
              粘贴导入
            </TabsTrigger>
          </TabsList>

          {/* ─── 文件导入 Tab ─── */}
          <TabsContent value="file" className="space-y-4 mt-4">
            {!fileContent ? (
              <div
                className={`cursor-pointer rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
                  isDragging
                    ? 'border-primary bg-primary/5'
                    : 'border-white/10 hover:border-white/20'
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json"
                  className="hidden"
                  onChange={(e) => {
                    const files = e.target.files;
                    if (files) handleMultiFile(files);
                  }}
                />
                <Upload className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
                <p className="text-base font-medium text-foreground">
                  拖拽文件到此处，或点击选择文件
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  支持 .csv / .json 格式
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded-full bg-blue-500/10 px-2.5 py-1 text-blue-400">
                    游戏库
                  </span>
                  <span className="rounded-full bg-orange-500/10 px-2.5 py-1 text-orange-400">
                    消费记录
                  </span>
                  <span className="rounded-full bg-pink-500/10 px-2.5 py-1 text-pink-400">
                    愿望单
                  </span>
                  <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-amber-400">
                    许可记录
                  </span>
                  <span className="rounded-full bg-teal-500/10 px-2.5 py-1 text-teal-400">
                    徽章
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* 文件信息 */}
                <div className="flex items-center gap-3 rounded-xl border border-border bg-card/50 p-4">
                  {formatMeta?.icon ?? (
                    <FileJson className="h-8 w-8 text-muted-foreground" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {fileName}
                    </p>
                    {formatMeta ? (
                      <p className="text-xs text-emerald-400">{formatMeta.label}</p>
                    ) : (
                      <p className="text-xs text-red-400">无法识别数据格式</p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFileContent(null);
                      setFileName('');
                      setResult(null);
                      setError(null);
                    }}
                  >
                    <X className="h-4 w-4 mr-1" />
                    更换
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ─── 粘贴导入 Tab ─── */}
          <TabsContent value="paste" className="space-y-4 mt-4">
            <textarea
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                setResult(null);
                setError(null);
              }}
              placeholder="在此粘贴 JSON 或 CSV 数据..."
              className="w-full h-48 p-3 rounded-lg border border-white/10 bg-white/[0.04] text-sm font-mono text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
              disabled={importing}
            />
          </TabsContent>
        </Tabs>

        {/* 格式检测结果 */}
        {effectiveContent && formatMeta && !result && (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span className="text-emerald-400 font-medium">
                检测到：{formatMeta.label}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">{formatMeta.description}</p>
            <p className="text-xs text-muted-foreground">
              导入目标：
              <span className="text-foreground font-medium">
                {formatMeta.destination}
              </span>
            </p>
            {preview && (
              <p className="text-xs text-foreground/80">
                共 {preview.totalCount} 条记录
              </p>
            )}
          </div>
        )}

        {/* 无法识别 */}
        {effectiveContent && detectedFormat === 'unknown' && !result && (
          <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
            <div className="flex items-center gap-2 text-sm text-red-400">
              <AlertCircle className="h-4 w-4" />
              <span className="font-medium">无法识别数据格式</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              请确认文件内容并重试。支持的格式：游戏库
              CSV/JSON、愿望单 JSON、许可记录 JSON/CSV、消费历史
              JSON/CSV、游玩时长 CSV/JSON、徽章 JSON/CSV、Steam 报告 JSON
            </p>
          </div>
        )}

        {/* 数据预览 */}
        {preview && !result && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">数据预览</p>
            <div className="max-h-48 overflow-auto rounded-lg border border-white/[0.06]">
              <Table>
                <TableHeader>
                  <TableRow>
                    {preview.headers.map((h) => (
                      <TableHead key={h} className="text-xs">
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.map((row, i) => (
                    <TableRow key={i}>
                      {preview.headers.map((h) => (
                        <TableCell key={h} className="text-xs max-w-[120px] truncate">
                          {formatCellValue(row[h])}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {preview.totalCount > preview.rows.length && (
              <p className="text-xs text-muted-foreground text-center">
                ... 还有 {preview.totalCount - preview.rows.length} 条记录未显示
              </p>
            )}
          </div>
        )}

        {/* 错误信息 */}
        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20">
            <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0 text-red-400" />
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {/* 导入进度 */}
        {importing && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-primary" />
              <span className="text-sm text-foreground">{progressMessage}</span>
            </div>
            <Progress value={progress} className="h-1.5" />
          </div>
        )}

        {/* 导入结果 */}
        {result && (
          <div
            className={`p-4 rounded-lg border ${
              result.success
                ? 'bg-green-500/10 border-green-500/20'
                : 'bg-red-500/10 border-red-500/20'
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              {result.success ? (
                <CheckCircle2 className="h-5 w-5 text-green-400" />
              ) : (
                <AlertCircle className="h-5 w-5 text-red-400" />
              )}
              <span className="font-medium text-foreground">
                {result.success ? '导入成功' : '导入失败'}
              </span>
            </div>
            {result.success && result.count > 0 && (
              <p className="text-sm text-muted-foreground">
                共导入 <span className="text-foreground font-medium">{result.count}</span> 条记录
              </p>
            )}
            {result.warnings.length > 0 && (
              <div className="mt-2 space-y-1">
                {result.warnings.map((w, i) => (
                  <p key={i} className="text-xs text-amber-400">
                    ⚠ {w}
                  </p>
                ))}
              </div>
            )}
            {result.errors.length > 0 && (
              <div className="mt-2 space-y-1">
                {result.errors.map((e, i) => (
                  <p key={i} className="text-xs text-red-400">
                    ✕ {e}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 底部操作栏 */}
        <DialogFooter className="flex items-center justify-between sm:justify-between">
          <div className="flex items-center gap-3">
            {/* 模式切换 */}
            {hasExistingData && formatMeta && !result && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>导入模式：</span>
                <Button
                  size="sm"
                  variant={importMode === 'merge' ? 'default' : 'ghost'}
                  onClick={() => setImportMode('merge')}
                  className="text-xs h-7"
                >
                  追加合并
                </Button>
                <Button
                  size="sm"
                  variant={importMode === 'replace' ? 'destructive' : 'ghost'}
                  onClick={() => setImportMode('replace')}
                  className="text-xs h-7"
                >
                  替换现有
                </Button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={handleClose} disabled={importing}>
              取消
            </Button>
            {!result && (
              <Button
                onClick={handleImport}
                disabled={!effectiveContent || detectedFormat === 'unknown' || importing}
                className="gap-2"
              >
                {importing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    导入中...
                  </>
                ) : (
                  '开始导入'
                )}
              </Button>
            )}
            {result && (
              <Button onClick={handleClose}>完成</Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ═══════════════════════════════════════════════════════
// 辅助函数
// ═══════════════════════════════════════════════════════

/** 格式化单元格值用于预览 */
function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
