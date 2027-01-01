/**
 * usePlatformContext Hook
 *
 * 提供统一的平台上下文访问方式，所有数据查询都应使用此 hook
 * 使用 useMemo/useCallback 确保返回值引用稳定，避免触发无限重渲染
 */

import { useMemo, useCallback } from 'react';
import { usePlatformStore } from '../store/platformStore';
import type { PlatformType } from '../db/types';

/**
 * 获取当前活跃平台上下文
 */
export function usePlatformContext() {
  const activeContext = usePlatformStore((s) => s.activeContext);
  const hydrated = usePlatformStore((s) => s.hydrated);
  const registeredUsers = usePlatformStore((s) => s.registeredUsers);
  const registeredAccounts = usePlatformStore((s) => s.registeredAccounts);

  const platform = activeContext?.platform ?? null;
  const userId = activeContext?.userId ?? null;
  const user = activeContext?.user ?? null;
  const account = activeContext?.account ?? null;

  const requireContext = useCallback(() => {
    if (!activeContext) {
      throw new Error('没有活跃的平台上下文，请先登录');
    }
    return activeContext;
  }, [activeContext]);

  const getQueryParams = useCallback(() => {
    if (!activeContext) return null;
    return {
      platform: activeContext.platform,
      userId: activeContext.userId,
    };
  }, [activeContext]);

  const hasPlatform = useCallback((p: PlatformType) => {
    return registeredUsers.some((u) => u.platform === p);
  }, [registeredUsers]);

  const getUsersByPlatform = useCallback((p: PlatformType) => {
    return registeredUsers.filter((u) => u.platform === p);
  }, [registeredUsers]);

  return useMemo(
    () => ({
      ready: hydrated,
      platform,
      userId,
      user,
      account,
      allUsers: registeredUsers,
      allAccounts: registeredAccounts,
      requireContext,
      getQueryParams,
      hasPlatform,
      getUsersByPlatform,
    }),
    [
      hydrated,
      platform,
      userId,
      user,
      account,
      registeredUsers,
      registeredAccounts,
      requireContext,
      getQueryParams,
      hasPlatform,
      getUsersByPlatform,
    ],
  );
}
