/**
 * 侧边栏 — 多平台感知
 * Steam: 蓝青色系，原有导航
 * PlayStation: 深蓝色系，PS 独立导航
 */

import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Gamepad2, Wallet, TrendingDown, BarChart3, Bot,
  FileBarChart, BookOpen, Users, RefreshCw, Settings, ChevronsLeft, Home, LucideIcon,
  CreditCard, Trophy, Clock, Key, FileUp, Activity, LineChart, Wrench,
  ShieldAlert,
  MessageSquare,
  Layers,
  Award,
  Cpu,
  // PlayStation icons
  Brain,
  Gift,
  // Cloud save
  Cloud,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { ROUTES, PS_ROUTES, NS_ROUTES } from '../../router';
import { UserPanel } from './UserPanel';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import type { PlatformType } from '../../db/types';

// ─── 主题系统 ───

interface NavTheme {
  activeBg: string;
  activeText: string;
  activeRing: string;
  activeShadow: string;
  glowBar: string;
  indicator: string;
}

interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  theme: NavTheme;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Steam 主题色系 */
const STEAM_THEMES: Record<string, NavTheme> = {
  dashboard: { activeBg: 'bg-blue-500/15', activeText: 'text-blue-400', activeRing: 'ring-blue-500/25', activeShadow: 'shadow-[0_0_20px_rgba(59,130,246,0.12)]', glowBar: 'from-transparent via-blue-500/60 to-transparent', indicator: 'bg-blue-400' },
  library: { activeBg: 'bg-cyan-500/15', activeText: 'text-cyan-400', activeRing: 'ring-cyan-500/25', activeShadow: 'shadow-[0_0_20px_rgba(6,182,212,0.12)]', glowBar: 'from-transparent via-cyan-500/60 to-transparent', indicator: 'bg-cyan-400' },
  appStatus: { activeBg: 'bg-emerald-500/15', activeText: 'text-emerald-400', activeRing: 'ring-emerald-500/25', activeShadow: 'shadow-[0_0_20px_rgba(16,185,129,0.12)]', glowBar: 'from-transparent via-emerald-500/60 to-transparent', indicator: 'bg-emerald-400' },
  spending: { activeBg: 'bg-emerald-500/15', activeText: 'text-emerald-400', activeRing: 'ring-emerald-500/25', activeShadow: 'shadow-[0_0_20px_rgba(16,185,129,0.12)]', glowBar: 'from-transparent via-emerald-500/60 to-transparent', indicator: 'bg-emerald-400' },
  lowPrice: { activeBg: 'bg-cyan-500/15', activeText: 'text-cyan-400', activeRing: 'ring-cyan-500/25', activeShadow: 'shadow-[0_0_20px_rgba(6,182,212,0.12)]', glowBar: 'from-transparent via-cyan-500/60 to-transparent', indicator: 'bg-cyan-400' },
  insights: { activeBg: 'bg-amber-500/15', activeText: 'text-amber-400', activeRing: 'ring-amber-500/25', activeShadow: 'shadow-[0_0_20px_rgba(245,158,11,0.12)]', glowBar: 'from-transparent via-amber-500/60 to-transparent', indicator: 'bg-amber-400' },
  ai: { activeBg: 'bg-violet-500/15', activeText: 'text-violet-400', activeRing: 'ring-violet-500/25', activeShadow: 'shadow-[0_0_20px_rgba(139,92,246,0.12)]', glowBar: 'from-transparent via-violet-500/60 to-transparent', indicator: 'bg-violet-400' },
  reportsConsumption: { activeBg: 'bg-blue-500/15', activeText: 'text-blue-400', activeRing: 'ring-blue-500/25', activeShadow: 'shadow-[0_0_20px_rgba(59,130,246,0.12)]', glowBar: 'from-transparent via-blue-500/60 to-transparent', indicator: 'bg-blue-400' },
  reportsLibrary: { activeBg: 'bg-indigo-500/15', activeText: 'text-indigo-400', activeRing: 'ring-indigo-500/25', activeShadow: 'shadow-[0_0_20px_rgba(99,102,241,0.12)]', glowBar: 'from-transparent via-indigo-500/60 to-transparent', indicator: 'bg-indigo-400' },
  reportsCareer: { activeBg: 'bg-purple-500/15', activeText: 'text-purple-400', activeRing: 'ring-purple-500/25', activeShadow: 'shadow-[0_0_20px_rgba(168,85,247,0.12)]', glowBar: 'from-transparent via-purple-500/60 to-transparent', indicator: 'bg-purple-400' },
  social: { activeBg: 'bg-rose-500/15', activeText: 'text-rose-400', activeRing: 'ring-rose-500/25', activeShadow: 'shadow-[0_0_20px_rgba(244,63,94,0.12)]', glowBar: 'from-transparent via-rose-500/60 to-transparent', indicator: 'bg-rose-400' },
  family: { activeBg: 'bg-orange-500/15', activeText: 'text-orange-400', activeRing: 'ring-orange-500/25', activeShadow: 'shadow-[0_0_20px_rgba(249,115,22,0.12)]', glowBar: 'from-transparent via-orange-500/60 to-transparent', indicator: 'bg-orange-400' },
  sync: { activeBg: 'bg-sky-500/15', activeText: 'text-sky-400', activeRing: 'ring-sky-500/25', activeShadow: 'shadow-[0_0_20px_rgba(14,165,233,0.12)]', glowBar: 'from-transparent via-sky-500/60 to-transparent', indicator: 'bg-sky-400' },
  cardFarm: { activeBg: 'bg-emerald-500/15', activeText: 'text-emerald-400', activeRing: 'ring-emerald-500/25', activeShadow: 'shadow-[0_0_20px_rgba(16,185,129,0.12)]', glowBar: 'from-transparent via-emerald-500/60 to-transparent', indicator: 'bg-emerald-400' },
  badges: { activeBg: 'bg-amber-500/15', activeText: 'text-amber-400', activeRing: 'ring-amber-500/25', activeShadow: 'shadow-[0_0_20px_rgba(245,158,11,0.12)]', glowBar: 'from-transparent via-amber-500/60 to-transparent', indicator: 'bg-amber-400' },
  achievements: { activeBg: 'bg-amber-500/15', activeText: 'text-amber-400', activeRing: 'ring-amber-500/25', activeShadow: 'shadow-[0_0_20px_rgba(245,158,11,0.12)]', glowBar: 'from-transparent via-amber-500/60 to-transparent', indicator: 'bg-amber-400' },
  playtime: { activeBg: 'bg-teal-500/15', activeText: 'text-teal-400', activeRing: 'ring-teal-500/25', activeShadow: 'shadow-[0_0_20px_rgba(20,184,166,0.12)]', glowBar: 'from-transparent via-teal-500/60 to-transparent', indicator: 'bg-teal-400' },
  redeem: { activeBg: 'bg-amber-500/15', activeText: 'text-amber-400', activeRing: 'ring-amber-500/25', activeShadow: 'shadow-[0_0_20px_rgba(245,158,11,0.12)]', glowBar: 'from-transparent via-amber-500/60 to-transparent', indicator: 'bg-amber-400' },
  settings: { activeBg: 'bg-slate-400/15', activeText: 'text-slate-300', activeRing: 'ring-slate-400/25', activeShadow: 'shadow-[0_0_20px_rgba(148,163,184,0.10)]', glowBar: 'from-transparent via-slate-400/60 to-transparent', indicator: 'bg-slate-300' },
  importData: { activeBg: 'bg-teal-500/15', activeText: 'text-teal-400', activeRing: 'ring-teal-500/25', activeShadow: 'shadow-[0_0_20px_rgba(20,184,166,0.12)]', glowBar: 'from-transparent via-teal-500/60 to-transparent', indicator: 'bg-teal-400' },
  career: { activeBg: 'bg-emerald-500/15', activeText: 'text-emerald-400', activeRing: 'ring-emerald-500/25', activeShadow: 'shadow-[0_0_20px_rgba(16,185,129,0.12)]', glowBar: 'from-transparent via-emerald-500/60 to-transparent', indicator: 'bg-emerald-400' },
  workshop: { activeBg: 'bg-blue-500/15', activeText: 'text-blue-400', activeRing: 'ring-blue-500/25', activeShadow: 'shadow-[0_0_20px_rgba(59,130,246,0.12)]', glowBar: 'from-transparent via-blue-500/60 to-transparent', indicator: 'bg-blue-400' },
  delisted: { activeBg: 'bg-red-500/15', activeText: 'text-red-400', activeRing: 'ring-red-500/25', activeShadow: 'shadow-[0_0_20px_rgba(239,68,68,0.12)]', glowBar: 'from-transparent via-red-500/60 to-transparent', indicator: 'bg-red-400' },
  epicFree: { activeBg: 'bg-pink-500/15', activeText: 'text-pink-400', activeRing: 'ring-pink-500/25', activeShadow: 'shadow-[0_0_20px_rgba(236,72,153,0.12)]', glowBar: 'from-transparent via-pink-500/60 to-transparent', indicator: 'bg-pink-400' },
  goty: { activeBg: 'bg-yellow-500/15', activeText: 'text-yellow-400', activeRing: 'ring-yellow-500/25', activeShadow: 'shadow-[0_0_20px_rgba(234,179,8,0.12)]', glowBar: 'from-transparent via-yellow-500/60 to-transparent', indicator: 'bg-yellow-400' },
  blockedGames: { activeBg: 'bg-orange-500/15', activeText: 'text-orange-400', activeRing: 'ring-orange-500/25', activeShadow: 'shadow-[0_0_20px_rgba(249,115,22,0.12)]', glowBar: 'from-transparent via-orange-500/60 to-transparent', indicator: 'bg-orange-400' },
  reviewInsights: { activeBg: 'bg-teal-500/15', activeText: 'text-teal-400', activeRing: 'ring-teal-500/25', activeShadow: 'shadow-[0_0_20px_rgba(20,184,166,0.12)]', glowBar: 'from-transparent via-teal-500/60 to-transparent', indicator: 'bg-teal-400' },
  categories: { activeBg: 'bg-cyan-500/15', activeText: 'text-cyan-400', activeRing: 'ring-cyan-500/25', activeShadow: 'shadow-[0_0_20px_rgba(6,182,212,0.12)]', glowBar: 'from-transparent via-cyan-500/60 to-transparent', indicator: 'bg-cyan-400' },
  hardware: { activeBg: 'bg-teal-500/15', activeText: 'text-teal-400', activeRing: 'ring-teal-500/25', activeShadow: 'shadow-[0_0_20px_rgba(20,184,166,0.12)]', glowBar: 'from-transparent via-teal-500/60 to-transparent', indicator: 'bg-teal-400' },
  cloudSave: { activeBg: 'bg-sky-500/15', activeText: 'text-sky-400', activeRing: 'ring-sky-500/25', activeShadow: 'shadow-[0_0_20px_rgba(14,165,233,0.12)]', glowBar: 'from-transparent via-sky-500/60 to-transparent', indicator: 'bg-sky-400' },
};

