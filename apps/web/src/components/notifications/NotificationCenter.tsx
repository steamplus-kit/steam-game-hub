/**
 * 通知中心组件（仅 Tauri 端展示）
 *
 * 包含：
 * - 通知铃铛按钮（带未读数徽章）
 * - 点击展开的通知历史面板（Popover）
 * - 单条通知卡片（类型图标 + 标题 + 正文 + 相对时间）
 *
 * 设计约束：
 * - 仅在 isTauri() 时渲染（Web 端不展示通知历史 UI）
 * - 面板通过 click-outside + Escape 关闭
 * - 通知历史从 notificationStore 获取（镜像自 NotificationService）
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  TrendingDown,
  Tag,
  CreditCard,
  Users,
  Gamepad2,
  UserPlus,
  Trophy,
  Info,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useNotificationStore } from '@/store/notificationStore';
import { isTauri } from '@/lib/tauri';
import { cn } from '@/lib/utils';
import type { NotificationItem, NotificationType } from '@/types/notification';

// ============================================================
// 通知类型 → 图标 / 颜色映射
// ============================================================

const TYPE_CONFIG: Record<
  NotificationType,
  { icon: typeof Bell; color: string; bg: string; label: string }
> = {
  'price-drop': {
    icon: TrendingDown,
    color: 'text-green-400',
    bg: 'bg-green-500/15',
    label: '降价',
  },
  'game-discount': {
    icon: Tag,
    color: 'text-blue-400',
    bg: 'bg-blue-500/15',
    label: '折扣',
  },
  'card-drop': {
    icon: CreditCard,
    color: 'text-purple-400',
    bg: 'bg-purple-500/15',
    label: '挂卡',
  },
  'friend-playing': {
    icon: Users,
    color: 'text-orange-400',
    bg: 'bg-orange-500/15',
    label: '好友',
  },
  'friend-game-end': {
    icon: Gamepad2,
    color: 'text-teal-400',
    bg: 'bg-teal-500/15',
    label: '游戏结束',
  },
  'friend-status': {
    icon: UserPlus,
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
    label: '状态变更',
  },
  'friend-achievement': {
    icon: Trophy,
    color: 'text-amber-400',
    bg: 'bg-amber-500/15',
    label: '好友成就',
  },
  system: {
    icon: Info,
    color: 'text-muted-foreground',
    bg: 'bg-muted/30',
    label: '系统',
  },
};

// ============================================================
// 相对时间工具
// ============================================================

function timeAgo(isoString: string): string {
  const now = Date.now();
  const then = new Date(isoString).getTime();
  const diff = now - then;
  if (diff < 0) return '刚刚';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  const date = new Date(isoString);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

// ============================================================
// 单条通知卡片
// ============================================================

function NotificationCard({
  item,
  onRead,
  onClick,
}: {
  item: NotificationItem;
  onRead: (id: string) => void;
  onClick: (item: NotificationItem) => void;
}) {
  const config = TYPE_CONFIG[item.type] ?? TYPE_CONFIG.system;
  const Icon = config.icon;

  return (
    <div
      className={cn(
        'group relative flex gap-3 rounded-lg p-3 transition-colors',
        'hover:bg-accent/50',
        !item.read && 'bg-primary/[0.06]',
      )}
    >
      {/* 未读指示点 */}
      {!item.read && (
        <span className="absolute left-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-primary" />
      )}

      {/* 类型图标 */}
      <div
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
          config.bg,
        )}
      >
        <Icon size={18} className={config.color} />
      </div>

      {/* 内容 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            {config.label}
          </span>
          <span className="text-[10px] text-muted-foreground/60">
            {timeAgo(item.createdAt)}
          </span>
        </div>
        <p className="mt-0.5 truncate text-sm font-medium text-foreground">
          {item.title}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
          {item.body}
        </p>
      </div>

      {/* 操作按钮 */}
      <div className="relative z-10 flex shrink-0 items-start opacity-0 transition-opacity group-hover:opacity-100">
        {!item.read && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRead(item.id);
            }}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            title="标记已读"
          >
            <CheckCheck size={14} />
          </button>
        )}
      </div>

      {/* 点击层 */}
      <button
        className="absolute inset-0 cursor-pointer"
        onClick={() => onClick(item)}
        aria-label={item.title}
      />
    </div>
  );
}

// ============================================================
// 通知中心主组件
// ============================================================

export function NotificationCenter() {
  // 仅 Tauri 端渲染
  if (!isTauri()) return null;
  return <NotificationCenterInner />;
}

function NotificationCenterInner() {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  const {
    history,
    unreadCount,
    markRead,
    markAllRead,
    clearHistory,
  } = useNotificationStore();

  // click-outside 关闭
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Escape 关闭
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const handleClickItem = useCallback(
    (item: NotificationItem) => {
      if (!item.read) markRead(item.id);
      if (item.actionUrl) {
        // 支持 steam:// 协议和内部路由
        if (item.actionUrl.startsWith('http') || item.actionUrl.startsWith('steam://')) {
          window.open(item.actionUrl, '_blank');
        } else {
          navigate(item.actionUrl);
        }
      }
      setOpen(false);
    },
    [markRead, navigate],
  );

  return (
    <div className="relative">
      {/* 铃铛按钮 */}
      <button
        ref={buttonRef}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'relative flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
          open && 'bg-accent text-foreground',
        )}
        aria-label="通知"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* 通知面板 */}
      {open && (
        <div
          ref={panelRef}
          className="absolute right-0 top-full z-50 mt-2 w-96 origin-top-right rounded-xl border border-border bg-card-solid shadow-2xl"
        >
          {/* 头部 */}
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">通知</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-danger/15 px-2 py-0.5 text-[10px] font-medium text-danger">
                  {unreadCount} 条未读
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  onClick={() => markAllRead()}
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="全部标记已读"
                >
                  <CheckCheck size={14} />
                  全部已读
                </button>
              )}
              {history.length > 0 && (
                <button
                  onClick={() => clearHistory()}
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="清空通知"
                >
                  <Trash2 size={14} />
                  清空
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                title="关闭"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* 通知列表 */}
          <div className="max-h-[420px] overflow-y-auto p-2">
            {history.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <Bell size={32} className="mb-2 opacity-30" />
                <p className="text-sm">暂无通知</p>
              </div>
            ) : (
              <div className="space-y-1">
                {history.map((item) => (
                  <NotificationCard
                    key={item.id}
                    item={item}
                    onRead={markRead}
                    onClick={handleClickItem}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 底部（可选：通知设置入口） */}
          {history.length > 0 && (
            <div className="border-t border-border px-4 py-2 text-center">
              <span className="text-[11px] text-muted-foreground/60">
                共 {history.length} 条通知记录
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
