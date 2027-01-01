/**
 * 挂卡日志面板组件
 *
 * 滚动展示挂卡事件日志，支持清空和自动滚动。
 */

import { memo, useRef, useEffect, useCallback } from 'react';
import { Trash2, Info, CheckCircle, AlertCircle, Activity } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useIdleStore, type IdleLogEntry } from '../../store/idleStore';

const LOG_ICONS: Record<string, typeof Info> = {
  info: Info,
  progress: Activity,
  completed: CheckCircle,
  error: AlertCircle,
};

const LOG_COLORS: Record<string, string> = {
  info: 'text-blue-400 bg-blue-500/10',
  progress: 'text-emerald-400 bg-emerald-500/10',
  completed: 'text-emerald-400 bg-emerald-500/10',
  error: 'text-red-400 bg-red-500/10',
};

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const LogEntryItem = memo(function LogEntryItem({ entry }: { entry: IdleLogEntry }) {
  const Icon = LOG_ICONS[entry.type] || Info;
  const colorClass = LOG_COLORS[entry.type] || LOG_COLORS.info;

  return (
    <div className="flex items-start gap-2 py-1.5">
      <div className={cn('mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full', colorClass)}>
        <Icon size={10} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {formatTimestamp(entry.timestamp)}
          </span>
          {entry.appid && (
            <span className="rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
              App {entry.appid}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-foreground/80 break-words">{entry.message}</p>
      </div>
    </div>
  );
});

export const IdleLogPanel = memo(function IdleLogPanel() {
  const { logs, clearLogs } = useIdleStore();
  const scrollRef = useRef<HTMLDivElement>(null);
  const isAtBottom = useRef(true);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const threshold = 50;
    isAtBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
  }, []);

  useEffect(() => {
    if (isAtBottom.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="rounded-xl border border-border bg-card">
      {/* 头部 */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Activity size={14} className="text-muted-foreground" />
          <span className="text-sm font-medium">挂卡日志</span>
          {logs.length > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {logs.length}
            </span>
          )}
        </div>
        {logs.length > 0 && (
          <button
            onClick={clearLogs}
            className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Trash2 size={12} />
            清空
          </button>
        )}
      </div>

      {/* 日志列表 */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="max-h-48 overflow-y-auto px-4 py-2"
      >
        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground/50">
            <Activity size={24} />
            <p className="mt-2 text-xs">暂无日志</p>
            <p className="text-[10px]">启动挂卡后将显示进度日志</p>
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {logs.map((entry) => (
              <LogEntryItem key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
