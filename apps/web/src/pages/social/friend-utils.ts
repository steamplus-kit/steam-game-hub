/**
 * 好友模块 - 共享工具函数与常量
 *
 * 从 SocialPage.tsx 中提取的可复用逻辑，供好友相关组件统一使用。
 */

import type { FriendRecord } from '../../db/types';

// ═══════════════════════════════════════════
// 类型导出
// ═══════════════════════════════════════════

/** 排序字段 */
export type SortField = 'name' | 'friendSince' | 'personaState' | 'level';

/** 排序方向 */
export type SortOrder = 'asc' | 'desc';

/** 状态筛选 */
export type StatusFilter = 'all' | 'online' | 'offline' | 'playing';

/** 视图模式 */
export type ViewMode = 'card' | 'list';

// ═══════════════════════════════════════════
// 好友分类配置
// ═══════════════════════════════════════════

/** 好友分类配置项 */
export interface FriendCategoryConfigItem {
  /** 分类中文标签 */
  label: string;
  /** 分类图标（Lucide 图标名） */
  icon: string;
  /** 主色调 HEX */
  color: string;
  /** 左边框 Tailwind 类名 */
  borderColor: string;
}

/** 好友分类键名 */
export type FriendCategoryKey = 'playing' | 'online' | 'offline' | 'new_friends' | 'banned';

/** 好友分类配置映射 */
export const FRIEND_CATEGORY_CONFIG: Record<FriendCategoryKey, FriendCategoryConfigItem> = {
  playing: {
    label: '游戏中',
    icon: 'Gamepad2',
    color: '#8b5cf6',
    borderColor: 'border-l-purple-500',
  },
  online: {
    label: '在线',
    icon: 'User',
    color: '#10b981',
    borderColor: 'border-l-green-500',
  },
  offline: {
    label: '离线',
    icon: 'UserX',
    color: '#94a3b8',
    borderColor: 'border-l-gray-500',
  },
  new_friends: {
    label: '新好友',
    icon: 'UserPlus',
    color: '#f87171',
    borderColor: 'border-l-rose-500',
  },
  banned: {
    label: 'VAC 封禁',
    icon: 'ShieldAlert',
    color: '#ef4444',
    borderColor: 'border-l-red-500',
  },
} as const;

// ═══════════════════════════════════════════
// 状态工具函数
// ═══════════════════════════════════════════

/** 获取状态显示文本 */
export function getStatusText(record: FriendRecord): string {
  if (record.gameName) return '游戏中';
  switch (record.personaState) {
    case 1: return '在线';
    case 2: return '忙碌';
    case 3: return '离开';
    case 4: return '隐身';
    case 5: return '想交易';
    case 6: return '想游戏';
    default: return '离线';
  }
}

/** 获取状态颜色 */
export function getStatusColor(record: FriendRecord): string {
  if (record.gameName) return 'bg-blue-500';
  switch (record.personaState) {
    case 1: return 'bg-green-500';
    case 2: return 'bg-red-500';
    case 3: return 'bg-yellow-500';
    case 4: return 'bg-gray-500';
    case 5: return 'bg-green-500';
    case 6: return 'bg-green-500';
    default: return 'bg-gray-400';
  }
}

/** 获取状态标签颜色 */
export function getStatusTagColor(record: FriendRecord): string {
  if (record.gameName) return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
  switch (record.personaState) {
    case 1: return 'bg-green-500/10 text-green-500 border-green-500/20';
    case 2: return 'bg-red-500/10 text-red-500 border-red-500/20';
    case 3: return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
    case 5: return 'bg-green-500/10 text-green-500 border-green-500/20';
    case 6: return 'bg-green-500/10 text-green-500 border-green-500/20';
    default: return 'bg-gray-500/10 text-gray-400 border-gray-500/20';
  }
}

// ═══════════════════════════════════════════
// 时间与天数工具函数
// ═══════════════════════════════════════════

