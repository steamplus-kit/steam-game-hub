import { useState, useCallback, useRef } from 'react';
import { useGameStore } from '../../store/gameStore';
import { cn } from '../../lib/utils';
import { X, Upload, FileJson, CheckCircle, AlertCircle, Clipboard } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

/* ──────────────────────────── props ──────────────────────────── */

interface CollectionImportModalProps {
  open: boolean;
  onClose: () => void;
}

/* ──────────────────────────── 组件 ──────────────────────────── */

export function CollectionImportModal({ open, onClose }: CollectionImportModalProps) {
  const { importSteamCollections } = useGameStore();
  const [jsonText, setJsonText] = useState('');
  const [mode, setMode] = useState<'file' | 'paste'>('paste');
  const [result, setResult] = useState<{ imported: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ── 导入处理 ── */
  const handleImport = useCallback(() => {
    setError(null);
    setResult(null);
    if (!jsonText.trim()) {
      setError('请输入或上传 Steam 云分组 JSON 数据');
      return;
    }
    try {
      const res = importSteamCollections(jsonText);
      if (res.imported === 0) {
        setError('未能解析出有效的分组数据，请确认文件为 Steam 云存档导出的 cloud-storage-namespace-1.json');
      } else {
        setResult(res);
      }
    } catch (e) {
      setError(`导入失败: ${e instanceof Error ? e.message : '未知错误'}`);
    }
  }, [jsonText, importSteamCollections]);

  /* ── 文件上传 ── */
  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setJsonText(ev.target?.result as string);
      setMode('paste'); // 切到文本模式展示内容
    };
    reader.readAsText(file);
  }, []);

  /* ── 关闭 ── */
  const handleClose = useCallback(() => {
    setJsonText('');
    setResult(null);
    setError(null);
    onClose();
  }, [onClose]);

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        onClick={handleClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="w-full max-w-2xl rounded-xl border border-border bg-background shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* ── 头部 ── */}
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <div>
              <h2 className="text-lg font-semibold">导入 Steam 云分组</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                支持 Steam 云存档的 user-collections 格式，导入后自动匹配游戏库
              </p>
            </div>
            <button
              onClick={handleClose}
              className="rounded-lg p-2 text-muted-foreground hover:bg-accent"
            >
              <X size={18} />
            </button>
          </div>

          {/* ── 内容区 ── */}
          <div className="space-y-4 p-6">
            {/* 输入模式切换 */}
            <div className="flex gap-2">
              <button
                onClick={() => setMode('paste')}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-4 py-2 text-sm transition-colors',
                  mode === 'paste'
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border hover:bg-accent',
                )}
              >
                <Clipboard size={14} />
                粘贴 JSON
              </button>
              <button
                onClick={() => setMode('file')}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-4 py-2 text-sm transition-colors',
                  mode === 'file'
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border hover:bg-accent',
                )}
              >
                <FileJson size={14} />
                上传文件
              </button>
            </div>

            {/* 文件上传区 */}
            {mode === 'file' && (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex h-32 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-border transition-colors hover:border-primary/50 hover:bg-primary/5"
              >
                <Upload size={24} className="text-muted-foreground" />
                <p className="mt-2 text-sm text-muted-foreground">点击选择 JSON 文件</p>
                <p className="mt-1 text-xs text-muted-foreground/60">支持 .json 格式</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            )}

            {/* 文本粘贴区 */}
            {mode === 'paste' && (
              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder={
                  '粘贴 Steam 云存档 JSON 数据...\n\n' +
                  '支持格式:\n' +
                  '1. Steam 云存档原始格式 (key-value 数组)\n' +
                  '2. { "collections": [...] } 格式\n' +
                  '3. 直接分组数组格式'
                }
                className="h-48 w-full rounded-lg border border-border bg-background p-3 font-mono text-xs focus:border-primary focus:outline-none"
              />
            )}

            {/* 文件已加载提示 */}
            {mode === 'file' && jsonText && (
              <div className="flex items-center gap-2 rounded-lg bg-green-500/10 px-3 py-2 text-xs text-green-400">
                <CheckCircle size={14} />
                文件已加载 ({(jsonText.length / 1024).toFixed(1)} KB)
              </div>
            )}

            {/* 错误提示 */}
            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-400">
                <AlertCircle size={14} />
                {error}
              </div>
            )}

            {/* 导入成功结果 */}
            {result && (
              <div className="rounded-lg bg-green-500/10 p-4">
                <div className="flex items-center gap-2 text-sm text-green-400">
                  <CheckCircle size={16} />
                  导入成功
                </div>
                <div className="mt-2 grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-muted-foreground">解析分组数</span>
                    <span className="ml-2 font-semibold text-foreground">{result.imported}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">包含游戏数</span>
                    <span className="ml-2 font-semibold text-foreground">{result.total}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── 底部按钮 ── */}
          <div className="flex items-center justify-end gap-3 border-t border-border px-6 py-4">
            <button
              onClick={handleClose}
              className="rounded-lg border border-border px-4 py-2 text-sm transition-colors hover:bg-accent"
            >
              {result ? '完成' : '取消'}
            </button>
            {!result && (
              <button
                onClick={handleImport}
                disabled={!jsonText.trim()}
                className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                导入
              </button>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
