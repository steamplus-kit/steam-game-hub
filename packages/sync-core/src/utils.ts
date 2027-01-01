/**
 * 同步工具函数
 *
 * 从 SyncEngine.ts 提取的纯函数，不引入 store/db/shared 依赖。
 */

import type { SyncStatus } from './types.js';

// ═══ 健康状态 ═══

/** 计算健康状态 */
export function getSyncHealthStatus(
  status: SyncStatus,
): { state: 'healthy' | 'stale' | 'error'; label: string; detail: string } {
  if (status.consecutiveFailures >= 3) {
    return {
      state: 'error',
      label: '同步异常',
      detail: `连续 ${status.consecutiveFailures} 次同步失败，请检查网络或 API 配置`,
    };
  }
  if (status.lastSyncTime === 0) {
    return { state: 'stale', label: '未同步', detail: '尚未进行过数据同步' };
  }
  const hoursSince = (Date.now() - status.lastSyncTime) / (1000 * 60 * 60);
  if (hoursSince > 24) {
    return { state: 'stale', label: '数据过期', detail: `上次同步于 ${Math.round(hoursSince)} 小时前` };
  }
  return { state: 'healthy', label: '同步正常', detail: `上次同步于 ${Math.round(hoursSince)} 小时前` };
}

// ═══ 格式化 ═══

/** 格式化同步时间 */
export function formatSyncTime(timestamp: number): string {
  if (!timestamp) return '从未同步';
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 格式化同步时长 */
export function formatSyncDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60000);
  const secs = Math.round((ms % 60000) / 1000);
  return `${mins}m ${secs}s`;
}
