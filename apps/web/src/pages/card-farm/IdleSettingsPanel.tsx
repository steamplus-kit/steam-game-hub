/**
 * 挂卡设置面板组件
 *
 * 配置同时挂卡数量、切换间隔等参数。
 */

import { memo, useCallback } from 'react';
import { Settings, Users, Clock, RotateCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useIdleStore } from '../../store/idleStore';

interface IdleSettingsPanelProps {
  disabled?: boolean;
}

const CONCURRENT_OPTIONS = [1, 2, 3, 5, 10];
const INTERVAL_OPTIONS = [15, 30, 60, 120, 300];

export const IdleSettingsPanel = memo(function IdleSettingsPanel({
  disabled,
}: IdleSettingsPanelProps) {
  const { idleSettings, updateIdleSettings } = useIdleStore();

  const handleMaxConcurrentChange = useCallback(
    (value: number) => {
      updateIdleSettings({ maxConcurrent: value });
    },
    [updateIdleSettings],
  );

  const handleSwitchIntervalChange = useCallback(
    (value: number) => {
      updateIdleSettings({ switchInterval: value });
    },
    [updateIdleSettings],
  );

  const handleAutoRotateChange = useCallback(
    (value: boolean) => {
      updateIdleSettings({ autoRotate: value });
    },
    [updateIdleSettings],
  );

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 mb-4">
        <Settings size={14} className="text-muted-foreground" />
        <span className="text-sm font-medium">挂卡设置</span>
      </div>

      <div className="space-y-4">
        {/* 最大同时挂卡数 */}
        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-2">
            <Users size={12} />
            同时挂卡游戏数量
          </label>
          <div className="flex flex-wrap gap-2">
            {CONCURRENT_OPTIONS.map((value) => (
              <button
                key={value}
                onClick={() => handleMaxConcurrentChange(value)}
                disabled={disabled}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  idleSettings.maxConcurrent === value
                    ? 'bg-emerald-500 text-white'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                  disabled && 'opacity-50 cursor-not-allowed',
                )}
              >
                {value}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            同时运行的挂卡游戏数量，推荐 3 个
          </p>
        </div>

        {/* 切换间隔 */}
        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-2">
            <Clock size={12} />
            切换间隔（秒）
          </label>
          <div className="flex flex-wrap gap-2">
            {INTERVAL_OPTIONS.map((value) => (
              <button
                key={value}
                onClick={() => handleSwitchIntervalChange(value)}
                disabled={disabled}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  idleSettings.switchInterval === value
                    ? 'bg-emerald-500 text-white'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                  disabled && 'opacity-50 cursor-not-allowed',
                )}
              >
                {value}s
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            队列中游戏轮换的时间间隔
          </p>
        </div>

        {/* 自动轮换开关 */}
        <div className="flex items-center justify-between">
          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <RotateCw size={12} />
              自动轮换
            </label>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              启用后将按间隔自动切换队列中的游戏
            </p>
          </div>
          <button
            onClick={() => handleAutoRotateChange(!idleSettings.autoRotate)}
            disabled={disabled}
            className={cn(
              'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
              idleSettings.autoRotate ? 'bg-emerald-500' : 'bg-muted',
              disabled && 'opacity-50 cursor-not-allowed',
            )}
          >
            <span
              className={cn(
                'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                idleSettings.autoRotate ? 'translate-x-6' : 'translate-x-1',
              )}
            />
          </button>
        </div>
      </div>
    </div>
  );
});
