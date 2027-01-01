/**
 * 数据迁移 UI 组件
 * 提供从 IndexedDB 到 SQLite 的数据迁移界面
 */

import { useState, useRef, useEffect } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { Gamepad2, Coins, Clock, Trophy, Users, CheckCircle2, FolderOpen, XCircle } from 'lucide-react';
import {
  migrateFromIndexedDB,
  verifyMigration,
  type MigrationResult,
  type MigrationVerification,
} from '../lib/tauri-commands';

interface MigrationUIProps {
  platform: string;
  userId: string;
  onComplete?: () => void;
}

export function DataMigrationUI({ platform, userId, onComplete }: MigrationUIProps) {
  const [step, setStep] = useState<'select' | 'migrating' | 'verifying' | 'complete' | 'error'>('select');
  const [exportFile, setExportFile] = useState<string>('');
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [verification, setVerification] = useState<MigrationVerification | null>(null);
  const [error, setError] = useState<string>('');
  const [progress, setProgress] = useState(0);

  // 使用 useRef 跟踪 interval，确保组件卸载时清理
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /** 清理进度 interval */
  const clearProgressInterval = () => {
    if (progressIntervalRef.current !== null) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  };

  // 组件卸载时确保清理 interval，防止内存泄漏
  useEffect(() => {
    return () => clearProgressInterval();
  }, []);

  // 选择导出文件
  const handleSelectFile = async () => {
    const selected = await open({
      multiple: false,
      filters: [{
        name: 'IndexedDB Export',
        extensions: ['json'],
      }],
      title: '选择 IndexedDB 导出文件',
    });

    if (selected) {
      setExportFile(selected as string);
    }
  };

  // 执行迁移
  const handleMigrate = async () => {
    if (!exportFile) {
      setError('请先选择导出文件');
      return;
    }

    setStep('migrating');
    setError('');
    setProgress(0);

    try {
      // 模拟进度更新，使用 ref 跟踪以便组件卸载时清理
      clearProgressInterval();
      progressIntervalRef.current = setInterval(() => {
        setProgress((prev) => Math.min(prev + 10, 90));
      }, 500);

      const migrationResult = await migrateFromIndexedDB(exportFile, platform, userId);

      clearProgressInterval();
      setProgress(100);

      setResult(migrationResult);

      if (migrationResult.success) {
        setStep('verifying');

        // 验证迁移结果
        const verifyResult = await verifyMigration(platform, userId);
        setVerification(verifyResult);

        setStep('complete');
      } else {
        setStep('error');
        setError(migrationResult.errors.join('\n'));
      }
    } catch (err) {
      clearProgressInterval();
      setStep('error');
      setError(err instanceof Error ? err.message : '迁移失败');
    }
  };

  // 重置
  const handleReset = () => {
    clearProgressInterval();
    setStep('select');
    setExportFile('');
    setResult(null);
    setVerification(null);
    setError('');
    setProgress(0);
  };

  // 完成
  const handleComplete = () => {
    clearProgressInterval();
    onComplete?.();
  };

  return (
    <div className="migration-ui">
      {/* 步骤 1: 选择文件 */}
      {step === 'select' && (
        <div className="migration-select">
          <h2>数据迁移</h2>
          <p>将 IndexedDB 数据迁移到 SQLite 数据库</p>

          <div className="file-selector">
            <button onClick={handleSelectFile} className="btn-select flex items-center gap-2">
              <FolderOpen size={16} /> 选择导出文件
            </button>
            {exportFile && (
              <div className="selected-file">
                <span>已选择: {exportFile}</span>
              </div>
            )}
          </div>

          <div className="instructions">
            <h3>如何导出 IndexedDB 数据?</h3>
            <ol>
              <li>打开浏览器开发者工具 (F12)</li>
              <li>切换到 Console 标签</li>
              <li>运行导出脚本 (见下方)</li>
              <li>保存导出的 JSON 文件</li>
            </ol>

            <details>
              <summary>查看导出脚本</summary>
              <pre>
{`// 在浏览器控制台运行此代码导出 IndexedDB 数据
async function exportIndexedDB() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('SteamGameHubDB');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  const export = {};
  const tables = Array.from(db.objectStoreNames);

  for (const table of tables) {
    const transaction = db.transaction(table, 'readonly');
    const store = transaction.objectStore(table);
    export[table] = await new Promise((resolve) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
    });
  }

  const blob = new Blob([JSON.stringify(export, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'indexeddb-export-' + new Date().toISOString().split('T')[0] + '.json';
  a.click();
  URL.revokeObjectURL(url);
}

exportIndexedDB();`}
              </pre>
            </details>
          </div>

          <button
            onClick={handleMigrate}
            disabled={!exportFile}
            className="btn-migrate"
          >
            开始迁移
          </button>
        </div>
      )}

      {/* 步骤 2: 迁移中 */}
      {step === 'migrating' && (
        <div className="migration-progress">
          <h2>正在迁移数据...</h2>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <p>{progress}% 完成</p>
          <p className="progress-detail">正在处理数据,请勿关闭窗口...</p>
        </div>
      )}

      {/* 步骤 3: 验证中 */}
      {step === 'verifying' && (
        <div className="migration-verifying">
          <h2>正在验证迁移结果...</h2>
          <div className="spinner" />
          <p>检查数据完整性...</p>
        </div>
      )}

      {/* 步骤 4: 完成 */}
      {step === 'complete' && result && verification && (
        <div className="migration-complete">
          <h2 className="flex items-center gap-2"><CheckCircle2 size={20} /> 迁移完成</h2>

          <div className="migration-summary">
            <h3>迁移统计</h3>
            <ul className="space-y-1">
              <li className="flex items-center gap-2"><Gamepad2 size={14} /> 游戏记录: {result.games_migrated} 条</li>
              <li className="flex items-center gap-2"><Coins size={14} /> 交易记录: {result.transactions_migrated} 条</li>
              <li className="flex items-center gap-2"><Clock size={14} /> 时长记录: {result.playtime_records_migrated} 条</li>
              <li className="flex items-center gap-2"><Trophy size={14} /> 成就记录: {result.achievements_migrated} 条</li>
              <li className="flex items-center gap-2"><Users size={14} /> 好友记录: {result.friends_migrated} 条</li>
            </ul>
          </div>

          <div className="verification-summary">
            <h3>验证结果</h3>
            <ul>
              <li>游戏总数: {verification.games_count}</li>
              <li>交易总数: {verification.transactions_count}</li>
              <li>时长记录: {verification.playtime_count}</li>
              <li>成就记录: {verification.achievements_count}</li>
              <li>好友记录: {verification.friends_count}</li>
            </ul>
          </div>

          <div className="migration-time">
            <p>迁移时间: {result.migrated_at}</p>
          </div>

          <div className="migration-actions">
            <button onClick={handleComplete} className="btn-primary">
              完成
            </button>
            <button onClick={handleReset} className="btn-secondary">
              再次迁移
            </button>
          </div>
        </div>
      )}

      {/* 错误状态 */}
      {step === 'error' && (
        <div className="migration-error">
          <h2 className="flex items-center gap-2"><XCircle size={20} className="text-red-500" /> 迁移失败</h2>
          <div className="error-message">
            <pre>{error}</pre>
          </div>
          <button onClick={handleReset} className="btn-retry">
            重试
          </button>
        </div>
      )}
    </div>
  );
}

