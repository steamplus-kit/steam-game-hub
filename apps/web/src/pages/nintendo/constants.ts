/**
 * Nintendo 平台 UI 常量
 *
 * 职责：集中管理任天堂品牌色、主机型号展示文案、presence 状态展示配置，
 * 以及累计时长的格式化函数。
 *
 * 关键约束：
 * - 只放**展示层**常量与纯函数，不放任何请求逻辑。
 * - 侧边栏导航主题（NS_THEMES）由 Sidebar.tsx 就地定义，与 PS_THEMES 保持同一模式，
 *   本文件不再重复定义，避免两处定义漂移。
 */

/** 任天堂品牌色 */
export const NS_COLORS = {
  primary: '#E60012', // 任天堂红
  secondary: '#FF6B00', // 任天堂橙
  accent: '#00C853',
  warning: '#FF9800',
  error: '#FF3D71',
} as const;

/** 主机型号展示配置 */
export const NS_PLATFORMS = {
  switch: { label: 'Nintendo Switch', shortLabel: 'Switch' },
  switch2: { label: 'Nintendo Switch 2', shortLabel: 'Switch 2' },
} as const;

/** presence 状态展示配置 */
export const NS_PRESENCE_STATES = {
  OFFLINE: { label: '离线', tone: 'muted' },
  INACTIVE: { label: '在线待机', tone: 'muted' },
  ONLINE: { label: '在线', tone: 'active' },
  PLAYING: { label: '游玩中', tone: 'active' },
} as const;

/**
 * 格式化累计游玩时长
 *
 * @param minutes 累计分钟数
 * @returns 「X 小时 Y 分」/「X 分钟」形式的可读文本
 */
export function formatPlaytime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return '0 分钟';
  }

  const totalMinutes = Math.floor(minutes);
  const hours = Math.floor(totalMinutes / 60);
  const restMinutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${restMinutes} 分钟`;
  }
  if (restMinutes <= 0) {
    return `${hours} 小时`;
  }
  return `${hours} 小时 ${restMinutes} 分`;
}
