/**
 * 全局用户选择浮窗
 * 支持: 选择已有用户 / 添加新用户 / 平台切换
 * 通过快捷键 Ctrl/Cmd + K 或顶栏按钮触发
 */

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { X, Search, Gamepad2, Trophy, Plus, Check, User, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformStore } from '../../store/platformStore';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { ROUTES, PLATFORM_HOME } from '../../router';
import { calculateTrophyLevel } from '../../pages/playstation/constants';
import type { PlatformType, PlatformUserRecord } from '../../db/types';

// ─── 平台配置 ───

const PLATFORM_INFO: Record<PlatformType, {
  label: string;
  shortLabel: string;
  gradient: string;
  hoverBg: string;
  activeBg: string;
  activeBorder: string;
  icon: typeof Gamepad2;
  textColor: string;
  badgeBg: string;
}> = {
  steam: {
    label: 'Steam',
    shortLabel: 'Steam',
    gradient: 'from-blue-500 to-cyan-500',
    hoverBg: 'hover:bg-blue-500/10',
    activeBg: 'bg-blue-500/15',
    activeBorder: 'border-blue-500/40',
    icon: Gamepad2,
    textColor: 'text-blue-400',
    badgeBg: 'bg-blue-500/20',
  },
  playstation: {
    label: 'PlayStation',
    shortLabel: 'PS',
    gradient: 'from-[#003087] to-[#0070D1]',
    hoverBg: 'hover:bg-[#003087]/10',
    activeBg: 'bg-[#003087]/15',
    activeBorder: 'border-[#003087]/40',
    icon: Trophy,
    textColor: 'text-[#0070D1]',
    badgeBg: 'bg-[#003087]/20',
  },
  nintendo: {
    label: 'Nintendo Switch',
    shortLabel: 'NS',
    gradient: 'from-[#E60012] to-[#FF6B00]',
    hoverBg: 'hover:bg-[#E60012]/10',
    activeBg: 'bg-[#E60012]/15',
    activeBorder: 'border-[#E60012]/40',
    icon: Gamepad2,
    textColor: 'text-[#E60012]',
    badgeBg: 'bg-[#E60012]/20',
  },
};

// ─── 组件 ───

interface UserSelectionModalProps {
  open: boolean;
  onClose: () => void;
}

