/**
 * Steam 格式化工具函数
 * 
 * 提供游戏时长、时间戳、文件大小等的格式化方法
 */

/**
 * 格式化游戏时长（分钟转中文显示）
 * @param minutes 游戏时长（分钟）
 */
export function formatPlaytime(minutes: number): string {
  if (minutes === 0) return '未游玩';
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours} 小时`;
  return `${hours} 小时 ${mins} 分钟`;
}

/**
 * Steam 时间戳转换为 Date
 * Steam 使用 Unix 时间戳（秒）
 */
export function steamTimeToDate(steamTime: number): Date {
  return new Date(steamTime * 1000);
}

/**
 * Date 转换为 Steam 时间戳（秒）
 */
export function dateToSteamTime(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

/**
 * 格式化 Steam 时间戳
 * @param steamTime Unix 时间戳（秒）
 * @param locale 区域设置
 */
export function formatSteamTime(steamTime: number, locale: string = 'zh-CN'): string {
  const date = steamTimeToDate(steamTime);
  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * 格式化日期时间戳（仅日期部分）
 * @param timestamp Unix 时间戳（秒）
 */
export function formatTimestamp(timestamp: number): string {
  if (!timestamp) return '从未';
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/**
 * 格式化文件大小
 * @param bytes 字节数
 */
export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  return `${size.toFixed(2)} ${units[unitIndex]}`;
}

/**
 * 获取玩家状态文本
 * @param state 在线状态枚举值
 */
export function getPersonaStateText(state: number): string {
  const states: Record<number, string> = {
    0: '离线',
    1: '在线',
    2: '忙碌',
    3: '离开',
    4: '打盹',
    5: '想交易',
    6: '想玩游戏',
  };
  return states[state] || '未知';
}