/** PlayStation 主题色系 — 深蓝 + 金色强调 */
const PS_THEMES: Record<string, NavTheme> = {
  psLibrary: { activeBg: 'bg-blue-600/20', activeText: 'text-blue-300', activeRing: 'ring-blue-600/30', activeShadow: 'shadow-[0_0_20px_rgba(0,48,135,0.20)]', glowBar: 'from-transparent via-blue-600/70 to-transparent', indicator: 'bg-blue-400' },
  psPlusFree: { activeBg: 'bg-amber-500/20', activeText: 'text-amber-300', activeRing: 'ring-amber-500/30', activeShadow: 'shadow-[0_0_20px_rgba(255,215,0,0.15)]', glowBar: 'from-transparent via-amber-500/70 to-transparent', indicator: 'bg-amber-400' },
  psTrophies: { activeBg: 'bg-amber-500/20', activeText: 'text-amber-300', activeRing: 'ring-amber-500/30', activeShadow: 'shadow-[0_0_20px_rgba(255,215,0,0.15)]', glowBar: 'from-transparent via-amber-500/70 to-transparent', indicator: 'bg-amber-400' },
  psFriends: { activeBg: 'bg-rose-500/20', activeText: 'text-rose-300', activeRing: 'ring-rose-500/30', activeShadow: 'shadow-[0_0_20px_rgba(233,30,99,0.15)]', glowBar: 'from-transparent via-rose-500/70 to-transparent', indicator: 'bg-rose-400' },
  psSpending: { activeBg: 'bg-emerald-500/20', activeText: 'text-emerald-300', activeRing: 'ring-emerald-500/30', activeShadow: 'shadow-[0_0_20px_rgba(16,185,129,0.15)]', glowBar: 'from-transparent via-emerald-500/70 to-transparent', indicator: 'bg-emerald-400' },
  psAi: { activeBg: 'bg-violet-500/20', activeText: 'text-violet-300', activeRing: 'ring-violet-500/30', activeShadow: 'shadow-[0_0_20px_rgba(139,92,246,0.18)]', glowBar: 'from-transparent via-violet-500/70 to-transparent', indicator: 'bg-violet-400' },
  psSettings: { activeBg: 'bg-slate-400/15', activeText: 'text-slate-300', activeRing: 'ring-slate-400/25', activeShadow: 'shadow-[0_0_20px_rgba(148,163,184,0.10)]', glowBar: 'from-transparent via-slate-400/60 to-transparent', indicator: 'bg-slate-300' },
};

