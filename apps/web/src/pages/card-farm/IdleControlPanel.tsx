/**
 * 挂卡控制面板组件
 *
 * 包含一键挂卡、暂停/恢复/取消按钮和状态展示。
 * 显示队列信息、并发设置和当前活跃游戏。
 */

import { memo } from 'react';
import { Play, Pause, RotateCcw, Square, Loader2, Users, Clock } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useIdleStore } from '../../store/idleStore';
import { useIdleControl } from '../../hooks/useIdleControl';

interface IdleControlPanelProps {
  onStartBatch: () => Promise<void>;
  loading?: boolean;
  disabled?: boolean;
}

export const IdleControlPanel = memo(function IdleControlPanel({
  onStartBatch,
  loading,
  disabled,
}: IdleControlPanelProps) {
  const {
    schedulerState,
    totalCompleted,
    totalCount,
    currentAppId,
    idleQueue,
    activeAppIds,
    idleSettings,
  } = useIdleStore();
  const { pause, resume, cancel, loading: controlLoading } = useIdleControl();

  const isRunning = schedulerState === 'Running' || schedulerState === 'Polling';
  const isPaused = schedulerState === 'Paused';
  const isIdle = schedulerState === 'Idle';
  const isCompleted = schedulerState === 'Completed';
  const isError = schedulerState === 'Error';

  const isLoading = loading || controlLoading;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* 状态信息 */}
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10">
            {isLoading ? (
              <Loader2 size={24} className="animate-spin text-emerald-400" />
            ) : isRunning ? (
              <div className="relative">
                <Play size={24} className="text-emerald-400" />
                <div className="absolute -right-1 -top-1 h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              </div>
            ) : isPaused ? (
              <Pause size={24} className="text-amber-400" />
            ) : isError ? (
              <Square size={24} className="text-red-400" />
            ) : (
              <Play size={24} className="text-muted-foreground" />
            )}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">
                {isRunning ? '挂卡进行中' : isPaused ? '已暂停' : isCompleted ? '全部完成' : isError ? '发生错误' : '等待开始'}
              </span>
              <span className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                isRunning ? 'bg-emerald-500/10 text-emerald-400' :
                isPaused ? 'bg-amber-500/10 text-amber-400' :
                isCompleted ? 'bg-blue-500/10 text-blue-400' :
                isError ? 'bg-red-500/10 text-red-400' :
                'bg-muted text-muted-foreground',
              )}>
                {schedulerState}
              </span>
            </div>
            {(isRunning || isPaused) && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                进度：{totalCompleted} / {totalCount} 款游戏
                {currentAppId && ` · 当前：App ${currentAppId}`}
              </p>
            )}
            {!isRunning && !isPaused && idleQueue.length > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                队列中 {idleQueue.length} 款游戏待挂
              </p>
            )}
          </div>
        </div>

        {/* 队列设置信息 */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Users size={12} />
            并发 {idleSettings.maxConcurrent}
          </span>
          <span className="flex items-center gap-1">
            <Clock size={12} />
            轮换 {idleSettings.switchInterval}s
          </span>
        </div>

        {/* 控制按钮 */}
        <div className="flex items-center gap-2">
          {isIdle || isCompleted || isError ? (
            <button
              onClick={onStartBatch}
              disabled={disabled || isLoading}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-600 disabled:opacity-50"
            >
              {isLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Play size={14} />
              )}
              一键挂卡
            </button>
          ) : (
            <>
              {isRunning ? (
                <button
                  onClick={pause}
                  disabled={disabled || isLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-400 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <Pause size={14} />
                  暂停
                </button>
              ) : (
                <button
                  onClick={resume}
                  disabled={disabled || isLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  <RotateCcw size={14} />
                  恢复
                </button>
              )}
              <button
                onClick={cancel}
                disabled={disabled || isLoading}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400 transition-colors hover:bg-red-500/20 disabled:opacity-50"
              >
                <Square size={14} />
                取消
              </button>
            </>
          )}
        </div>
      </div>

      {/* 批量进度条 */}
      {(isRunning || isPaused) && totalCount > 0 && (
        <div className="mt-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500',
              )}
              style={{ width: `${(totalCompleted / totalCount) * 100}%` }}
            />
          </div>
          {/* 活跃游戏指示 */}
          {activeAppIds.length > 0 && (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <span>当前活跃：</span>
              {activeAppIds.map((appid) => (
                <span
                  key={appid}
                  className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-400"
                >
                  App {appid}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
