import { describe, it, expect, vi } from 'vitest';

import { isTauri } from './tauri.js';
import {
  onIdleProgress,
  onIdleCompleted,
  onIdleError,
  IDLE_PROGRESS_EVENT,
  IDLE_COMPLETED_EVENT,
  IDLE_ERROR_EVENT,
} from './idle-events.js';

vi.mock('./tauri.js', () => ({
  isTauri: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(),
}));

describe('idle-events', () => {
  it('非 Tauri 环境下返回 no-op 解注册函数', async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const unlisten = await onIdleProgress(() => {});
    expect(typeof unlisten).toBe('function');
    expect(() => unlisten()).not.toThrow();
  });

  it('Tauri 环境下注册 idle:progress 监听器', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { listen } = await import('@tauri-apps/api/event');
    vi.mocked(listen).mockResolvedValue(() => {});

    await onIdleProgress(() => {});

    expect(listen).toHaveBeenCalledWith(IDLE_PROGRESS_EVENT, expect.any(Function));
  });

  it('Tauri 环境下注册 idle:completed 监听器', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { listen } = await import('@tauri-apps/api/event');
    vi.mocked(listen).mockResolvedValue(() => {});

    await onIdleCompleted(() => {});

    expect(listen).toHaveBeenCalledWith(IDLE_COMPLETED_EVENT, expect.any(Function));
  });

  it('Tauri 环境下注册 idle:error 监听器', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { listen } = await import('@tauri-apps/api/event');
    vi.mocked(listen).mockResolvedValue(() => {});

    await onIdleError(() => {});

    expect(listen).toHaveBeenCalledWith(IDLE_ERROR_EVENT, expect.any(Function));
  });
});
