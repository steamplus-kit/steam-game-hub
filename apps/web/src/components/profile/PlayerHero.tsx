/**
 * 玩家档案 Hero 卡片
 *
 * 特性:
 *   - 渐变背景 + 紫色径向光晕 + 底部 1.5px 渐变线
 *   - 80px 圆角头像 + 蓝色 2px border + 等级徽章右下浮起
 *   - 4 列统计卡(蓝/紫/青/绿),顶部图标 + 大数字 + 标签
 *   - 悬停上浮 + 边框变紫 + box-shadow
 */

import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Award, Users, Clock, RefreshCw, Check } from 'lucide-react';
import { Card } from '../ui/card';
import { cn } from '../../lib/utils';
import { ROUTES } from '../../router';

export interface PlayerHeroStats {
  gameCount: number;
  badgeCount: number;
  friendCount: number | string;
  totalHours: number;
}

export interface PlayerHeroProps {
  personaName: string;
  avatarUrl: string;
  steamId?: string;
  level: number;
  countryCode?: string;
  profileUrl?: string;
  stats: PlayerHeroStats;
  loading?: boolean;
  onRefresh?: () => void;
  className?: string;
  compact?: boolean;
}

export function PlayerHero({
  personaName,
  avatarUrl,
  steamId,
  level,
  // profileUrl is reserved for future "view profile" link; not rendered here
  stats,
  loading = false,
  onRefresh,
  className,
  compact = false,
}: PlayerHeroProps) {
  const navigate = useNavigate();
  const displayHours = stats.totalHours >= 1000
    ? `${(stats.totalHours / 1000).toFixed(1)}k`
    : `${stats.totalHours}`;
  const levelStr = level > 0 ? String(level) : '?';

  return (
    <Card
      className={cn(
        'relative overflow-visible border-violet-500/15 bg-gradient-to-br from-[#1a1633] via-[#16142b] to-[#0f0d20] shadow-[0_10px_40px_rgba(0,0,0,0.45)]',
        className,
      )}
    >
      {/* 右上紫色径向光晕 */}
      <div className="pointer-events-none absolute -top-[50px] -right-[40px] h-[180px] w-[180px] rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.4)_0%,transparent_60%)]" />
      {/* 底部渐变线 */}
      <div className="pointer-events-none absolute bottom-0 left-[10%] right-[10%] h-[1.5px] bg-gradient-to-r from-transparent via-violet-500/60 to-transparent" />

      <div className="relative z-10 p-4">
        {/* 头像 + 等级 + 名称 */}
        <div className="mb-4 flex items-center gap-3">
          <div className="relative shrink-0">
            <img
              src={avatarUrl}
              alt={personaName}
              className="h-20 w-20 rounded-[22px] border-2 border-sky-400/50 bg-[#1b2838] object-cover shadow-[0_8px_24px_rgba(0,0,0,0.4),0_0_0_4px_rgba(102,192,244,0.08)]"
              onError={(e) => {
                (e.target as HTMLImageElement).src = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="%231b2838"/><text x="40" y="48" text-anchor="middle" font-size="30" fill="%2366c0f4">${(personaName || '?').slice(0, 1).toUpperCase()}</text></svg>`;
              }}
            />
            <div className="absolute -right-2 -bottom-2 flex h-7 min-w-[38px] items-center justify-center rounded-[14px] bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 px-2 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(139,92,246,0.5),0_0_0_3px_#16142b]">
              {levelStr}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2">
              <h2 className="truncate text-[19px] font-bold leading-tight text-white tracking-tight">
                {personaName}
              </h2>
              <div
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-violet-500 to-blue-500 shadow-[0_2px_6px_rgba(139,92,246,0.4)]"
                title="已认证玩家"
              >
                <Check size={12} className="text-white" strokeWidth={3} />
              </div>
            </div>
            <div className="truncate font-mono text-[10px] text-slate-400/90 tracking-wider">
              STEAM ID: <b className="font-semibold text-violet-300">{steamId || '?'}</b>
            </div>
          </div>

          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={loading}
              className={cn(
                'flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-violet-500/25 bg-gradient-to-br from-violet-500/[0.18] to-blue-500/[0.1] text-violet-300 transition-all hover:from-violet-500/[0.3] hover:to-blue-500/[0.18] hover:text-white',
                loading && 'opacity-60',
              )}
              title="刷新用户数据"
            >
              <RefreshCw
                size={14}
                className={cn(loading && 'animate-spin')}
              />
            </button>
          )}
        </div>

        {/* 4 列统计卡 */}
        <div className={cn(
          'grid gap-2',
          compact ? 'grid-cols-4' : 'grid-cols-4',
        )}>
          <StatCell
            icon={BarChart3}
            value={stats.gameCount.toLocaleString()}
            label="Games"
            color="blue"
            onClick={() => navigate(ROUTES.LIBRARY)}
          />
          <StatCell
            icon={Award}
            value={stats.badgeCount.toLocaleString()}
            label="Badges"
            color="purple"
            onClick={() => navigate(ROUTES.PROFILE)}
          />
          <StatCell
            icon={Users}
            value={String(stats.friendCount)}
            label="Friends"
            color="cyan"
            onClick={() => navigate(ROUTES.SOCIAL)}
          />
          <StatCell
            icon={Clock}
            value={`${displayHours}h`}
            label="Playtime"
            color="green"
            onClick={() => navigate(ROUTES.PLAYTIME)}
          />
        </div>
      </div>
    </Card>
  );
}

type StatColor = 'blue' | 'purple' | 'cyan' | 'green';

const COLOR_MAP: Record<StatColor, { text: string; bg: string }> = {
  blue: { text: 'text-blue-300', bg: 'from-blue-500/22 to-blue-700/8' },
  purple: { text: 'text-violet-300', bg: 'from-violet-500/22 to-violet-700/8' },
  cyan: { text: 'text-cyan-300', bg: 'from-cyan-500/22 to-cyan-700/8' },
  green: { text: 'text-emerald-300', bg: 'from-emerald-500/22 to-emerald-700/8' },
};

function StatCell({
  icon: Icon,
  value,
  label,
  color,
  onClick,
}: {
  icon: typeof BarChart3;
  value: string;
  label: string;
  color: StatColor;
  onClick?: () => void;
}) {
  const c = COLOR_MAP[color];
  const Wrapper = onClick ? motion.button : 'div';
  return (
    <Wrapper
      {...(onClick && {
        whileHover: { y: -1 },
        transition: { duration: 0.2 },
      })}
      onClick={onClick}
      className={cn(
        'group relative overflow-hidden rounded-[14px] border border-white/[0.06] bg-gradient-to-br p-2 text-center transition-all',
        c.bg,
        onClick && 'cursor-pointer hover:border-violet-500/30 hover:shadow-[0_6px_16px_rgba(0,0,0,0.3)]',
      )}
    >
      {/* 顶部装饰条 */}
      <div
        className={cn(
          'pointer-events-none absolute top-0 left-1/2 h-px w-2/5 -translate-x-1/2 bg-gradient-to-r from-transparent via-current to-transparent opacity-35',
          c.text,
        )}
      />
      <div className="mb-1.5 flex h-8 w-8 mx-auto items-center justify-center rounded-lg bg-white/5">
        <Icon size={16} className={c.text} />
      </div>
      <div className={cn('text-[18px] font-bold leading-tight tracking-tight', c.text)}>
        {value}
      </div>
      <div className="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
    </Wrapper>
  );
}