/** Nintendo 主题色系 — 任天堂红 + 橙 */
const NS_THEMES: Record<string, NavTheme> = {
  nsPresence: { activeBg: 'bg-red-500/20', activeText: 'text-red-300', activeRing: 'ring-red-500/30', activeShadow: 'shadow-[0_0_20px_rgba(230,0,18,0.18)]', glowBar: 'from-transparent via-red-500/70 to-transparent', indicator: 'bg-red-400' },
  nsSettings: { activeBg: 'bg-slate-400/15', activeText: 'text-slate-300', activeRing: 'ring-slate-400/25', activeShadow: 'shadow-[0_0_20px_rgba(148,163,184,0.10)]', glowBar: 'from-transparent via-slate-400/60 to-transparent', indicator: 'bg-slate-300' },
};

// ─── 导航配置 ───

/** Steam 导航组 */
const STEAM_NAV_GROUPS: NavGroup[] = [
  {
    title: '核心功能',
    items: [
      { path: ROUTES.DASHBOARD, label: '仪表盘', icon: LayoutDashboard, theme: STEAM_THEMES.dashboard },
      { path: ROUTES.LIBRARY, label: '游戏库', icon: Gamepad2, theme: STEAM_THEMES.library },
      { path: ROUTES.CATEGORIES, label: '游戏分类', icon: Layers, theme: STEAM_THEMES.categories },
      { path: ROUTES.WORKSHOP, label: '游戏工坊', icon: Wrench, theme: STEAM_THEMES.workshop },
      { path: ROUTES.APP_STATUS, label: '应用状态', icon: Activity, theme: STEAM_THEMES.appStatus },
    ],
  },
  {
    title: '数据分析',
    items: [
      { path: ROUTES.SPENDING, label: '消费分析', icon: Wallet, theme: STEAM_THEMES.spending },
      { path: ROUTES.LOW_PRICE, label: '低价分析', icon: TrendingDown, theme: STEAM_THEMES.lowPrice },
      { path: ROUTES.INSIGHTS, label: '数据洞察', icon: BarChart3, theme: STEAM_THEMES.insights },
      { path: ROUTES.REVIEW_INSIGHTS, label: '评论分析', icon: MessageSquare, theme: STEAM_THEMES.reviewInsights },
      { path: ROUTES.AI, label: 'AI 分析', icon: Bot, theme: STEAM_THEMES.ai },
      { path: ROUTES.HARDWARE, label: '硬件分析', icon: Cpu, theme: STEAM_THEMES.hardware },
      { path: ROUTES.DELISTED, label: '绝版游戏', icon: ShieldAlert, theme: STEAM_THEMES.delisted },
    ],
  },
  {
    title: '游戏收藏',
    items: [
      { path: ROUTES.EPIC_FREE, label: 'Epic 免费', icon: Gift, theme: STEAM_THEMES.epicFree },
      { path: ROUTES.GOTY, label: '年度大作', icon: Trophy, theme: STEAM_THEMES.goty },
      { path: ROUTES.BLOCKED_GAMES, label: '锁区游戏', icon: ShieldAlert, theme: STEAM_THEMES.blockedGames },
    ],
  },
  {
    title: '报告',
    items: [
      { path: ROUTES.REPORTS_CONSUMPTION, label: '消费报告', icon: FileBarChart, theme: STEAM_THEMES.reportsConsumption },
      { path: ROUTES.REPORTS_LIBRARY, label: '入库报告', icon: BookOpen, theme: STEAM_THEMES.reportsLibrary },
      { path: ROUTES.REPORTS_CAREER, label: '生涯报告', icon: LineChart, theme: STEAM_THEMES.reportsCareer },
    ],
  },
  {
    title: '社交与同步',
    items: [
      { path: ROUTES.SOCIAL, label: '社交扩展', icon: Users, theme: STEAM_THEMES.social },
      { path: ROUTES.FAMILY, label: '家庭组', icon: Home, theme: STEAM_THEMES.family },
      { path: ROUTES.SYNC, label: '数据同步', icon: RefreshCw, theme: STEAM_THEMES.sync },
      { path: ROUTES.CLOUD_SAVE, label: '云存档管理', icon: Cloud, theme: STEAM_THEMES.cloudSave },
      { path: ROUTES.IMPORT, label: '数据导入', icon: FileUp, theme: STEAM_THEMES.importData },
    ],
  },
  {
    title: '挂卡工具',
    items: [
      { path: ROUTES.CARD_FARM, label: '卡牌挂卡', icon: CreditCard, theme: STEAM_THEMES.cardFarm },
      { path: ROUTES.BADGES, label: '游戏徽章', icon: Award, theme: STEAM_THEMES.badges },
      { path: ROUTES.ACHIEVEMENTS, label: '成就中心', icon: Trophy, theme: STEAM_THEMES.achievements },
      { path: ROUTES.PLAYTIME, label: '游戏时长', icon: Clock, theme: STEAM_THEMES.playtime },
      { path: ROUTES.REDEEM, label: '游戏激活', icon: Key, theme: STEAM_THEMES.redeem },
    ],
  },
  {
    title: '系统',
    items: [
      { path: ROUTES.SETTINGS, label: '设置', icon: Settings, theme: STEAM_THEMES.settings },
    ],
  },
];

