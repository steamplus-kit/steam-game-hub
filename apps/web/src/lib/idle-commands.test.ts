import { describe, it, expect, vi } from 'vitest';

import { isTauri } from './tauri.js';
import {
  startIdle,
  stopIdle,
  startBatchIdle,
  stopAllIdle,
  getIdleStatus,
} from './idle-commands.js';

vi.mock('./tauri.js', () => ({
  isTauri: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

describe('idle-commands', () => {
  it('非 Tauri 环境下调用命令抛出明确错误', async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await expect(startIdle(730)).rejects.toThrow('此功能仅在桌面应用中可用');
  });

  it('Tauri 环境下调用 start_idle 命令并返回结果', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { invoke } = await import('@tauri-apps/api/core');
    vi.mocked(invoke).mockResolvedValue({ success: true, message: 'ok' });

    const result = await startIdle(730);

    expect(invoke).toHaveBeenCalledWith('start_idle', { appid: 730 });
    expect(result).toEqual({ success: true, message: 'ok' });
  });

  it('Tauri 环境下调用 stop_idle 命令', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { invoke } = await import('@tauri-apps/api/core');
    vi.mocked(invoke).mockResolvedValue({ success: true, message: 'stopped' });

    await stopIdle(730);

    expect(invoke).toHaveBeenCalledWith('stop_idle', { appid: 730 });
  });

  it('Tauri 环境下调用 start_batch_idle 命令', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { invoke } = await import('@tauri-apps/api/core');
    vi.mocked(invoke).mockResolvedValue({ queue: [730, 440], started: true });

    const result = await startBatchIdle([730, 440], {
      steamId: '7656119',
      apiKey: 'key',
    });

    expect(invoke).toHaveBeenCalledWith('start_batch_idle', {
      appids: [730, 440],
      steamId: '7656119',
      apiKey: 'key',
    });
    expect(result.started).toBe(true);
  });

  it('Tauri 环境下调用 stop_all_idle 命令', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { invoke } = await import('@tauri-apps/api/core');
    vi.mocked(invoke).mockResolvedValue({ success: true, message: 'all stopped' });

    await stopAllIdle();

    expect(invoke).toHaveBeenCalledWith('stop_all_idle');
  });

  it('Tauri 环境下调用 get_idle_status 命令', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { invoke } = await import('@tauri-apps/api/core');
    vi.mocked(invoke).mockResolvedValue({ state: 'Idle', currentAppId: null, queueLength: 0 });

    const result = await getIdleStatus();

    expect(invoke).toHaveBeenCalledWith('get_idle_status');
    expect(result.state).toBe('Idle');
  });
});
