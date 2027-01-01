/**
 * Nintendo 平台用户注册
 *
 * 职责：把「已接入的 nintendo-kit sidecar」映射成 platform_users / platform_accounts
 * 里的一条记录，使 Nintendo 能进入既有的多平台多租户体系（侧边栏切换、路由守卫、
 * 平台感知持久化都靠这张表）。
 *
 * 关键约束：
 * - 主应用**不持有任何任天堂凭据**。这里的记录只是一条「本机有一个已登录的
 *   Nintendo 侧车」的标记，凭据全部在 sidecar 的本地目录里。
 * - Nintendo 在本机只有一份侧车（不像 Steam 可以多账号），因此 platformUserId
 *   固定为 'local'，主键为 'nintendo:local'。
 */

import { getDB } from '../../db/database';
import type { PlatformUserRecord, PlatformAccountRecord } from '../../db/types';
import { usePlatformStore } from '../../store/platformStore';

/** Nintendo 平台用户主键 */
export const NINTENDO_PLATFORM_USER_ID = 'nintendo:local';

/** Nintendo 平台原始用户 ID（本机唯一侧车） */
export const NINTENDO_PLATFORM_SUB_ID = 'local';

/**
 * 确保存在一条 nintendo 平台用户记录，并同步到 platformStore。
 *
 * @param displayName 展示名（通常是 sidecar 报告的小号昵称）
 * @returns 是否成功注册
 */
export async function ensureNintendoPlatformUser(displayName: string): Promise<boolean> {
  try {
    const db = getDB();
    const now = Date.now();
    const name = displayName?.trim() || 'Nintendo Switch';

    const existingUser = (await db.table('platform_users').get(NINTENDO_PLATFORM_USER_ID)) as
      | PlatformUserRecord
      | undefined;

    const user: PlatformUserRecord = {
      id: NINTENDO_PLATFORM_USER_ID,
      platform: 'nintendo',
      platformUserId: NINTENDO_PLATFORM_SUB_ID,
      displayName: name,
      avatarUrl: null,
      avatarFullUrl: null,
      profileUrl: null,
      status: 'active',
      createdAt: existingUser?.createdAt ?? now,
      updatedAt: now,
      lastActiveAt: now,
      source: 'manual',
    };

    const existingAccount = (await db.table('platform_accounts').get(NINTENDO_PLATFORM_USER_ID)) as
      | PlatformAccountRecord
      | undefined;

    const account: PlatformAccountRecord = {
      id: NINTENDO_PLATFORM_USER_ID,
      platform: 'nintendo',
      platformUserId: NINTENDO_PLATFORM_SUB_ID,
      userId: NINTENDO_PLATFORM_USER_ID,
      authMethod: 'nso',
      isDefault: true,
      createdAt: existingAccount?.createdAt ?? now,
      updatedAt: now,
      lastSyncedAt: now,
    };

    await db.table('platform_users').put(user);
    await db.table('platform_accounts').put(account);

    // 同步 platformStore 的内存态，否则侧边栏/守卫看不到新用户
    const store = usePlatformStore.getState();
    const users = store.registeredUsers.filter((u) => u.id !== NINTENDO_PLATFORM_USER_ID);
    const accounts = store.registeredAccounts.filter((a) => a.id !== NINTENDO_PLATFORM_USER_ID);
    usePlatformStore.setState({
      registeredUsers: [...users, user],
      registeredAccounts: [...accounts, account],
    });

    return true;
  } catch (err) {
    console.warn('[nintendo] 注册 Nintendo 平台用户失败:', err);
    return false;
  }
}

/** 是否已注册 Nintendo 平台用户 */
export function hasNintendoPlatformUser(): boolean {
  return usePlatformStore
    .getState()
    .registeredUsers.some((u) => u.id === NINTENDO_PLATFORM_USER_ID);
}
