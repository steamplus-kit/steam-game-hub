/**
 * 用户面板 — 多平台面包屑下拉菜单
 * 左下角显示: [平台图标] 用户名 ▾
 * 下拉菜单支持: 当前平台用户切换 / 其他平台用户 / 添加新用户
 */

import { ChevronDown, Settings, Plus, Gamepad2, Trophy, Check } from 'lucide-react';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../../lib/utils';
import { usePlatformStore } from '../../store/platformStore';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { ROUTES, PLATFORM_HOME, PLATFORM_SETTINGS } from '../../router';
import { calculateTrophyLevel } from '../../pages/playstation/constants';
import type { PlatformType, PlatformUserRecord } from '../../db/types';

// ─── 平台品牌 ───

const PLATFORM_META: Record<PlatformType, {
  label: string;
  icon: typeof Gamepad2;
  color: string;
  bgColor: string;
  gradient: string;
}> = {
  steam: {
    label: 'Steam',
    icon: Gamepad2,
    color: 'text-blue-400',
    bgColor: 'bg-blue-500/15',
    gradient: 'from-blue-500 to-cyan-500',
  },
  playstation: {
    label: 'PlayStation',
    icon: Gamepad2,
    color: 'text-[#0070D1]',
    bgColor: 'bg-[#003087]/15',
    gradient: 'from-[#003087] to-[#0070D1]',
  },
  nintendo: {
    label: 'Nintendo Switch',
    icon: Gamepad2,
    color: 'text-[#E60012]',
    bgColor: 'bg-[#E60012]/15',
    gradient: 'from-[#E60012] to-[#FF6B00]',
  },
};

// ─── 子组件 ───

/** 获取用户等级 — 平台感知 */
function getUserLevel(user: PlatformUserRecord): number {
  if (user.platform === 'steam') return user.steamLevel ?? 0;
  if (user.platform === 'playstation') {
    const earned = (user as unknown as { metadata?: { earnedTrophies?: unknown } }).metadata?.earnedTrophies;
    if (typeof earned === 'number') return calculateTrophyLevel(earned);
  }
  return 0;
}

/** 平台用户行 */
function UserRow({
  user,
  isActive,
  onSelect,
}: {
  user: PlatformUserRecord;
  isActive: boolean;
  onSelect: () => void;
}) {
  const meta = PLATFORM_META[user.platform];
  const initial = (user.displayName || 'U').charAt(0).toUpperCase();
  const level = getUserLevel(user);

  return (
    <button
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
        isActive
          ? 'bg-foreground/[0.08] text-foreground'
          : 'text-secondary-foreground hover:bg-foreground/[0.05] hover:text-foreground'
      )}
    >
      {/* 头像 */}
      <div className={cn('relative h-8 w-8 flex-shrink-0 overflow-hidden rounded-lg bg-gradient-to-br', meta.gradient)}>
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">
            {initial}
          </span>
        )}
      </div>

      {/* 用户信息 */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{user.displayName || user.platformUserId}</p>
        <p className="text-[11px] text-muted-foreground">
          {user.platform === 'steam' ? `Lv.${level || '-'}` : user.psnOnlineId ?? meta.label}
        </p>
      </div>

      {/* 当前活跃指示 */}
      {isActive && (
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20"
        >
          <Check size={12} className="text-primary" />
        </motion.div>
      )}
    </button>
  );
}

/** 添加用户行 */
function AddUserRow({ platform, onClick }: { platform: PlatformType; onClick: () => void }) {
  const meta = PLATFORM_META[platform];
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-secondary-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
    >
      <div className={cn('flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-foreground/20')}>
        <Plus size={14} className="text-foreground/40" />
      </div>
      <span className="text-sm">添加 {meta.label} 用户</span>
    </button>
  );
}

// ─── 主组件 ───

interface UserPanelProps {
  collapsed: boolean;
}

