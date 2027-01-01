/**
 * 平台路由守卫
 * 当用户访问某平台路由但该平台未配置账户时，自动重定向到设置页
 */

import { Navigate } from 'react-router-dom';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { ROUTES, PS_ROUTES, NS_ROUTES } from '../../router';
import type { PlatformType } from '../../db/types';
import { Gamepad2, Trophy, LoaderCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

interface PlatformRouteGuardProps {
  /** 路由所属平台 */
  requiredPlatform: PlatformType;
  children: React.ReactNode;
}

export function PlatformRouteGuard({ requiredPlatform, children }: PlatformRouteGuardProps) {
  const { ready, hasPlatform } = usePlatformContext();

  // 仍在加载中
  if (!ready) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <LoaderCircle className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // 检查该平台是否有已配置的账户
  if (!hasPlatform(requiredPlatform)) {
    const meta = PLATFORM_GUARD_META[requiredPlatform];
    const settingsPath =
      requiredPlatform === 'playstation'
        ? PS_ROUTES.SETTINGS
        : requiredPlatform === 'nintendo'
          ? NS_ROUTES.SETTINGS
          : ROUTES.SETTINGS;

    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className={cn(
          'mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br',
          meta.gradient
        )}>
          <meta.icon size={36} className="text-white" />
        </div>
        <h2 className="text-xl font-bold text-foreground">{meta.title}</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">{meta.description}</p>
        <Navigate to={settingsPath} replace />
      </div>
    );
  }

  return <>{children}</>;
}

const PLATFORM_GUARD_META: Record<PlatformType, {
  title: string;
  description: string;
  gradient: string;
  icon: typeof Gamepad2;
}> = {
  steam: {
    title: 'Steam 账户未配置',
    description: '请先在设置中配置 Steam 账户，才能使用 Steam 相关功能。',
    gradient: 'from-blue-500 to-cyan-500',
    icon: Gamepad2,
  },
  playstation: {
    title: 'PlayStation 账户未配置',
    description: '请先在设置中添加 PlayStation Network 账户并配置 NPSSO Token，才能使用 PS 相关功能。',
    gradient: 'from-[#003087] to-[#0070D1]',
    icon: Trophy,
  },
  nintendo: {
    title: 'Nintendo Switch 未接入',
    description: '请先在设置中启动 nintendo-kit 并完成小号登录，才能查看 Switch 的在线状态。',
    gradient: 'from-[#E60012] to-[#FF6B00]',
    icon: Gamepad2,
  },
};