/** 格式化最后在线时间 */
export function formatLastOnline(timestamp?: number): string {
  if (!timestamp) return '未知';
  const diff = Date.now() / 1000 - timestamp;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}天前`;
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN');
}

/** 计算好友天数 */
export function getFriendDays(timestamp?: number): { days: number; text: string } {
  if (!timestamp) return { days: 0, text: '-' };
  const days = Math.floor((Date.now() / 1000 - timestamp) / (24 * 3600));
  if (days === 0) return { days: 0, text: '今天' };
  if (days < 30) return { days, text: `${days}天` };
  if (days < 365) return { days, text: `${Math.floor(days / 30)}个月` };
  return { days, text: `${Math.floor(days / 365)}年` };
}

/** 获取好友天数颜色 */
export function getDaysColor(days: number): string {
  if (days < 30) return 'text-red-500';
  if (days > 1000) return 'text-green-500';
  return 'text-muted-foreground';
}

// ═══════════════════════════════════════════
// 国家/地区工具函数
// ═══════════════════════════════════════════

/** 国家/地区代码转中文名 */
export function getCountryName(code?: string): string {
  if (!code) return '';
  const countries: Record<string, string> = {
    CN: '中国', US: '美国', JP: '日本', KR: '韩国', GB: '英国',
    DE: '德国', FR: '法国', RU: '俄罗斯', CA: '加拿大', AU: '澳大利亚',
    BR: '巴西', IN: '印度', TW: '中国台湾', HK: '中国香港', SG: '新加坡',
    TH: '泰国', VN: '越南', ID: '印尼', MY: '马来西亚', PH: '菲律宾',
    SE: '瑞典', NO: '挪威', DK: '丹麦', FI: '芬兰', NL: '荷兰',
    BE: '比利时', AT: '奥地利', CH: '瑞士', IT: '意大利', ES: '西班牙',
    PT: '葡萄牙', PL: '波兰', CZ: '捷克', HU: '匈牙利', RO: '罗马尼亚',
    UA: '乌克兰', TR: '土耳其', IL: '以色列', AE: '阿联酋', SA: '沙特',
    ZA: '南非', MX: '墨西哥', AR: '阿根廷', CL: '智利', CO: '哥伦比亚',
    NZ: '新西兰', IE: '爱尔兰',
  };
  return countries[code.toUpperCase()] || code.toUpperCase();
}

/** 国旗 emoji */
export function getFlagEmoji(code?: string): string {
  if (!code || code.length !== 2) return '';
  const codePoints = code.toUpperCase().split('').map(char => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

// ═══════════════════════════════════════════
// SVG 国旗（精致矢量版，参考 steam-friend-manager 1.0.15）
// ═══════════════════════════════════════════

/** SVG 国旗映射 - 精选 Steam 好友主要分布的国家/地区 */
const FLAGS_SVG: Record<string, string> = {
  CN: '<svg viewBox="0 0 64 48"><path fill="#de2910" d="M0 0h64v48H0z"/><polygon fill="#ffde00" points="10.67,4.80 12.28,9.78 17.51,9.78 13.28,12.85 14.90,17.82 10.67,14.75 6.43,17.82 8.05,12.85 3.82,9.78 9.05,9.78"/><polygon fill="#ffde00" points="20.34,6.14 21.42,4.77 20.44,3.32 22.08,3.92 23.15,2.54 23.09,4.29 24.73,4.88 23.06,5.36 23.00,7.11 22.02,5.66"/></svg>',
  US: '<svg viewBox="0 0 64 48"><path fill="#b22234" d="M0 0h64v48H0z"/><path stroke="#fff" stroke-width="4" d="M0 8h64M0 16h64M0 24h64M0 32h64M0 40h64"/><path fill="#3c3b6e" d="M0 0h28v20H0z"/></svg>',
  JP: '<svg viewBox="0 0 64 48"><path fill="#fff" d="M0 0h64v48H0z"/><circle cx="32" cy="24" r="10" fill="#bc002d"/></svg>',
  KR: '<svg viewBox="0 0 64 48"><path fill="#fff" d="M0 0h64v48H0z"/><circle cx="32" cy="24" r="10" fill="#cd2e3a"/></svg>',
  TW: '<svg viewBox="0 0 64 48"><path fill="#fe0000" d="M0 0h64v48H0z"/><path fill="#000095" d="M0 0h28v20H0z"/><circle cx="14" cy="10" r="5" fill="#fff"/></svg>',
  HK: '<svg viewBox="0 0 64 48"><path fill="#de2910" d="M0 0h64v48H0z"/><path fill="#fff" d="M32 10l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z"/></svg>',
  GB: '<svg viewBox="0 0 64 48"><path fill="#012169" d="M0 0h64v48H0z"/><path stroke="#fff" stroke-width="10" d="M0 0l64 48M64 0L0 48"/><path stroke="#c8102e" stroke-width="5" d="M0 0l64 48M64 0L0 48"/><path stroke="#fff" stroke-width="14" d="M32 0v48M0 24h64"/><path stroke="#c8102e" stroke-width="8" d="M32 0v48M0 24h64"/></svg>',
  DE: '<svg viewBox="0 0 64 48"><path fill="#000" d="M0 0h64v16H0z"/><path fill="#d00" d="M0 16h64v16H0z"/><path fill="#ffce00" d="M0 32h64v16H0z"/></svg>',
  FR: '<svg viewBox="0 0 64 48"><path fill="#002395" d="M0 0h21v48H0z"/><path fill="#fff" d="M21 0h22v48H21z"/><path fill="#ed2939" d="M43 0h21v48H43z"/></svg>',
  RU: '<svg viewBox="0 0 64 48"><path fill="#fff" d="M0 0h64v16H0z"/><path fill="#0039a6" d="M0 16h64v12H0z"/><path fill="#d52b1e" d="M0 32h64v16H0z"/></svg>',
  CA: '<svg viewBox="0 0 64 48"><path fill="#ff0000" d="M0 0h16v48H0zm48 0h16v48H48z"/><path fill="#fff" d="M16 0h32v48H16z"/></svg>',
  AU: '<svg viewBox="0 0 64 48"><path fill="#012169" d="M0 0h64v48H0z"/><path stroke="#fff" stroke-width="6" d="M0 0l28 20M28 0L0 20"/><path stroke="#c8102e" stroke-width="3" d="M0 0l28 20M28 0L0 20"/></svg>',
  BR: '<svg viewBox="0 0 64 48"><path fill="#009b3a" d="M0 0h64v48H0z"/><path fill="#ffdf00" d="M32 8l20 16-20 16L12 24z"/><circle cx="32" cy="24" r="8" fill="#002776"/></svg>',
};

/**
 * 获取 SVG 国旗字符串（带 inline style）
 * @param code 国家代码（2位字母）
 * @returns 完整 SVG 字符串或空字符串
 */
export function getFlagSvg(code?: string): string {
  if (!code || code.length !== 2) return '';
  const upper = code.toUpperCase();
  const svg = FLAGS_SVG[upper];
  if (!svg) return '';
  const style = 'display:inline-block;width:18px;height:13px;vertical-align:middle;flex-shrink:0;border-radius:1px';
  return svg.replace('<svg ', `<svg style="${style}" `);
}

// ═══════════════════════════════════════════
// VAC 封禁显示辅助（参考 steam-friend-manager 1.0.15）
// ═══════════════════════════════════════════

/** VAC 封禁状态类型 */
export type VacBanStatus = 'none' | 'vac' | 'game' | 'both';

/** 获取封禁状态枚举 */
export function getVacBanStatus(record: FriendRecord): VacBanStatus {
  const hasVac = !!record.vacBanned;
  const hasGame = (record.vacCount ?? 0) > 0 || !!record.gameBanCount;
  if (hasVac && hasGame) return 'both';
  if (hasVac) return 'vac';
  if (hasGame) return 'game';
  return 'none';
}

/** 获取封禁显示文本 */
export function getVacBanText(status: VacBanStatus, count?: number): string {
  if (status === 'none') return '无封禁';
  if (status === 'vac') return `VAC 封禁${count ? ` (${count}次)` : ''}`;
  if (status === 'game') return `游戏封禁${count ? ` (${count}次)` : ''}`;
  return 'VAC + 游戏封禁';
}

/** 获取封禁显示颜色 */
export function getVacBanColor(status: VacBanStatus): string {
  switch (status) {
    case 'none': return 'text-green-500';
    case 'vac':
    case 'both': return 'text-red-500';
    case 'game': return 'text-amber-500';
  }
}

// ═══════════════════════════════════════════
// 状态辅助（dot/tag class，兼容 friend-manager 1.0.15 的 7 状态体系）
// ═══════════════════════════════════════════

/** 状态点颜色（圆点） */
export function getStatusDotColor(record: FriendRecord): string {
  if (record.gameName) return 'bg-blue-500';
  switch (record.personaState) {
    case 1: return 'bg-green-500';
    case 2: return 'bg-red-500';
    case 3: return 'bg-yellow-500';
    case 4: return 'bg-gray-500';
    case 5: return 'bg-green-500';
    case 6: return 'bg-green-500';
    default: return 'bg-gray-400';
  }
}

/** 状态标签样式（Tag，含背景和文字色） */
export function getStatusTagClass(record: FriendRecord): string {
  if (record.gameName) return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
  switch (record.personaState) {
    case 1: return 'bg-green-500/10 text-green-400 border-green-500/20';
    case 2: return 'bg-red-500/10 text-red-400 border-red-500/20';
    case 3: return 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20';
    case 5: return 'bg-green-500/10 text-green-400 border-green-500/20';
    case 6: return 'bg-green-500/10 text-green-400 border-green-500/20';
    default: return 'bg-gray-500/10 text-gray-400 border-gray-500/20';
  }
}

/** 国家代码转国旗 emoji（备用，与 getFlagEmoji 等价别名） */
export function countryCodeToFlag(code?: string): string {
  return getFlagEmoji(code);
}

// ═══════════════════════════════════════════
// 状态图标辅助（参考 nice-today-2.0 SteamFriendsPage）
// ═══════════════════════════════════════════

/** 统一 personaState 文本（含游戏中细分） */
const PERSONA_STATE_LABEL: Record<number, string> = {
  0: '离线',
  1: '在线',
  2: '忙碌',
  3: '离开',
  4: '打盹',
  5: '想交易',
  6: '游戏中',
};

/** 获取 personaState 文本（不含 gameName 推断的"游戏中"） */
export function getPersonaStateText(state?: number): string {
  if (state === undefined || state === null) return '离线';
  return PERSONA_STATE_LABEL[state] ?? '离线';
}

/** 获取 personaState 颜色（用于文字颜色） */
export function getPersonaStateColor(state?: number): string {
  switch (state) {
    case 1: return 'text-green-400';
    case 2: return 'text-red-400';
    case 3: return 'text-yellow-400';
    case 4: return 'text-yellow-400';
    case 5: return 'text-blue-400';
    case 6: return 'text-purple-400';
    default: return 'text-slate-400';
  }
}

// ═══════════════════════════════════════════
// 共同好友计算
// ═══════════════════════════════════════════

/**
 * 计算两个好友列表的交集（共同好友）
 * @param myFriends 当前用户的好友列表
 * @param theirFriendIds 对方的好友 SteamID 集合
 */
export function calcMutualFriends(
  myFriends: FriendRecord[],
  theirFriendIds: string[],
): FriendRecord[] {
  if (theirFriendIds.length === 0) return [];
  const theirSet = new Set(theirFriendIds);
  return myFriends.filter(f => theirSet.has(f.steamid));
}

/**
 * 批量分片（用于 API 并发限流）
 * @param items 原始数据
 * @param size 每片大小
 */
export function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}

// ═══════════════════════════════════════════
// 剪贴板
// ═══════════════════════════════════════════

/** 复制到剪贴板 */
export function copyToClipboard(text: string): void {
  navigator.clipboard.writeText(text).catch(() => {});
}

// ═══════════════════════════════════════════
// 导出功能
// ═══════════════════════════════════════════

/**
 * 将好友列表导出为 CSV 字符串
 *
 * 列顺序：steamid, name, level, status, gameName, countryCode, friendSince, vacBanned, lastLogoff
 */
export function exportToCSV(friends: FriendRecord[]): string {
  const header = 'steamid,name,level,status,gameName,countryCode,friendSince,vacBanned,lastLogoff';
  const rows = friends.map(f => {
    const status = getStatusText(f);
    const level = f.level ?? '';
    const gameName = f.gameName ?? '';
    const countryCode = f.countryCode ?? '';
    const friendSince = f.friendSince ?? '';
    const vacBanned = f.vacBanned ? 'true' : 'false';
    const lastLogoff = f.lastLogoff ?? '';
    // CSV 字段中的逗号和引号需要转义
    const escape = (val: string) => {
      if (val.includes(',') || val.includes('"') || val.includes('\n')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };
    return [f.steamid, f.name, level, escape(status), escape(gameName), countryCode, friendSince, vacBanned, lastLogoff].join(',');
  });
  return [header, ...rows].join('\n');
}

/**
 * 将好友列表导出为格式化 JSON 字符串
 */
export function exportToJSON(friends: FriendRecord[]): string {
  const data = friends.map(f => ({
    steamid: f.steamid,
    name: f.name,
    level: f.level ?? null,
    status: getStatusText(f),
    gameName: f.gameName ?? null,
    countryCode: f.countryCode ?? null,
    friendSince: f.friendSince ?? null,
    vacBanned: f.vacBanned ?? false,
    vacCount: f.vacCount ?? null,
    lastLogoff: f.lastLogoff ?? null,
  }));
  return JSON.stringify(data, null, 2);
}

/**
 * 创建 Blob 并触发浏览器下载
 *
 * @param content - 文件内容字符串
 * @param filename - 下载文件名（如 friends.csv）
 * @param mimeType - MIME 类型（如 text/csv;charset=utf-8;）
 */
export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  // 延迟释放，确保下载已触发
  setTimeout(() => {
    URL.revokeObjectURL(url);
    document.body.removeChild(anchor);
  }, 100);
}

// ═══════════════════════════════════════════
// 好友分类
// ═══════════════════════════════════════════

/**
 * 将好友列表按状态分类到不同分组中
 *
 * 分类规则（优先级从高到低，每位好友仅归入第一个匹配的分组）：
 * - playing：正在玩游戏（有 gameName）
 * - online：在线（personaState 1-6，无 gameName）
 * - offline：离线（personaState 0 或 undefined）
 * - new_friends：新好友（好友天数 < 30 天）
 * - banned：VAC 封禁（vacBanned 为 true）
 */
export function categorizeFriends(friends: FriendRecord[]): Map<string, FriendRecord[]> {
  const categories: Map<string, FriendRecord[]> = new Map([
    ['playing', []],
    ['online', []],
    ['offline', []],
    ['new_friends', []],
    ['banned', []],
  ]);

  for (const friend of friends) {
    // 正在玩游戏
    if (friend.gameName) {
      categories.get('playing')!.push(friend);
      continue;
    }

    // 在线（personaState 1-6）
    if (friend.personaState !== undefined && friend.personaState !== 0) {
      categories.get('online')!.push(friend);
      continue;
    }

    // 新好友（好友天数 < 30）
    const { days } = getFriendDays(friend.friendSince);
    if (days > 0 && days < 30) {
      categories.get('new_friends')!.push(friend);
      continue;
    }

    // VAC 封禁
    if (friend.vacBanned === true) {
      categories.get('banned')!.push(friend);
      continue;
    }

    // 默认归入离线
    categories.get('offline')!.push(friend);
  }

  return categories;
}
