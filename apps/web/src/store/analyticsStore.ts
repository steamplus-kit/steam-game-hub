import { create } from 'zustand';
import { convertToCNY } from '../services/exchange-rate-service';
import { extractCurrencyCode } from '../services/expenseAnalytics';

export interface DashboardStats {
  totalGames: number;
  totalPlaytimeHours: number;
  totalSpent: number;
  totalCurrency: string;
  topPlayed: Array<{ appId: number; name: string; hours: number }>;
  recentTransactions: Array<{ date: string; item: string; total: string }>;
}

export interface AnalyticsStoreState {
  stats: DashboardStats | null;
  loading: boolean;
  compute: (data: {
    games: Array<{ appId: number; name: { cn?: string; en?: string } }>;
    playtime: Array<{ appId: number; name: string; foreverHours: number }>;
    transactions: Array<{ date: string; item: string; total: string; currency?: string }>;
  }) => void;
  clear: () => void;
}

export const useAnalyticsStore = create<AnalyticsStoreState>((set) => ({
  stats: null,
  loading: false,

  compute: (data) => {
    set({ loading: true });
    const { games, playtime, transactions } = data;
    const totalGames = games.length;
    const totalPlaytimeHours = playtime.reduce((s, p) => s + p.foreverHours, 0);
    const topPlayed = [...playtime]
      .sort((a, b) => b.foreverHours - a.foreverHours)
      .slice(0, 10)
      .map((p) => ({ appId: p.appId, name: p.name, hours: p.foreverHours }));
    const recentTransactions = [...transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10)
      .map((t) => ({ date: t.date, item: t.item, total: t.total }));
    let totalSpent = 0;
    for (const t of transactions) {
      const m = t.total.match(/[\d,.]+/);
      if (m) {
        const rawAmount = parseFloat(m[0].replace(/,/g, ''));
        // 检测货币并转换为 CNY
        const currency = t.currency || extractCurrencyCode(t.total) || 'CNY';
        const cnyAmount = convertToCNY(rawAmount, currency);
        totalSpent += cnyAmount ?? rawAmount; // 无汇率时降级为原始值
      }
    }
    const currency = 'CNY'; // 统一使用 CNY 作为汇总货币
    set({
      stats: { totalGames, totalPlaytimeHours, totalSpent, totalCurrency: currency, topPlayed, recentTransactions },
      loading: false,
    });
  },

  clear: () => set({ stats: null }),
}));
