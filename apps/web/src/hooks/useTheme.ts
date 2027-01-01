import { useEffect } from 'react';
import { useSettingsStore } from '../store';

/** 将主题 class 应用到 document.documentElement */
function applyTheme(resolved: 'dark' | 'light') {
  const root = document.documentElement;
  root.classList.remove('dark', 'light');
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
}

/** 解析当前设置为实际主题 */
function resolveTheme(theme: 'dark' | 'light' | 'system'): 'dark' | 'light' {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

/**
 * 全局主题管理 hook
 * - 从 settingsStore 读取主题设置
 * - 应用 dark/light class 到 <html>
 * - 监听系统主题变化（当设置为 system 时）
 */
export function useTheme() {
  const theme = useSettingsStore((s) => s.settings.ui.theme);

  // 应用主题到 DOM
  useEffect(() => {
    const resolved = resolveTheme(theme);
    applyTheme(resolved);
  }, [theme]);

  // 监听系统主题变化
  useEffect(() => {
    if (theme !== 'system') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      applyTheme(mq.matches ? 'dark' : 'light');
    };

    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme]);
}
