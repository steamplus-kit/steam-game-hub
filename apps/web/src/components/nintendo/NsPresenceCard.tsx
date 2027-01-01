/**
 * Nintendo Switch presence 展示卡
 *
 * 职责：把一次 presence 采样结果渲染成一张卡片——当前游戏、主机型号、
 * 累计时长、在线状态徽标，以及 sidecar 侧的异常提示条。
 *
 * 关键约束：
 * - 纯展示组件：数据全部由父组件通过 props 传入，**不自己发请求、不起轮询**，
 *   避免与页面级的 useNintendoPresence 重复轮询 sidecar。
 * - sidecar 不可用 / 未登录时展示明确的空状态提示，绝不编造游戏名或好友名。
 * - 颜色统一走语义化 token；品牌色仅用于点缀。
 */

import { Gamepad2, Clock, User, AlertTriangle, LogIn } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  NS_COLORS,
  NS_PLATFORMS,
  NS_PRESENCE_STATES,
  formatPlaytime,
} from '@/pages/nintendo/constants';
import type { NintendoKitHealth, NintendoPresence } from '@/services/nintendo/types';

/** 卡片属性 */
interface NsPresenceCardProps {
  /** 当前 presence；sidecar 未运行时为 null */
  presence: NintendoPresence | null;
  /** sidecar 健康状态；sidecar 未运行时为 null */
  health: NintendoKitHealth | null;
  /** 额外的 className */
  className?: string;
}

/**
 * 格式化相对时间
 *
 * @param timestamp epoch 毫秒
 * @returns 「刚刚」/「X 分钟前」/「X 小时前」/「X 天前」
 */
function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return '';

  const diffMs = Date.now() - timestamp;
  if (diffMs < 0) return '刚刚';

  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 1) return '刚刚';
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} 天前`;

  return new Date(timestamp).toLocaleDateString('zh-CN');
}

/** Nintendo presence 展示卡 */
export function NsPresenceCard({ presence, health, className }: NsPresenceCardProps) {
  const title = presence?.displayTitle || '';
  const platformLabel = presence ? NS_PLATFORMS[presence.platform].label : '';
  const friendName = presence?.friendName || '';
  const lastSeenText = presence ? formatRelativeTime(presence.lastSeenAt) : '';

  // 状态徽标：playing 绿色「游玩中」；在线但未游玩 灰色「在线待机」；否则灰色「离线」
  const playing = presence?.playing === true;
  const online = presence?.online === true;
  const badgeState = playing
    ? NS_PRESENCE_STATES.PLAYING
    : online
      ? NS_PRESENCE_STATES.INACTIVE
      : NS_PRESENCE_STATES.OFFLINE;
  const badgeVariant = badgeState.tone === 'active' ? 'success' : 'outline';
  const badgeLabel = badgeState.label;

  // sidecar 未登录：给出可操作的中文指引，而不是空白
  const notLoggedIn = health !== null && health.loggedIn === false;
  // sidecar 自身的轮询错误
  const sidecarError = health?.lastError || null;

  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Gamepad2 className="h-5 w-5 shrink-0" style={{ color: NS_COLORS.primary }} />
              <span className="truncate">{title || '未在游戏中'}</span>
            </CardTitle>
            <CardDescription className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {platformLabel && <span>{platformLabel}</span>}
              {friendName && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3" />
                  来自 {friendName} 的视角
                </span>
              )}
              {presence && presence.totalPlayMinutes > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  累计 {formatPlaytime(presence.totalPlayMinutes)}
                </span>
              )}
            </CardDescription>
          </div>
          <Badge
            variant={badgeVariant}
            className={cn('shrink-0', badgeState.tone !== 'active' && 'text-muted-foreground')}
          >
            {badgeLabel}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* 未登录提示 */}
        {notLoggedIn && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
            <LogIn className="mt-0.5 h-4 w-4 shrink-0" />
            <span>nintendo-kit 未登录，请先在设置页完成小号登录</span>
          </div>
        )}

        {/* sidecar 上报的错误 */}
        {sidecarError && (
          <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{sidecarError}</span>
          </div>
        )}

        {/* 更新时间 */}
        {lastSeenText && <p className="text-xs text-muted-foreground">{lastSeenText}更新</p>}
      </CardContent>
    </Card>
  );
}