/** PlayStation 导航组 — 精简独立 */
const PS_NAV_GROUPS: NavGroup[] = [
  {
    title: '游戏',
    items: [
      { path: PS_ROUTES.LIBRARY, label: '游戏库', icon: Gamepad2, theme: PS_THEMES.psLibrary },
      { path: PS_ROUTES.PLUS_FREE, label: 'PS 会免', icon: Gift, theme: PS_THEMES.psPlusFree },
      { path: PS_ROUTES.TROPHIES, label: '奖杯中心', icon: Trophy, theme: PS_THEMES.psTrophies },
      { path: PS_ROUTES.FRIENDS, label: '好友', icon: Users, theme: PS_THEMES.psFriends },
    ],
  },
  {
    title: '分析',
    items: [
      { path: PS_ROUTES.SPENDING, label: '消费统计', icon: Wallet, theme: PS_THEMES.psSpending },
      { path: PS_ROUTES.AI, label: 'AI 分析', icon: Brain, theme: PS_THEMES.psAi },
    ],
  },
  {
    title: '系统',
    items: [
      { path: PS_ROUTES.SETTINGS, label: '设置', icon: Settings, theme: PS_THEMES.psSettings },
    ],
  },
];

/** Nintendo 导航组 — 精简独立 */
const NS_NAV_GROUPS: NavGroup[] = [
  {
    title: '状态',
    items: [
      { path: NS_ROUTES.PRESENCE, label: '正在游玩', icon: Gamepad2, theme: NS_THEMES.nsPresence },
    ],
  },
  {
    title: '系统',
    items: [
      { path: NS_ROUTES.SETTINGS, label: '设置', icon: Settings, theme: NS_THEMES.nsSettings },
    ],
  },
];

