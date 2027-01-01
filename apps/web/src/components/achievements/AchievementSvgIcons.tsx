/**
 * 12 项炫彩 SVG 成就图标
 *
 * 每个图标独立配色 + 渐变 ID,使用 React JSX 重写以保持可访问性。
 */

import type { ReactElement } from 'react';

export const ACHIEVEMENT_ICONS: Record<string, ReactElement> = {
  // 收藏家 - 礼物盒 (蓝紫渐变)
  collector: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-coll" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
      </defs>
      <rect x="6" y="22" width="52" height="36" rx="4" fill="url(#ac-coll)" />
      <rect x="6" y="22" width="52" height="10" fill="rgba(255,255,255,0.15)" />
      <rect x="26" y="22" width="12" height="36" fill="rgba(255,255,255,0.2)" />
      <path d="M32 8 L24 16 L20 22 L24 22 L28 18 L28 22 L36 22 L36 18 L40 22 L44 22 L40 16 Z" fill="url(#ac-coll)" />
      <circle cx="32" cy="14" r="3" fill="#fbbf24" stroke="#fff" strokeWidth="1.5" />
    </svg>
  ),
  // 收藏家皇冠 (金黄渐变)
  kingCollector: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-king" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde047" />
          <stop offset="0.5" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <path d="M6 44 L12 18 L22 32 L32 12 L42 32 L52 18 L58 44 Z" fill="url(#ac-king)" />
      <rect x="6" y="44" width="52" height="10" fill="url(#ac-king)" />
      <circle cx="12" cy="14" r="4" fill="#ef4444" stroke="#fff" strokeWidth="1.5" />
      <circle cx="32" cy="8" r="4" fill="#3b82f6" stroke="#fff" strokeWidth="1.5" />
      <circle cx="52" cy="14" r="4" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
      <rect x="14" y="48" width="36" height="3" fill="rgba(255,255,255,0.4)" />
    </svg>
  ),
  // 时钟入门 (青蓝渐变)
  clock: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-clk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#06b6d4" />
          <stop offset="1" stopColor="#0891b2" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="34" r="24" fill="url(#ac-clk)" />
      <circle cx="32" cy="34" r="20" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
      <circle cx="32" cy="34" r="3" fill="#fff" />
      <line x1="32" y1="34" x2="32" y2="22" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <line x1="32" y1="34" x2="42" y2="38" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="28" y="6" width="8" height="6" rx="1" fill="url(#ac-clk)" />
    </svg>
  ),
  // 时钟沙漏 (橙红渐变)
  hourglass: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-hg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f97316" />
          <stop offset="1" stopColor="#dc2626" />
        </linearGradient>
        <linearGradient id="ac-hg-sand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <rect x="14" y="6" width="36" height="6" rx="2" fill="url(#ac-hg)" />
      <rect x="14" y="52" width="36" height="6" rx="2" fill="url(#ac-hg)" />
      <path d="M18 12 L46 12 L40 30 Q32 36 24 30 Z" fill="url(#ac-hg-sand)" />
      <path d="M18 52 L46 52 L40 34 Q32 28 24 34 Z" fill="url(#ac-hg-sand)" />
      <line x1="20" y1="14" x2="44" y2="14" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      <line x1="20" y1="50" x2="44" y2="50" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
    </svg>
  ),
  // 完美主义 (绿对勾)
  perfection: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-perf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#10b981" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="26" fill="url(#ac-perf)" />
      <circle cx="32" cy="32" r="22" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" strokeDasharray="3 2" />
      <path d="M18 32 L28 42 L46 22" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
    </svg>
  ),
  // 骰子 - 涉猎广泛 (多彩)
  dice: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-die" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ec4899" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="48" height="48" rx="10" fill="url(#ac-die)" transform="rotate(8 32 32)" />
      <circle cx="20" cy="20" r="3" fill="#fff" />
      <circle cx="44" cy="20" r="3" fill="#fff" />
      <circle cx="32" cy="32" r="3" fill="#fff" />
      <circle cx="20" cy="44" r="3" fill="#fff" />
      <circle cx="44" cy="44" r="3" fill="#fff" />
    </svg>
  ),
  // 早鸟 (太阳/日出)
  sunrise: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbbf24" />
          <stop offset="0.5" stopColor="#f97316" />
          <stop offset="1" stopColor="#dc2626" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="40" r="18" fill="url(#ac-sun)" />
      <line x1="32" y1="6" x2="32" y2="14" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="14" y1="20" x2="18" y2="24" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="50" y1="20" x2="46" y2="24" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="6" y1="40" x2="14" y2="40" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="50" y1="40" x2="58" y2="40" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="32" y1="60" x2="6" y2="60" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="32" y1="60" x2="58" y2="60" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  ),
  // 夜猫子 (月亮+星星)
  moon: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-moon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#312e81" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="26" fill="url(#ac-moon)" />
      <path d="M44 18 a18 18 0 1 0 12 24 a14 14 0 0 1 -12 -24 z" fill="#fbbf24" />
      <circle cx="16" cy="16" r="1.5" fill="#fff" />
      <circle cx="50" cy="44" r="1" fill="#fff" />
      <circle cx="12" cy="44" r="1.5" fill="#fff" />
      <circle cx="50" cy="14" r="1" fill="#fff" />
    </svg>
  ),
  // 老用户 (钻石)
  diamond: (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ac-dia" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a5f3fc" />
          <stop offset="0.5" stopColor="#06b6d4" />
          <stop offset="1" stopColor="#0e7490" />
        </linearGradient>
      </defs>
      <path d="M14 24 L24 8 L40 8 L50 24 L32 56 Z" fill="url(#ac-dia)" />
      <path d="M14 24 L24 8 L32 24 Z" fill="rgba(255,255,255,0.3)" />
      <path d="M24 8 L40 8 L32 24 Z" fill="rgba(255,255,255,0.1)" />
      <path d="M50 24 L40 8 L32 24 Z" fill="rgba(0,0,0,0.1)" />
      <path d="M14 24 L50 24 L32 56 Z" fill="url(#ac-dia)" opacity="0.9" />
      <line x1="14" y1="24" x2="50" y2="24" stroke="#fff" strokeWidth="1.5" opacity="0.5" />
    </svg>
  ),
};

export type AchievementIconKey = keyof typeof ACHIEVEMENT_ICONS;

export function AchievementIcon({ name, size = 32 }: { name: string; size?: number }) {
  const icon = ACHIEVEMENT_ICONS[name] || ACHIEVEMENT_ICONS.collector;
  return (
    <div style={{ width: size, height: size, display: 'inline-block' }}>{icon}</div>
  );
}
