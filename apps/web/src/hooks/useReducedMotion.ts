import { useState, useEffect } from 'react';

/**
 * 检测用户是否启用了"减少动画"偏好。
 *
 * 用于在 motion/react 动画和 CSS transition 中
 * 尊重 `prefers-reduced-motion: reduce` 媒体查询。
 *
 * @example
 * ```tsx
 * const reduced = useReducedMotion();
 * <ScrollReveal delay={reduced ? 0 : index * 0.06}>
 * ```
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}
