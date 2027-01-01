import { createBrowserRouter, Navigate } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import { PlatformRouteGuard } from '../components/layout/PlatformRouteGuard';
import type { PlatformType } from '../db/types';

// ─── 布局 ───
const AppLayout = lazy(() => import('../components/layout/AppLayout'));

// ─── Steam 页面 ───
const DashboardPage = lazy(() => import('../pages/dashboard/DashboardPage'));
const LibraryPage = lazy(() => import('../pages/library/LibraryPage'));
const SpendingPage = lazy(() => import('../pages/spending/SpendingPage'));
const LowPricePage = lazy(() => import('../pages/low-price/LowPricePage'));
const InsightsPage = lazy(() => import('../pages/insights/InsightsPage'));
const ReviewInsightsPage = lazy(() => import('../pages/review-insights/ReviewInsightsPage'));
const AIPage = lazy(() => import('../pages/ai/AIPage'));
const ConsumptionReportPage = lazy(() => import('../pages/reports/consumption/ConsumptionReportPage'));
const LibraryReportPage = lazy(() => import('../pages/reports/library/LibraryReportPage'));
const SocialPage = lazy(() => import('../pages/social/SocialPage'));
const FamilyGroupPage = lazy(() => import('../pages/social/FamilyGroupPage'));
const GameBadgesPage = lazy(() => import('../pages/badges/GameBadgesPage'));
const DataSyncPage = lazy(() => import('../pages/sync/DataSyncPage'));
const SettingsPage = lazy(() => import('../pages/settings/SettingsPage'));
const CardFarmPage = lazy(() => import('../pages/card-farm/CardFarmPage'));
const AchievementsPage = lazy(() => import('../pages/achievements/AchievementsPage'));
const PlaytimeStatsPage = lazy(() => import('../pages/playtime/PlaytimeStatsPage'));
const WorkshopPage = lazy(() => import('../pages/workshop/WorkshopPage'));
const ProfilePage = lazy(() => import('../pages/profile/ProfilePage'));
const PlayerStatisticsPage = lazy(() => import('../pages/profile/PlayerStatistics'));
const PlayHistoryPage = lazy(() => import('../pages/profile/PlayHistory'));
const DataImportPage = lazy(() => import('../pages/import/DataImportPage'));
const AppStatusPage = lazy(() => import('../pages/app-status/AppStatusPage'));
const RedeemPage = lazy(() => import('../pages/redeem/RedeemPage'));
const CareerReportPage = lazy(() => import('../pages/career/CareerReportPage'));
const DelistedPage = lazy(() => import('../pages/delisted/DelistedPage'));
const CategoriesPage = lazy(() => import('../pages/categories/CategoriesPage'));
const BorrowedFeaturesDemo = lazy(() => import('../pages/demo/BorrowedFeaturesDemo'));
const HardwarePage = lazy(() => import('../pages/hardware/HardwarePage'));
const CloudSavePage = lazy(() => import('../pages/cloud-save/CloudSavePage'));
const EpicFreePage = lazy(() => import('../pages/epic-free/EpicFreePage'));
const GotyPage = lazy(() => import('../pages/goty/GotyPage'));
const BlockedGamesPage = lazy(() => import('../pages/blocked-games/BlockedGamesPage'));
const GameDetailPage = lazy(() => import('../pages/game/GameDetailPage'));

// ─── PlayStation 页面 ───
const PsLibraryPage = lazy(() => import('../pages/playstation/PsLibraryPage'));
const PsTrophiesPage = lazy(() => import('../pages/playstation/PsTrophiesPage'));
const PsFriendsPage = lazy(() => import('../pages/playstation/PsFriendsPage'));
const PsSpendingPage = lazy(() => import('../pages/playstation/PsSpendingPage'));
const PsAiPage = lazy(() => import('../pages/playstation/PsAiPage'));
const PsSettingsPage = lazy(() => import('../pages/playstation/PsSettingsPage'));
const PsPlusFreePage = lazy(() => import('../pages/playstation/PsPlusFreePage'));

// ─── Nintendo 页面 ───
const NsPresencePage = lazy(() => import('../pages/nintendo/NsPresencePage'));
const NsSettingsPage = lazy(() => import('../pages/nintendo/NsSettingsPage'));

const PageLoader = () => (
  <div className="flex h-screen items-center justify-center bg-background">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
  </div>
);

const withSuspense = (Component: React.ComponentType) => (
  <Suspense fallback={<PageLoader />}>
    <Component />
  </Suspense>
);

/** 为指定平台路由添加守卫 */
const withPlatformGuard = (Component: React.ComponentType, platform: PlatformType) => (
  <PlatformRouteGuard requiredPlatform={platform}>
    {withSuspense(Component)}
  </PlatformRouteGuard>
);

