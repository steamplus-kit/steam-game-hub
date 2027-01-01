/**
 * Steam 状态卡片组件
 */


import { usePlaytimeTracker } from '../../hooks/usePlaytimeTracker';
import { useLocalGameStore } from '../../store/localGameStore';

interface SteamStatusCardProps {
  className?: string;
}

export function SteamStatusCard({ className = '' }: SteamStatusCardProps) {
  const { isTracking, currentAppId, elapsed, steamStatus, refresh } = usePlaytimeTracker();
  const { games, scanning, scanGames, lastScanTime } = useLocalGameStore();

  // 格式化时间为 HH:MM:SS
  const formatElapsed = (seconds: number): string => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className={`rounded-lg border border-border bg-card p-4 ${className}`}>
      <h3 className="mb-3 text-lg font-semibold text-foreground">Steam 状态</h3>

      {/* 运行状态 */}
      <div className="mb-3 flex items-center gap-2">
        <div
          className={`h-3 w-3 rounded-full ${
            steamStatus?.isRunning ? 'bg-green-500' : 'bg-gray-500'
          }`}
        />
        <span className="text-sm text-muted-foreground">
          {steamStatus?.isRunning ? '运行中' : '未运行'}
        </span>
      </div>

      {/* Steam 信息 */}
      {steamStatus?.isRunning && (
        <div className="mb-3 space-y-1 text-sm">
          {steamStatus.pid && (
            <p className="text-muted-foreground">
              PID: <span className="text-foreground">{steamStatus.pid}</span>
            </p>
          )}
          {steamStatus.activeUser && (
            <p className="text-muted-foreground">
              用户: <span className="text-foreground">{steamStatus.activeUser}</span>
            </p>
          )}
          {steamStatus.steamPath && (
            <p className="text-muted-foreground">
              路径: <span className="text-foreground text-xs">{steamStatus.steamPath}</span>
            </p>
          )}
        </div>
      )}

      {/* 当前游戏 */}
      {isTracking && currentAppId && (
        <div className="mb-3 rounded-md bg-primary/10 p-2">
          <p className="text-sm font-medium text-primary">
            正在游玩: AppID {currentAppId}
          </p>
          <p className="text-xs text-muted-foreground">
            已游玩: {formatElapsed(elapsed)}
          </p>
        </div>
      )}

      {/* 本地游戏统计 */}
      <div className="mb-3 border-t border-border pt-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">本地游戏</span>
          <span className="text-sm font-medium text-foreground">{games.length}</span>
        </div>
        {lastScanTime && (
          <p className="text-xs text-muted-foreground">
            上次扫描: {new Date(lastScanTime).toLocaleString()}
          </p>
        )}
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-2">
        <button
          onClick={refresh}
          className="rounded-md bg-secondary px-3 py-1.5 text-xs text-secondary-foreground hover:bg-secondary/80"
        >
          刷新状态
        </button>
        <button
          onClick={scanGames}
          disabled={scanning}
          className="rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground hover:bg-primary/80 disabled:opacity-50"
        >
          {scanning ? '扫描中...' : '扫描游戏'}
        </button>
      </div>
    </div>
  );
}