// 样式 (使用 Tailwind CSS)
export const DataMigrationUIStyles = `
.migration-ui {
  max-width: 800px;
  margin: 0 auto;
  padding: 2rem;
}

.migration-select {
  background: var(--card-bg);
  padding: 2rem;
  border-radius: 12px;
}

.file-selector {
  margin: 2rem 0;
}

.btn-select {
  padding: 0.75rem 1.5rem;
  background: var(--primary);
  color: white;
  border-radius: 8px;
  cursor: pointer;
}

.selected-file {
  margin-top: 1rem;
  padding: 0.5rem;
  background: var(--bg-secondary);
  border-radius: 4px;
}

.instructions {
  margin: 2rem 0;
  padding: 1.5rem;
  background: var(--bg-secondary);
  border-radius: 8px;
}

.instructions pre {
  background: var(--code-bg);
  padding: 1rem;
  border-radius: 4px;
  overflow-x: auto;
}

.migration-progress {
  text-align: center;
  padding: 3rem;
}

.progress-bar {
  width: 100%;
  height: 24px;
  background: var(--bg-secondary);
  border-radius: 12px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--primary);
  transition: width 0.3s;
}

.migration-complete {
  text-align: center;
  padding: 2rem;
}

.migration-summary, .verification-summary {
  margin: 1.5rem 0;
  padding: 1.5rem;
  background: var(--bg-secondary);
  border-radius: 8px;
}

.migration-error {
  text-align: center;
  padding: 2rem;
}

.error-message {
  margin: 1.5rem 0;
  padding: 1rem;
  background: var(--error-bg);
  border-radius: 8px;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 2rem auto;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
`;