/** 平台品牌配置 */
const PLATFORM_BRAND: Record<PlatformType, {
  name: string;
  version: string;
  iconBg: string;
  icon: LucideIcon;
  glowBar: string;
}> = {
  steam: {
    name: 'Steam Hub',
    version: '2.0',
    iconBg: 'from-blue-500 to-cyan-500',
    icon: Gamepad2,
    glowBar: 'from-transparent via-blue-500/60 to-transparent',
  },
  playstation: {
    name: 'PS Hub',
    version: '2.0',
    iconBg: 'from-[#003087] to-[#0070D1]',
    icon: Trophy,
    glowBar: 'from-transparent via-[#003087]/70 to-transparent',
  },
  nintendo: {
    name: 'NS Hub',
    version: '2.0',
    iconBg: 'from-[#E60012] to-[#FF6B00]',
    icon: Gamepad2,
    glowBar: 'from-transparent via-[#E60012]/70 to-transparent',
  },
};

// ─── 组件 ───

const EXPANDED_W = 240;
const COLLAPSED_W = 72;

/** 各平台的默认主题（未命中任何导航项时使用） */
function defaultThemeFor(platform: PlatformType | null): NavTheme {
  if (platform === 'playstation') return PS_THEMES.psLibrary;
  if (platform === 'nintendo') return NS_THEMES.nsPresence;
  return STEAM_THEMES.dashboard;
}