export function UserPanel({ collapsed }: UserPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const { platform, user, allUsers, ready } = usePlatformContext();
  const switchUser = usePlatformStore((s) => s.switchUser);

  const currentPlatform = platform ?? 'steam';
  const meta = PLATFORM_META[currentPlatform];
  const userName = user?.displayName || '未登录';
  const userLevel = user ? getUserLevel(user) : 0;
  const initial = userName.charAt(0).toUpperCase();

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
    return undefined;
  }, [isOpen]);

  // 按平台分组用户
  const usersByPlatform = allUsers.reduce<Record<PlatformType, PlatformUserRecord[]>>(
    (acc, u) => {
      (acc[u.platform] ??= []).push(u);
      return acc;
    },
    { steam: [], playstation: [], nintendo: [] }
  );

  const otherPlatforms = (['steam', 'playstation', 'nintendo'] as PlatformType[]).filter(p => p !== currentPlatform);

  // 切换用户
  const handleSwitchUser = useCallback(async (targetPlatform: PlatformType, platformUserId: string) => {
    try {
      // switchUser 内部已经完成：
      // 1) 更新 activeContext
      // 2) 重新加载 userSettings（按 userId 加载该用户配置）
      // 3) 重新水合所有业务 Store（按 [platform+userId] 索引加载新用户数据）
      // 4) 防止并发切换
      await switchUser(targetPlatform, platformUserId);
      setIsOpen(false);
      // 导航到对应平台默认页面
      navigate(PLATFORM_HOME[targetPlatform]);
    } catch (err) {
      console.error('切换用户失败:', err);
    }
  }, [switchUser, navigate]);

  // 等级颜色
  const getLevelTheme = (level: number) => {
    if (level >= 100) return { color: 'text-amber-400', bg: 'bg-amber-500/15', glow: 'shadow-amber-500/30' };
    if (level >= 50) return { color: 'text-violet-400', bg: 'bg-violet-500/15', glow: 'shadow-violet-500/30' };
    if (level >= 20) return { color: 'text-cyan-400', bg: 'bg-cyan-500/15', glow: 'shadow-cyan-500/30' };
    return { color: 'text-emerald-400', bg: 'bg-emerald-500/15', glow: 'shadow-emerald-500/30' };
  };

  const levelTheme = getLevelTheme(userLevel);

  if (!ready) return null;

  return (
    <div className="border-t border-foreground/[0.06] p-3" ref={dropdownRef}>
      {/* 触发按钮 */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-3 rounded-xl py-2.5 px-3 text-left transition-colors hover:bg-foreground/[0.06] group"
        title={`${meta.label} · ${userName}`}
      >
        {/* 头像 + 平台标识 */}
        <motion.div
          whileHover={{ scale: 1.05 }}
          className="relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg overflow-hidden"
        >
          <div className={cn(
            'absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300',
            'bg-gradient-to-br blur-sm scale-110',
            meta.gradient
          )} />
          <div className={cn(
            'absolute inset-0 rounded-lg border-2 opacity-60',
            'border-blue-400/50 group-hover:border-blue-400/80 transition-colors'
          )} />
          <div className={cn('relative h-8 w-8 rounded-lg bg-gradient-to-br overflow-hidden', meta.gradient)}>
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt="" className="h-8 w-8 rounded-lg object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">{initial}</span>
            )}
          </div>
          {/* 平台徽章 */}
          <div className={cn(
            'absolute -bottom-0.5 -right-0.5 flex items-center justify-center',
            'h-4 w-4 rounded-full text-[8px] font-bold',
            meta.bgColor, 'border border-background/50'
          )}>
            {currentPlatform === 'playstation' ? (
              <Trophy size={8} className={meta.color} />
            ) : (
              <Gamepad2 size={8} className={meta.color} />
            )}
          </div>
        </motion.div>

        {!collapsed && (
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{userName}</p>
              <div className="flex items-center gap-1.5">
                <span className={cn('text-[11px] font-medium', meta.color)}>{meta.label}</span>
                {userLevel > 0 && (
                  <>
                    <span className="text-[11px] text-muted-foreground">·</span>
                    <span className={cn('text-[11px] font-semibold tabular-nums', levelTheme.color)}>
                      Lv.{userLevel}
                    </span>
                  </>
                )}
              </div>
            </div>
            <ChevronDown
              className={cn('h-4 w-4 flex-shrink-0 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')}
            />
          </>
        )}
      </button>

      {/* 下拉菜单 */}
      <AnimatePresence>
        {isOpen && !collapsed && (
          <motion.div
            initial={{ opacity: 0, y: -5, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -5, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="mt-1 overflow-hidden rounded-xl border border-border bg-secondary/80 shadow-xl backdrop-blur-xl"
          >
            {/* 当前平台用户 */}
            <div className="p-1.5">
              <div className="flex items-center gap-2 px-3 py-1.5">
                <span className={cn('text-[11px] font-semibold uppercase tracking-wider', meta.color)}>
                  {meta.label} 用户
                </span>
              </div>
              {usersByPlatform[currentPlatform]?.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  isActive={u.id === user?.id}
                  onSelect={() => handleSwitchUser(u.platform, u.platformUserId)}
                />
              ))}
              <AddUserRow
                platform={currentPlatform}
                onClick={() => {
                  setIsOpen(false);
                  navigate(PLATFORM_SETTINGS[currentPlatform]);
                }}
              />
            </div>

            {/* 其他平台 */}
            {otherPlatforms.map((otherPlatform) => {
              const otherUsers = usersByPlatform[otherPlatform] ?? [];
              const otherMeta = PLATFORM_META[otherPlatform];
              return (
                <div key={otherPlatform} className="border-t border-foreground/[0.06] p-1.5">
                  <div className="flex items-center gap-2 px-3 py-1.5">
                    <span className={cn('text-[11px] font-semibold uppercase tracking-wider', otherMeta.color)}>
                      {otherMeta.label}
                    </span>
                  </div>
                  {otherUsers.map((u) => (
                    <UserRow
                      key={u.id}
                      user={u}
                      isActive={false}
                      onSelect={() => handleSwitchUser(u.platform, u.platformUserId)}
                    />
                  ))}
                  {/* 允许未登录用户切换到其他平台 */}
                  {otherUsers.length === 0 && (
                    <AddUserRow
                      platform={otherPlatform}
                      onClick={() => {
                        setIsOpen(false);
                        navigate(PLATFORM_SETTINGS[otherPlatform]);
                      }}
                    />
                  )}
                </div>
              );
            })}

            {/* 底部操作 */}
            <div className="border-t border-foreground/[0.06] p-1.5">
              <button
                onClick={() => { setIsOpen(false); navigate(ROUTES.SETTINGS); }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-secondary-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
              >
                <Settings className="h-4 w-4" />
                <span>账号管理</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
