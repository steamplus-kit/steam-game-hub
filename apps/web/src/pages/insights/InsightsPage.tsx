/**
 * 洞察页面 - 集成入口
 *
 * FIX-2026-07-18: 新增「愿望单仪表盘」tab，承载基于 @steam/data-core 新解析能力
 * （parseWishlistJSON / extractWishlistMeta / analyzeWishlist）的多维分析视图。
 * 原有「愿望单」tab（WishlistManager，读取本地 DB）保持不变，二者互补：
 * - 愿望单（WishlistManager）：管理已入库的游戏，支持手动标记 / 编辑
 * - 愿望单仪表盘（WishlistDashboard）：导入 Steam 导出 JSON，查看 KPI / 图表 / 趋势
 */

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { PlaytimeStats } from './PlaytimeStats';
import { AchievementStats } from './AchievementStats';
import { WishlistManager } from './WishlistManager';
// FIX-2026-07-18: 新增愿望单仪表盘导入
import { WishlistDashboard } from './WishlistDashboard';

type InsightsTab = 'playtime' | 'achievements' | 'wishlist' | 'wishlist-dashboard';

export function InsightsPage() {
  const [activeTab, setActiveTab] = useState<InsightsTab>('playtime');

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-white">数据洞察</h2>
        <p className="mt-1 text-sm text-slate-400">分析你的 Steam 游戏库、成就与愿望单</p>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as InsightsTab)}>
        <TabsList className="flex h-auto w-full flex-wrap gap-1 bg-white/[0.03] p-1">
          <TabsTrigger
            value="playtime"
            className="data-[state=active]:bg-indigo-500/20 data-[state=active]:text-indigo-200"
          >
            游玩时长
          </TabsTrigger>
          <TabsTrigger
            value="achievements"
            className="data-[state=active]:bg-indigo-500/20 data-[state=active]:text-indigo-200"
          >
            成就统计
          </TabsTrigger>
          <TabsTrigger
            value="wishlist"
            className="data-[state=active]:bg-indigo-500/20 data-[state=active]:text-indigo-200"
          >
            愿望单
          </TabsTrigger>
          {/* FIX-2026-07-18: 新增愿望单仪表盘 tab */}
          <TabsTrigger
            value="wishlist-dashboard"
            className="data-[state=active]:bg-pink-500/20 data-[state=active]:text-pink-200"
          >
            愿望单仪表盘
          </TabsTrigger>
        </TabsList>

        <TabsContent value="playtime" className="mt-4">
          <PlaytimeStats />
        </TabsContent>

        <TabsContent value="achievements" className="mt-4">
          <AchievementStats />
        </TabsContent>

        <TabsContent value="wishlist" className="mt-4">
          <WishlistManager />
        </TabsContent>

        {/* FIX-2026-07-18: 新增愿望单仪表盘内容区 */}
        <TabsContent value="wishlist-dashboard" className="mt-4">
          <WishlistDashboard />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default InsightsPage;
