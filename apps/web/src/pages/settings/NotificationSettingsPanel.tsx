/**
 * 通知设置面板
 *
 * 在 SettingsPage 的「通知」Tab 中渲染。
 * 直接读写 notificationStore（镜像自 NotificationService），所有变更即时持久化。
 *
 * 包含：
 * - 通知总开关 + 权限状态
 * - 各通知类型独立开关（价格变动/游戏打折/卡牌挂卡/好友游玩/系统）
 * - 静默时段设置（支持跨午夜）
 * - 场景级细化配置
 */

import { useEffect } from 'react';
import {
  Bell,
  TrendingDown,
  Tag,
  CreditCard,
  Users,
  Info,
  Shield,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { useNotificationStore } from '@/store/notificationStore';
import { cn } from '@/lib/utils';
import type { NotificationType } from '@/types/notification';

// ============================================================
// 通知类型元数据
// ============================================================

const NOTIFICATION_TYPES: {
  type: NotificationType;
  label: string;
  description: string;
  icon: typeof Bell;
}[] = [
  {
    type: 'price-drop',
    label: '价格变动',
    description: '愿望单游戏降价或达到史低时通知',
    icon: TrendingDown,
  },
  {
    type: 'game-discount',
    label: '游戏打折',
    description: '愿望单游戏开始打折时通知',
    icon: Tag,
  },
  {
    type: 'card-drop',
    label: '卡牌挂卡',
    description: '挂卡完成或掉卡时通知',
    icon: CreditCard,
  },
  {
    type: 'friend-playing',
    label: '好友游玩',
    description: '好友开始游戏时通知',
    icon: Users,
  },
  {
    type: 'system',
    label: '系统通知',
    description: '应用更新、数据同步等系统消息',
    icon: Info,
  },
];

// ============================================================
// Toggle 开关组件
// ============================================================

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-secondary',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <div
        className={cn(
          'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

// ============================================================
// 主面板
// ============================================================

export function NotificationSettingsPanel() {
  const {
    config,
    initialized,
    init,
    setEnabled,
    setTypeEnabled,
    updateConfig,
    requestPermission,
  } = useNotificationStore();

  // 首次进入通知 Tab 时初始化服务
  useEffect(() => {
    if (!initialized) {
      void init();
    }
  }, [initialized, init]);

  return (
    <div className="space-y-6">
      {/* ═══ 总开关与权限 ═══ */}
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Bell size={20} />
          通知总开关
        </h2>
        <div className="mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">启用通知服务</p>
              <p className="text-xs text-muted-foreground">
                开启后将根据下方设置在价格变动、游戏打折等场景发送通知
              </p>
            </div>
            <Toggle
              checked={config.enabled}
              onChange={(v) => void setEnabled(v)}
            />
          </div>

          {/* 权限状态 */}
          <div className="flex items-center justify-between border-t border-border pt-4">
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">系统通知权限</p>
                <p className="text-xs text-muted-foreground">
                  {config.permission === 'granted' && '已授权'}
                  {config.permission === 'denied' && '已被拒绝（请在系统设置中允许）'}
                  {config.permission === 'default' && '尚未请求'}
                </p>
              </div>
            </div>
            {config.permission !== 'granted' && (
              <button
                onClick={() => void requestPermission()}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                请求权限
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ═══ 通知类型 ═══ */}
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Bell size={20} />
          通知类型
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          每种通知可独立开关，关闭后不再接收该类型通知
        </p>
        <div className="mt-4 space-y-4">
          {NOTIFICATION_TYPES.map(({ type, label, description, icon: Icon }) => (
            <div key={type} className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent">
                  <Icon size={16} className="text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
              </div>
              <Toggle
                checked={config.typeEnabled[type]}
                onChange={(v) => void setTypeEnabled(type, v)}
                disabled={!config.enabled}
              />
            </div>
          ))}
        </div>
      </div>

      {/* ═══ 静默时段 ═══ */}
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Clock size={20} />
          静默时段
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          在此时间段内，low/normal 优先级通知不弹窗（仍记录到历史）。支持跨午夜，如 23:00-08:00。
        </p>
        <div className="mt-4 flex items-center gap-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">开始</label>
            <input
              type="time"
              value={config.quietHours.start}
              onChange={(e) =>
                void updateConfig({
                  quietHours: { ...config.quietHours, start: e.target.value },
                })
              }
              className="mt-1 h-10 w-32 rounded-lg border border-border bg-background px-3 text-sm"
            />
          </div>
          <span className="mt-5 text-muted-foreground">—</span>
          <div>
            <label className="text-xs font-medium text-muted-foreground">结束</label>
            <input
              type="time"
              value={config.quietHours.end}
              onChange={(e) =>
                void updateConfig({
                  quietHours: { ...config.quietHours, end: e.target.value },
                })
              }
              className="mt-1 h-10 w-32 rounded-lg border border-border bg-background px-3 text-sm"
            />
          </div>
          <button
            onClick={() =>
              void updateConfig({
                quietHours: { start: '23:00', end: '08:00' },
              })
            }
            className="mt-5 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent"
          >
            恢复默认
          </button>
        </div>
      </div>

      {/* ═══ 场景设置 ═══ */}
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <SlidersHorizontal size={20} className="text-muted-foreground" />
          场景设置
        </h2>
        <div className="mt-4 space-y-4">
          {/* 价格变动 */}
          <div className="space-y-3 border-b border-border pb-4">
            <div className="flex items-center gap-2">
              <TrendingDown size={16} className="text-green-400" />
              <span className="text-sm font-medium">价格变动</span>
            </div>
            <div className="ml-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">最小降价百分比</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={config.priceDrop.minDiscountPercent}
                    onChange={(e) =>
                      void updateConfig({
                        priceDrop: {
                          ...config.priceDrop,
                          minDiscountPercent: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                        },
                      })
                    }
                    className="h-8 w-20 rounded-lg border border-border bg-background px-3 text-sm"
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">仅通知愿望单游戏</span>
                <Toggle
                  checked={config.priceDrop.onlyWishlist}
                  onChange={(v) =>
                    void updateConfig({
                      priceDrop: { ...config.priceDrop, onlyWishlist: v },
                    })
                  }
                  disabled={!config.enabled}
                />
              </div>
            </div>
          </div>

          {/* 游戏打折 */}
          <div className="space-y-3 border-b border-border pb-4">
            <div className="flex items-center gap-2">
              <Tag size={16} className="text-blue-400" />
              <span className="text-sm font-medium">游戏打折</span>
            </div>
            <div className="ml-6">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">仅通知愿望单游戏</span>
                <Toggle
                  checked={config.gameDiscount.onlyWishlist}
                  onChange={(v) =>
                    void updateConfig({
                      gameDiscount: { ...config.gameDiscount, onlyWishlist: v },
                    })
                  }
                  disabled={!config.enabled}
                />
              </div>
            </div>
          </div>

          {/* 好友游玩 */}
          <div className="space-y-3 border-b border-border pb-4">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-orange-400" />
              <span className="text-sm font-medium">好友游玩</span>
            </div>
            <div className="ml-6">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">仅通知收藏好友</span>
                <Toggle
                  checked={config.friendPlaying.onlyFavorites}
                  onChange={(v) =>
                    void updateConfig({
                      friendPlaying: { ...config.friendPlaying, onlyFavorites: v },
                    })
                  }
                  disabled={!config.enabled}
                />
              </div>
            </div>
          </div>

          {/* 卡牌挂卡 */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <CreditCard size={16} className="text-purple-400" />
              <span className="text-sm font-medium">卡牌挂卡</span>
            </div>
            <div className="ml-6">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-muted-foreground">每掉一张卡都通知</span>
                  <p className="text-[10px] text-muted-foreground/60">
                    默认关闭（仅挂卡完成时通知）
                  </p>
                </div>
                <Toggle
                  checked={config.cardDrop.notifyPerCard}
                  onChange={(v) =>
                    void updateConfig({
                      cardDrop: { ...config.cardDrop, notifyPerCard: v },
                    })
                  }
                  disabled={!config.enabled}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