function useActiveTheme(platform: PlatformType | null, navGroups: NavGroup[]): NavTheme {
  const { pathname } = useLocation();
  const allItems = navGroups.flatMap((g) => g.items);
  const match = allItems.find((item) => item.path === pathname || pathname.startsWith(item.path + '/'));
  return match?.theme ?? defaultThemeFor(platform);
}

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggle: () => void;
  onMobileClose: () => void;
}

export function Sidebar({ collapsed, mobileOpen, onToggle, onMobileClose }: SidebarProps) {
  const { platform } = usePlatformContext();
  const currentPlatform = platform ?? 'steam';
  const navGroups =
    currentPlatform === 'playstation'
      ? PS_NAV_GROUPS
      : currentPlatform === 'nintendo'
        ? NS_NAV_GROUPS
        : STEAM_NAV_GROUPS;
  const brand = PLATFORM_BRAND[currentPlatform];
  const activeTheme = useActiveTheme(currentPlatform, navGroups);
  const BrandIcon = brand.icon;

  const sidebarContent: ReactNode = (
    <>
      {/* 品牌头部 */}
      <div className={cn('flex h-[60px] items-center border-b border-foreground/[0.06] px-5', collapsed && !mobileOpen ? 'justify-center' : 'gap-3')}>
        <div className={cn('flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-lg', brand.iconBg)}>
          <BrandIcon size={18} className="text-white" />
        </div>
        {(!collapsed || mobileOpen) && (
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold leading-tight tracking-tight text-foreground">{brand.name}</h3>
            <span className="text-xs text-muted-foreground">{brand.version}</span>
          </div>
        )}
      </div>

      {/* 导航菜单 */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3" role="navigation">
        {navGroups.map((group, groupIndex) => (
          <div key={group.title} className={cn(groupIndex > 0 && 'mt-4')}>
            {(!collapsed || mobileOpen) && (
              <div className="mb-1.5 px-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.title}
                </span>
              </div>
            )}
            {collapsed && !mobileOpen && groupIndex > 0 && (
              <div className="mx-auto my-2 h-px w-6 bg-foreground/[0.08]" />
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.path} to={item.path} end={item.path === ROUTES.DASHBOARD || item.path === PS_ROUTES.LIBRARY} onClick={onMobileClose}
                    className={({ isActive }) => cn(
                      'group relative flex items-center gap-3 rounded-lg py-2.5 transition-all duration-200',
                      collapsed && !mobileOpen ? 'justify-center px-0' : 'px-3',
                      isActive ? cn(item.theme.activeBg, item.theme.activeText, 'font-medium', item.theme.activeShadow, 'ring-1', item.theme.activeRing) : 'text-foreground/70 hover:bg-foreground/[0.06] hover:text-foreground',
                    )}>
                    {({ isActive }) => (
                      <>
                        {isActive && <span className={cn('absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full', item.theme.indicator)} />}
                        <Icon size={18} strokeWidth={1.8} className={cn('flex-shrink-0 transition-opacity', isActive ? 'opacity-100' : 'opacity-70 group-hover:opacity-100')} />
                        {(!collapsed || mobileOpen) && <span className="truncate text-[13px]">{item.label}</span>}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* 用户面板 */}
      <UserPanel collapsed={collapsed && !mobileOpen} />

      {/* 折叠按钮 */}
      <div className="hidden border-t border-foreground/[0.06] p-2 md:block">
        <button onClick={onToggle} className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground" title={collapsed ? '展开侧边栏' : '折叠侧边栏'}>
          <ChevronsLeft className={cn('h-5 w-5 transition-transform duration-300', collapsed && 'rotate-180')} />
          {!collapsed && <span className="text-xs">折叠</span>}
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* 桌面侧边栏 */}
      <aside className="fixed left-0 top-0 z-40 hidden h-full transition-all duration-300 md:block" style={{ width: collapsed ? `${COLLAPSED_W}px` : `${EXPANDED_W}px` }}>
        <div className="relative flex h-full flex-col transition-all duration-300" style={{ width: collapsed ? `${COLLAPSED_W}px` : `${EXPANDED_W}px` }}>
          <div className="bg-sidebar absolute inset-0" />
          <div className={cn('absolute left-0 right-0 top-0 h-[2px] bg-gradient-to-r transition-all duration-500', activeTheme.glowBar)} />
          <div className="relative flex h-full flex-col">{sidebarContent}</div>
        </div>
      </aside>

      {/* 移动端遮罩 */}
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm animate-fade-in md:hidden" onClick={onMobileClose} aria-hidden="true" />}

      {/* 移动端侧边栏 */}
      <aside className={cn('fixed left-0 top-0 z-50 h-full transition-transform duration-300 md:hidden', mobileOpen ? 'translate-x-0' : '-translate-x-full')} style={{ width: `${EXPANDED_W}px` }}>
        <div className="bg-sidebar relative flex h-full flex-col">
          <div className={cn('absolute left-0 right-0 top-0 h-[2px] bg-gradient-to-r transition-all duration-500', activeTheme.glowBar)} />
          <div className="relative flex h-full flex-col">{sidebarContent}</div>
        </div>
      </aside>
    </>
  );
}
