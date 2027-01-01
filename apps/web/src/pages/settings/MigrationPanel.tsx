/**
 * 迁移导入面板
 *
 * 支持从旧版导出的 JSON 文件
 * 一键迁移导入到 2.0 Dexie 数据库。
 *
 * 流程：
 * 1. 用户选择 JSON 文件
 * 2. 自动检测来源，展示预览
 * 3. 用户确认后写入 Dexie
 * 4. 刷新所有 Zustand store
 */

import { useState, useCallback, useRef } from 'react';
import {
  parseMigrationFile,
  type MigrationPreview,
  type MigrationData,
} from '@steam/data-core';
import { useGameStore, useTransactionStore, usePriceStore } from '../../store';
import { Upload, CheckCircle, AlertTriangle, FileJson, ArrowRight, Loader2 } from 'lucide-react';

type Step = 'select' | 'preview' | 'importing' | 'done' | 'error';

export default function MigrationPanel() {
  const [step, setStep] = useState<Step>('select');
  const [preview, setPreview] = useState<MigrationPreview | null>(null);
  const [migrationData, setMigrationData] = useState<MigrationData | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { importGames } = useGameStore();
  const { importTransactions, importLicenses } = useTransactionStore();
  const { importPlaytime, importWishlist } = usePriceStore();

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrors([]);
    setPreview(null);
    setMigrationData(null);
    setResult(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      const { preview: p, data, errors: errs } = parseMigrationFile(content);

      if (errs.length > 0) {
        setErrors(errs);
        setStep('error');
        return;
      }

      setPreview(p);
      setMigrationData(data);
      setStep('preview');
    };
    reader.onerror = () => {
      setErrors(['文件读取失败']);
      setStep('error');
    };
    reader.readAsText(file);

    // 重置 input 以便重复选择同名文件
    e.target.value = '';
  }, []);

  const handleImport = useCallback(async () => {
    if (!migrationData || !preview) return;

    setStep('importing');
    const errors: string[] = [];

    try {
      // 1. 导入游戏
      if (migrationData.games.length > 0) {
        await importGames(migrationData.games, 'migration');
      }

      // 2. 导入消费记录
      if (migrationData.transactions.length > 0) {
        await importTransactions(migrationData.transactions, 'migration');
      }

      // 3. 导入游玩时长
      if (migrationData.playtime.length > 0) {
        await importPlaytime(migrationData.playtime, 'migration');
      }

      // 4. 导入愿望单
      if (migrationData.wishlist.length > 0) {
        await importWishlist(migrationData.wishlist, 'migration');
      }

      // 5. 导入许可证
      if (migrationData.licenses.length > 0) {
        await importLicenses(migrationData.licenses, 'migration');
      }

      const totalImported =
        migrationData.games.length +
        migrationData.transactions.length +
        migrationData.playtime.length +
        migrationData.wishlist.length +
        migrationData.licenses.length;

      setResult({
        success: true,
        message: `迁移完成！共导入 ${totalImported} 条记录（游戏 ${migrationData.games.length}、消费 ${migrationData.transactions.length}、时长 ${migrationData.playtime.length}、愿望单 ${migrationData.wishlist.length}、许可证 ${migrationData.licenses.length}）`,
      });
      setStep('done');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '未知错误';
      errors.push(`导入失败: ${msg}`);
      setErrors(errors);
      setResult({ success: false, message: `导入失败: ${msg}` });
      setStep('error');
    }
  }, [migrationData, preview, importGames, importTransactions, importPlaytime, importWishlist, importLicenses]);

  const handleReset = useCallback(() => {
    setStep('select');
    setPreview(null);
    setMigrationData(null);
    setErrors([]);
    setResult(null);
  }, []);

  return (
    <div className="space-y-4">
      {/* 隐藏的文件选择 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Step: 选择文件 */}
      {step === 'select' && (
        <div
          className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-muted-foreground/25 p-8 transition-colors hover:border-primary/50 hover:bg-accent/50 cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm font-medium">点击选择旧版导出文件</p>
          <p className="mt-1 text-xs text-muted-foreground">
            支持旧版导出的 JSON 文件
          </p>
        </div>
      )}

      {/* Step: 预览确认 */}
      {step === 'preview' && preview && (
        <div className="space-y-4">
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 mb-3">
              <FileJson className="h-5 w-5 text-primary" />
              <h3 className="text-sm font-semibold">数据来源</h3>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-muted-foreground">来源：</span>
                <span className="font-medium">
                  {preview.source === 'steam-analytics' ? 'Steam Analytics' : 'Steam Game Library'}
                </span>
              </div>
              {preview.exportedAt && (
                <div>
                  <span className="text-muted-foreground">导出时间：</span>
                  <span className="font-medium">{new Date(preview.exportedAt).toLocaleString('zh-CN')}</span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <h3 className="text-sm font-semibold mb-3">数据预览</h3>
            <div className="space-y-2">
              {[
                { label: '游戏', data: preview.tables.games },
                { label: '消费记录', data: preview.tables.transactions },
                { label: '游玩时长', data: preview.tables.playtime },
                { label: '愿望单', data: preview.tables.wishlist },
                { label: '许可证', data: preview.tables.licenses },
              ].map(({ label, data }) => (
                <div key={label} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{data.count} 条</span>
                    {data.sample.length > 0 && (
                      <span className="text-xs text-muted-foreground max-w-[200px] truncate">
                        如: {data.sample[0]}
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {preview.tables.collections && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">收藏分组</span>
                  <span className="font-medium">{preview.tables.collections.count} 个</span>
                </div>
              )}
              {preview.tables.settings && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">设置项</span>
                  <span className="font-medium">{preview.tables.settings.keys.length} 项</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={handleReset}
              className="flex-1 rounded-lg border bg-background px-4 py-2 text-sm hover:bg-accent"
            >
              取消
            </button>
            <button
              onClick={handleImport}
              className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <ArrowRight className="h-4 w-4" />
              确认导入
            </button>
          </div>
        </div>
      )}

      {/* Step: 导入中 */}
      {step === 'importing' && (
        <div className="flex flex-col items-center justify-center rounded-lg border bg-card p-8">
          <Loader2 className="mb-3 h-10 w-10 animate-spin text-primary" />
          <p className="text-sm font-medium">正在导入数据...</p>
          <p className="mt-1 text-xs text-muted-foreground">请勿关闭页面</p>
        </div>
      )}

      {/* Step: 完成 */}
      {step === 'done' && result && (
        <div className="space-y-4">
          <div className="flex flex-col items-center justify-center rounded-lg border border-green-500/20 bg-success/5 p-8">
            <CheckCircle className="mb-3 h-10 w-10 text-success" />
            <p className="text-sm font-medium text-green-600">{result.message}</p>
          </div>
          <button
            onClick={handleReset}
            className="w-full rounded-lg border bg-background px-4 py-2 text-sm hover:bg-accent"
          >
            继续导入其他文件
          </button>
        </div>
      )}

      {/* Step: 错误 */}
      {step === 'error' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-red-500/20 bg-danger/5 p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="h-5 w-5 text-danger" />
              <p className="text-sm font-medium text-red-600">导入失败</p>
            </div>
            <ul className="space-y-1 text-xs text-red-600/80">
              {errors.map((err, i) => (
                <li key={i}>• {err}</li>
              ))}
            </ul>
          </div>
          <button
            onClick={handleReset}
            className="w-full rounded-lg border bg-background px-4 py-2 text-sm hover:bg-accent"
          >
            重新选择文件
          </button>
        </div>
      )}
    </div>
  );
}
