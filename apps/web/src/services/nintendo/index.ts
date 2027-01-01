/**
 * Nintendo 状态服务对外出口
 *
 * 职责：统一 re-export 契约类型、底层 client、Provider 与平台用户注册能力，
 * 让上层只需要 `import { ... } from '@/services/nintendo'`。
 *
 * 关键约束：
 * - 本模块是**唯一**对外入口，禁止上层直接 import 内部文件路径。
 * - 任何导出都不应引入任天堂凭据相关内容。
 */

export {
  NINTENDO_KIT_BASE_URL,
  NINTENDO_KIT_POLL_INTERVAL_MS,
  resolveNintendoKitBaseUrl,
} from './types';
export type {
  NintendoKitHealth,
  NintendoPlatform,
  NintendoPresence,
  NintendoPresenceState,
} from './types';

export { getHealth, getPresence, isSidecarAvailable, NintendoKitError } from './nintendo-client';

export {
  createNintendoProvider,
  getNintendoProvider,
  getNintendoProviderLastError,
} from './nintendoProvider';
export type { NintendoProvider } from './nintendoProvider';

export {
  ensureNintendoPlatformUser,
  hasNintendoPlatformUser,
  NINTENDO_PLATFORM_USER_ID,
} from './platform-user';