export function UserSelectionModal({ open, onClose }: UserSelectionModalProps) {
  const navigate = useNavigate();
  const { user: currentUser, allUsers } = usePlatformContext();
  const switchUserFn = usePlatformStore((s) => s.switchUser);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformType | 'all'>('all');

  // 重置状态
  useEffect(() => {
    if (open) {
      setSearchQuery('');
      setSelectedPlatform('all');
    }
  }, [open]);

  // ESC 关闭
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  // 过滤用户
  const filteredUsers = allUsers.filter((u) => {
    const matchesPlatform = selectedPlatform === 'all' || u.platform === selectedPlatform;
    const matchesSearch = !searchQuery ||
      (u.displayName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.platformUserId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.psnOnlineId || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesPlatform && matchesSearch;
  });

  // 按平台分组
  const groupedUsers = filteredUsers.reduce<Record<PlatformType, PlatformUserRecord[]>>(
    (acc, u) => {
      (acc[u.platform] ??= []).push(u);
      return acc;
    },
    { steam: [], playstation: [], nintendo: [] }
  );

  // 切换用户
  const handleSelectUser = useCallback(async (targetUser: PlatformUserRecord) => {
    try {
      // switchUser 内部已自动完成 userSettings 加载和业务 Store 重新水合
      await switchUserFn(targetUser.platform, targetUser.platformUserId);
      onClose();
      // 导航到对应平台默认页面
      navigate(PLATFORM_HOME[targetUser.platform]);
    } catch (err) {
      console.error('切换用户失败:', err);
    }
  }, [switchUserFn, navigate, onClose]);

  // 统计
  const steamCount = allUsers.filter(u => u.platform === 'steam').length;
  const psCount = allUsers.filter(u => u.platform === 'playstation').length;

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* 遮罩 */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />

          {/* 浮窗 */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed left-1/2 top-1/2 z-[101] w-full max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
          >
            {/* 头部 */}
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">切换用户</h2>
                <p className="text-sm text-muted-foreground">
                  {allUsers.length} 个已注册用户 · Steam {steamCount} · PS {psCount}
                </p>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
              >
                <X size={18} />
              </button>
            </div>

            {/* 搜索 + 平台筛选 */}
            <div className="border-b border-border px-6 py-3">
              <div className="flex items-center gap-3">
                {/* 搜索框 */}
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    autoFocus
                    placeholder="搜索用户名或 ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>

                {/* 平台筛选 */}
                <div className="flex items-center gap-1">
                  {(['all', 'steam', 'playstation'] as const).map((p) => {
                    const isActive = selectedPlatform === p;
                    const label = p === 'all' ? '全部' : p === 'steam' ? 'Steam' : 'PS';
                    return (
                      <button
                        key={p}
                        onClick={() => setSelectedPlatform(p)}
                        className={cn(
                          'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                          isActive
                            ? 'bg-primary/15 text-primary'
                            : 'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground'
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 用户列表 */}
            <div className="max-h-[400px] overflow-y-auto px-3 py-3">
              {filteredUsers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <User size={40} className="mb-3 opacity-30" />
                  <p className="text-sm">
                    {searchQuery ? '未找到匹配的用户' : '暂无注册用户'}
                  </p>
                  <p className="mt-1 text-xs">
                    {searchQuery ? '尝试其他关键词' : '请先添加平台用户'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {(Object.keys(groupedUsers) as PlatformType[]).map((platform) => {
                    const users = groupedUsers[platform];
                    if (users.length === 0) return null;
                    const info = PLATFORM_INFO[platform];

                    return (
                      <div key={platform}>
                        {/* 平台分组标题 */}
                        <div className="mb-2 flex items-center gap-2 px-3">
                          <div className={cn('flex h-5 w-5 items-center justify-center rounded bg-gradient-to-br', info.gradient)}>
                            <info.icon size={10} className="text-white" />
                          </div>
                          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {info.label}
                          </span>
                          <span className="text-[10px] text-muted-foreground/60">
                            {users.length} 用户
                          </span>
                        </div>

                        {/* 用户卡片 */}
                        <div className="space-y-1">
                          {users.map((u, index) => {
                            const isCurrent = u.id === currentUser?.id;
                            const initial = (u.displayName || 'U').charAt(0).toUpperCase();

                            return (
                              <motion.button
                                key={u.id}
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: index * 0.03 }}
                                onClick={() => handleSelectUser(u)}
                                disabled={isCurrent}
                                className={cn(
                                  'flex w-full items-center gap-4 rounded-xl px-4 py-3 text-left transition-all',
                                  isCurrent
                                    ? 'bg-primary/10 ring-1 ring-primary/20 cursor-default'
                                    : cn('cursor-pointer', info.hoverBg, 'hover:ring-1 hover:ring-border')
                                )}
                              >
                                {/* 头像 */}
                                <div className="relative">
                                  <div className={cn(
                                    'h-11 w-11 overflow-hidden rounded-xl bg-gradient-to-br',
                                    info.gradient
                                  )}>
                                    {u.avatarUrl ? (
                                      <img src={u.avatarUrl} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                      <span className="flex h-full w-full items-center justify-center text-sm font-bold text-white">
                                        {initial}
                                      </span>
                                    )}
                                  </div>
                                  {isCurrent && (
                                    <motion.div
                                      initial={{ scale: 0 }}
                                      animate={{ scale: 1 }}
                                      className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary shadow-lg"
                                    >
                                      <Check size={10} className="text-primary-foreground" />
                                    </motion.div>
                                  )}
                                </div>

                                {/* 用户信息 */}
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-foreground">
                                    {u.displayName || u.platformUserId}
                                  </p>
                                  <div className="mt-0.5 flex items-center gap-2">
                                    {platform === 'steam' && (
                                      <span className={cn('text-xs', info.textColor)}>
                                        Lv.{u.steamLevel ?? '-'}
                                      </span>
                                    )}
                                    {platform === 'playstation' && (
                                      <span className={cn('text-xs', info.textColor)}>
                                        {(() => {
                                          const earned = (u as unknown as { metadata?: { earnedTrophies?: unknown } }).metadata?.earnedTrophies;
                                          return typeof earned === 'number' ? `Lv.${calculateTrophyLevel(earned)}` : u.psnOnlineId ?? '';
                                        })()}
                                      </span>
                                    )}
                                    {u.psnOnlineId && platform === 'playstation' && (
                                      <span className="text-xs text-muted-foreground">
                                        {u.psnOnlineId}
                                      </span>
                                    )}
                                    {(u as unknown as { countryCode?: string }).countryCode && (
                                      <span className="text-xs text-muted-foreground">
                                        {(u as unknown as { countryCode?: string }).countryCode}
                                      </span>
                                    )}
                                    {isCurrent && (
                                      <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-medium', info.badgeBg, info.textColor)}>
                                        当前
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* 箭头 */}
                                {!isCurrent && (
                                  <ChevronRight size={16} className="flex-shrink-0 text-muted-foreground/40" />
                                )}
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 底部操作栏 */}
            <div className="border-t border-border px-6 py-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  按 <kbd className="rounded bg-foreground/[0.08] px-1.5 py-0.5 text-[10px] font-mono">Esc</kbd> 关闭
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      onClose();
                      navigate(ROUTES.SETTINGS);
                    }}
                    className="flex items-center gap-2 rounded-lg bg-foreground/[0.06] px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.10]"
                  >
                    <Plus size={14} />
                    添加用户
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// ─── Hook: 快捷键触发 ───

/**
 * 全局用户选择浮窗管理
 * - Ctrl/Cmd + K 触发
 * - 返回 open 状态和控制方法
 */
export function useUserSelection() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return {
    open,
    openModal: () => setOpen(true),
    closeModal: () => setOpen(false),
    toggle: () => setOpen(prev => !prev),
  };
}