export const router = createBrowserRouter([
  {
    path: '/',
    element: withSuspense(AppLayout),
    children: [
      // 默认重定向
      { index: true, element: <Navigate to="/dashboard" replace /> },

      // ─── Steam 路由 ───
      { path: 'dashboard', element: withSuspense(DashboardPage) },
      { path: 'library', element: withSuspense(LibraryPage) },
      { path: 'spending', element: withSuspense(SpendingPage) },
      { path: 'low-price', element: withSuspense(LowPricePage) },
      { path: 'insights', element: withSuspense(InsightsPage) },
      { path: 'review-insights', element: withSuspense(ReviewInsightsPage) },
      { path: 'ai', element: withSuspense(AIPage) },
      { path: 'hardware', element: withSuspense(HardwarePage) },
      { path: 'cloud-save', element: withSuspense(CloudSavePage) },
      { path: 'epic-free', element: withSuspense(EpicFreePage) },
      { path: 'goty', element: withSuspense(GotyPage) },
      { path: 'blocked-games', element: withSuspense(BlockedGamesPage) },
      { path: 'reports/consumption', element: withSuspense(ConsumptionReportPage) },
      { path: 'reports/library', element: withSuspense(LibraryReportPage) },
      { path: 'social', element: withSuspense(SocialPage) },
      { path: 'badges', element: withSuspense(GameBadgesPage) },
      { path: 'family', element: withSuspense(FamilyGroupPage) },
      { path: 'sync', element: withSuspense(DataSyncPage) },
      { path: 'app-status', element: withSuspense(AppStatusPage) },
      { path: 'card-farm', element: withSuspense(CardFarmPage) },
      { path: 'achievements', element: withSuspense(AchievementsPage) },
      { path: 'playtime', element: withSuspense(PlaytimeStatsPage) },
      { path: 'workshop', element: withSuspense(WorkshopPage) },
      { path: 'redeem', element: withSuspense(RedeemPage) },
      { path: 'reports/career', element: withSuspense(CareerReportPage) },
      { path: 'profile', element: withSuspense(ProfilePage) },
      { path: 'player-statistics', element: withSuspense(PlayerStatisticsPage) },
      { path: 'play-history', element: withSuspense(PlayHistoryPage) },
      { path: 'import', element: withSuspense(DataImportPage) },
      { path: 'delisted', element: withSuspense(DelistedPage) },
      { path: 'categories', element: withSuspense(CategoriesPage) },
      { path: 'settings', element: withSuspense(SettingsPage) },
      { path: 'demo/borrowed', element: withSuspense(BorrowedFeaturesDemo) },

      // ─── 游戏详情页（全局搜索跳转目标）───
      { path: 'game/:appid', element: withSuspense(GameDetailPage) },

      // ─── PlayStation 路由 ───
      { path: 'ps/library', element: withPlatformGuard(PsLibraryPage, 'playstation') },
      { path: 'ps/plus-free', element: withPlatformGuard(PsPlusFreePage, 'playstation') },
      { path: 'ps/trophies', element: withPlatformGuard(PsTrophiesPage, 'playstation') },
      { path: 'ps/friends', element: withPlatformGuard(PsFriendsPage, 'playstation') },
      { path: 'ps/spending', element: withPlatformGuard(PsSpendingPage, 'playstation') },
      { path: 'ps/ai', element: withPlatformGuard(PsAiPage, 'playstation') },
      { path: 'ps/settings', element: withSuspense(PsSettingsPage) },

      // ─── Nintendo 路由 ───
      { path: 'ns/presence', element: withPlatformGuard(NsPresencePage, 'nintendo') },
      { path: 'ns/settings', element: withSuspense(NsSettingsPage) },

      // 兜底路由
      { path: '*', element: <Navigate to="/dashboard" replace /> },
    ],
  },
]);

/** Steam 路由常量 */
export const ROUTES = {
  DASHBOARD: '/dashboard',
  LIBRARY: '/library',
  SPENDING: '/spending',
  LOW_PRICE: '/low-price',
  INSIGHTS: '/insights',
  AI: '/ai',
  HARDWARE: '/hardware',
  CLOUD_SAVE: '/cloud-save',
  EPIC_FREE: '/epic-free',
  GOTY: '/goty',
  BLOCKED_GAMES: '/blocked-games',
  REVIEW_INSIGHTS: '/review-insights',
  REPORTS_CONSUMPTION: '/reports/consumption',
  REPORTS_LIBRARY: '/reports/library',
  SOCIAL: '/social',
  BADGES: '/badges',
  FAMILY: '/family',
  SYNC: '/sync',
  APP_STATUS: '/app-status',
  CARD_FARM: '/card-farm',
  ACHIEVEMENTS: '/achievements',
  PLAYTIME: '/playtime',
  WORKSHOP: '/workshop',
  REDEEM: '/redeem',
  REPORTS_CAREER: '/reports/career',
  CAREER: '/reports/career', // 兼容旧路径
  PROFILE: '/profile',
  PLAYER_STATISTICS: '/player-statistics',
  PLAY_HISTORY: '/play-history',
  IMPORT: '/import',
  DELISTED: '/delisted',
  CATEGORIES: '/categories',
  SETTINGS: '/settings',
  GAME_DETAIL: '/game',
} as const;

/** PlayStation 路由常量 */
export const PS_ROUTES = {
  LIBRARY: '/ps/library',
  PLUS_FREE: '/ps/plus-free',
  TROPHIES: '/ps/trophies',
  FRIENDS: '/ps/friends',
  SPENDING: '/ps/spending',
  AI: '/ps/ai',
  SETTINGS: '/ps/settings',
} as const;

/** Nintendo 路由常量 */
export const NS_ROUTES = {
  PRESENCE: '/ns/presence',
  SETTINGS: '/ns/settings',
} as const;

/** 各平台切换用户后的默认落地页 */
export const PLATFORM_HOME: Record<PlatformType, string> = {
  steam: ROUTES.DASHBOARD,
  playstation: PS_ROUTES.LIBRARY,
  nintendo: NS_ROUTES.PRESENCE,
};

/** 各平台的设置页入口 */
export const PLATFORM_SETTINGS: Record<PlatformType, string> = {
  steam: ROUTES.SETTINGS,
  playstation: PS_ROUTES.SETTINGS,
  nintendo: NS_ROUTES.SETTINGS,
};
