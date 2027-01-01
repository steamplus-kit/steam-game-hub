/**
 * 挂卡队列面板组件
 *
 * 展示和管理挂卡队列，支持拖拽排序、移除游戏、开始队列挂卡。
 */

import { memo, useCallback } from 'react';
import {
  List,
  Trash2,
  Play,
  Clock,
  CreditCard,
  X,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useIdleStore, type QueueGameItem } from '../../store/idleStore';

interface IdleQueuePanelProps {
  onStartQueue: () => Promise<void>;
  disabled?: boolean;
}

function getSteamImageUrl(appid: number): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`;
}

const QueueItem = memo(function QueueItem({
  game,
  index,
  isActive,
  onRemove,
  onMoveUp,
  onMoveDown,
  disabled,
}: {
  game: QueueGameItem;
  index: number;
  isActive: boolean;
  onRemove: (appid: number) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  disabled?: boolean;
}) {
  const handleRemove = useCallback(() => onRemove(game.appid), [game.appid, onRemove]);
  const handleMoveUp = useCallback(() => onMoveUp(index), [index, onMoveUp]);
  const handleMoveDown = useCallback(() => onMoveDown(index), [index, onMoveDown]);

  return (
    <div
      className={cn(
        'group flex items-center gap-3 rounded-lg border p-2 transition-all duration-200',
        isActive
          ? 'border-emerald-500/50 bg-emerald-500/10'
          : 'border-border bg-card hover:border-emerald-500/30',
      )}
    >
      {/* 序号 */}
      <div
        className={cn(
          'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-medium',
          isActive ? 'bg-emerald-500 text-white' : 'bg-muted text-muted-foreground',
        )}
      >
        {index + 1}
      </div>

      {/* 游戏封面 */}
      <div className="h-10 w-16 flex-shrink-0 overflow-hidden rounded bg-muted">
        <img
          src={getSteamImageUrl(game.appid)}
          alt={game.name}
          className="h-full w-full object-cover"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.src = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NCIgaGVpZ2h0PSI0MCIgdmlld0JveD0iMCAwIDY0IDQwIj48cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNDAiIGZpbGw9IiMxYTFhMWEiLz48dGV4dCB4PSI1MCUiIHk9IjUwJSIgZm9udC1mYW1pbHk9InNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iOCIgZmlsbD0iIzY2NiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZG9taW5hbnQtYmFzZWxpbmU9Im1pZGRsZSI+Tm88L3RleHQ+PC9zdmc+';
            target.onerror = null;
          }}
        />
      </div>

      {/* 游戏信息 */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{game.name}</p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <CreditCard size={10} />
            {game.cardDropRemaining} 卡
          </span>
        </div>
      </div>

      {/* 状态指示 */}
      {isActive && (
        <div className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs text-emerald-400">
          <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          挂卡中
        </div>
      )}

      {/* 操作按钮 */}
      <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          onClick={handleMoveUp}
          disabled={disabled || index === 0}
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
          title="上移"
        >
          <ChevronUp size={14} />
        </button>
        <button
          onClick={handleMoveDown}
          disabled={disabled}
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
          title="下移"
        >
          <ChevronDown size={14} />
        </button>
        <button
          onClick={handleRemove}
          disabled={disabled}
          className="rounded p-1 text-red-400/60 transition-colors hover:bg-red-500/10 hover:text-red-400 disabled:opacity-30"
          title="移除"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
});

export const IdleQueuePanel = memo(function IdleQueuePanel({
  onStartQueue,
  disabled,
}: IdleQueuePanelProps) {
  const { idleQueue, activeAppIds, idleSettings, removeFromQueue, clearQueue, reorderQueue } =
    useIdleStore();

  const handleRemove = useCallback(
    (appid: number) => {
      removeFromQueue(appid);
    },
    [removeFromQueue],
  );

  const handleMoveUp = useCallback(
    (index: number) => {
      if (index > 0) {
        reorderQueue(index, index - 1);
      }
    },
    [reorderQueue],
  );

  const handleMoveDown = useCallback(
    (index: number) => {
      if (index < idleQueue.length - 1) {
        reorderQueue(index, index + 1);
      }
    },
    [idleQueue.length, reorderQueue],
  );

  const handleClearQueue = useCallback(() => {
    clearQueue();
  }, [clearQueue]);

  return (
    <div className="rounded-xl border border-border bg-card">
      {/* 头部 */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <List size={14} className="text-muted-foreground" />
          <span className="text-sm font-medium">挂卡队列</span>
          {idleQueue.length > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {idleQueue.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {idleQueue.length > 0 && (
            <>
              <button
                onClick={onStartQueue}
                disabled={disabled}
                className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-600 disabled:opacity-50"
              >
                <Play size={12} />
                开始队列
              </button>
              <button
                onClick={handleClearQueue}
                disabled={disabled}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Trash2 size={12} />
                清空
              </button>
            </>
          )}
        </div>
      </div>

      {/* 队列设置信息 */}
      {idleQueue.length > 0 && (
        <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <Clock size={12} />
              每 {idleSettings.switchInterval} 秒切换
            </span>
            <span>同时挂 {idleSettings.maxConcurrent} 个游戏</span>
          </div>
        </div>
      )}

      {/* 队列列表 */}
      <div className="max-h-96 overflow-y-auto p-3">
        {idleQueue.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground/50">
            <List size={24} />
            <p className="mt-2 text-xs">暂无队列</p>
            <p className="text-[10px]">从游戏列表中添加游戏到队列</p>
          </div>
        ) : (
          <div className="space-y-2">
            {idleQueue.map((game, index) => (
              <QueueItem
                key={game.appid}
                game={game}
                index={index}
                isActive={activeAppIds.includes(game.appid)}
                onRemove={handleRemove}
                onMoveUp={handleMoveUp}
                onMoveDown={handleMoveDown}
                disabled={disabled}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
