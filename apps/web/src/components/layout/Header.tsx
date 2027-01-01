import { Menu, Users } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROUTES, PS_ROUTES, NS_ROUTES, PLATFORM_HOME } from '../../router';
import { usePlayerStore } from '../../store';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { cn } from '../../lib/utils';
import { ThemeToggle } from './ThemeToggle';
import { NotificationCenter } from '../notifications/NotificationCenter';
import { GlobalSearch } from './GlobalSearch';

const PAGE_TITLES: Record<string, string> = {
  // Steam
  [ROUTES.DASHBOARD]: '仪表盘',
  [ROUTES.LIBRARY]: '游戏库',
  [ROUTES.SPENDING]: '消费分析',
  [ROUTES.LOW_PRICE]: '低价分析',
  [ROUTES.INSIGHTS]: '数据洞察',
  [ROUTES.AI]: 'AI 分析',
  [ROUTES.REPORTS_CONSUMPTION]: '消费报告',
  [ROUTES.REPORTS_LIBRARY]: '入库报告',
  [ROUTES.SOCIAL]: '社交扩展',
  [ROUTES.BADGES]: '游戏徽章',
  [ROUTES.SYNC]: '数据同步',
  [ROUTES.REDEEM]: '游戏激活',
  [ROUTES.REPORTS_CAREER]: '生涯报告',
  [ROUTES.PROFILE]: '个人中心',
  [ROUTES.SETTINGS]: '设置',
  // PlayStation
  [PS_ROUTES.LIBRARY]: '游戏库',
  [PS_ROUTES.TROPHIES]: '奖杯中心',
  [PS_ROUTES.FRIENDS]: '好友',
  [PS_ROUTES.SPENDING]: '消费统计',
  [PS_ROUTES.AI]: 'AI 游戏分析',
  [PS_ROUTES.SETTINGS]: 'PlayStation 设置',
  // Nintendo
  [NS_ROUTES.PRESENCE]: '正在游玩',
  [NS_ROUTES.SETTINGS]: 'Nintendo 设置',
};

interface HeaderProps {
  onMobileMenuClick: () => void;
  onOpenUserSelection?: () => void;
}

export function Header({ onMobileMenuClick, onOpenUserSelection }: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const pageTitle = PAGE_TITLES[location.pathname] || '';
  const player = usePlayerStore((s) => s.player);
  const { platform } = usePlatformContext();
  const currentPlatform = platform ?? 'steam';
  const initial = player?.name?.charAt(0)?.toUpperCase() || 'H';

  return (
    <header className="sticky top-0 z-30 flex h-[54px] items-center border-b border-border bg-bg-secondary/80 px-5 backdrop-blur-xl">
      <button onClick={onMobileMenuClick} className="mr-3 flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:hidden" aria-label="打开菜单">
        <Menu size={20} />
      </button>

      {/* 平台徽章 */}
      <span className={cn(
        'mr-2 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
        currentPlatform === 'playstation'
          ? 'bg-[#003087]/20 text-[#0070D1]'
          : 'bg-blue-500/15 text-blue-400'
      )}>
        {currentPlatform === 'playstation' ? 'PS' : 'Steam'}
      </span>

      <span className="text-[15px] font-semibold tracking-tight text-foreground">{pageTitle}</span>
      <div className="flex-1" />

      {/* 全局搜索 */}
      <GlobalSearch />

      {/* 用户切换按钮 */}
      {onOpenUserSelection && (
        <button
          onClick={onOpenUserSelection}
          className="mr-2 flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="切换用户 (⌘K)"
        >
          <Users size={15} />
          <span className="hidden text-xs font-medium lg:inline">切换</span>
        </button>
      )}

      <ThemeToggle />
      <NotificationCenter />
      <button
        onClick={() => navigate(currentPlatform === 'steam' ? ROUTES.PROFILE : PLATFORM_HOME[currentPlatform])}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-purple-600 ring-1 ring-blue-400/30 transition-transform hover:scale-105"
        title="个人中心"
      >
        {player?.avatarFull || player?.avatar ? (
          <img src={player.avatarFull || player.avatar} alt="" className="h-8 w-8 rounded-full object-cover" />
        ) : (
          <span className="text-xs font-bold text-white">{initial}</span>
        )}
      </button>
    </header>
  );
}
