import { describe, it, expect, beforeEach } from 'vitest';
import { resetDB, getDB } from '../../db/database';
import { useGameStore } from '../gameStore';
import { useTransactionStore } from '../transactionStore';
import { usePriceStore } from '../priceStore';
import { useSettingsStore } from '../settingsStore';
import { usePlatformStore } from '../platformStore';
import type { PlatformContext } from '../platformStore';
import type { UnifiedGame, UnifiedTransaction, UnifiedPlaytime, UnifiedWishlist } from '@steam/data-core';

const TEST_PLATFORM = 'steam' as const;
const TEST_USER_ID = '76561198000000000';
const SETTINGS_KEY = `app-settings:${TEST_PLATFORM}:${TEST_USER_ID}`;

const mockGame: UnifiedGame = {
  appId: 570,
  name: { cn: 'Dota 2', en: 'Dota 2' },
  pricing: { cnPrice: 0, lowestPrice: 0, lowestRegion: 'CN', priceDiff: 0, discount: '', regionPrices: {} },
  metadata: { rating: 90, reviewCount: 1000000, coverUrl: '', storeUrl: '' },
};

const mockTx: UnifiedTransaction = {
  date: '2024-01-15', item: 'Portal 2', action: '购买', category: 'store',
  total: '¥32.80', walletChange: '¥0.00', payments: [], currency: 'CNY',
};

const mockPlaytime: UnifiedPlaytime = {
  appId: 570, name: 'Dota 2', foreverMinutes: 60000, foreverHours: 1000,
  twoWeeksMinutes: 300, twoWeeksHours: 5, lastPlayedTimestamp: 1718668800,
  lastPlayedDate: '2024-06-18', recordDate: '2024-06-18',
};

const mockWishlist: UnifiedWishlist = {
  appId: 1086940, name: "Baldur's Gate 3", priority: 1, isInLibrary: false,
};

beforeEach(async () => {
  resetDB();
  // 持久化层要求存在活跃的平台上下文（多用户隔离）
  usePlatformStore.setState({
    activeContext: {
      platform: TEST_PLATFORM,
      userId: TEST_USER_ID,
    } as unknown as PlatformContext,
  });
  const db = getDB();
  // 清空所有表而非 delete（delete 会关闭数据库实例）
  await Promise.all(db.tables.map((t) => t.clear()));
  useGameStore.setState({ games: [], hydrated: false });
  useTransactionStore.setState({ transactions: [], licenses: [], hydrated: false });
  usePriceStore.setState({ playtime: [], wishlist: [], prices: [], hydrated: false });
  useSettingsStore.setState({ hydrated: false });
});

describe('GameStore 持久化', () => {
  it('导入游戏后应持久化到 Dexie', async () => {
    await useGameStore.getState().importGames([mockGame], 'import');
    expect(useGameStore.getState().games).toHaveLength(1);
    const db = getDB();
    const stored = await db.games.toArray();
    expect(stored).toHaveLength(1);
    expect(stored[0].appId).toBe(570);
    expect(stored[0].source).toBe('import');
  });

  it('hydrate 应从 Dexie 加载到内存', async () => {
    await useGameStore.getState().importGames([mockGame], 'import');
    useGameStore.setState({ games: [], hydrated: false });
    await useGameStore.getState().hydrate();
    expect(useGameStore.getState().games).toHaveLength(1);
    expect(useGameStore.getState().hydrated).toBe(true);
  });

  it('toggleFavorite 应更新 Dexie', async () => {
    await useGameStore.getState().importGames([mockGame], 'import');
    await useGameStore.getState().toggleFavorite(570);
    const db = getDB();
    const stored = await db.games.get(570);
    expect(stored?.isFavorite).toBe(true);
  });

  it('clearAll 应清空内存和 Dexie', async () => {
    await useGameStore.getState().importGames([mockGame], 'import');
    await useGameStore.getState().clearAll();
    expect(useGameStore.getState().games).toHaveLength(0);
    const db = getDB();
    expect(await db.games.toArray()).toHaveLength(0);
  });

  it('重复导入同 appId 应更新而非追加', async () => {
    await useGameStore.getState().importGames([mockGame], 'import');
    const updated = { ...mockGame, name: { cn: 'Dota 2 更新版', en: 'Dota 2' } };
    await useGameStore.getState().importGames([updated], 'import');
    expect(useGameStore.getState().games).toHaveLength(1);
    expect(useGameStore.getState().games[0].name.cn).toBe('Dota 2 更新版');
  });
});

describe('TransactionStore 持久化', () => {
  it('导入交易后应持久化到 Dexie', async () => {
    await useTransactionStore.getState().importTransactions([mockTx], 'import');
    expect(useTransactionStore.getState().transactions).toHaveLength(1);
    const db = getDB();
    const stored = await db.transactions.toArray();
    expect(stored).toHaveLength(1);
    // uid 由 data-core 生成：tx:<date>|name:<小写无空格名称>|<action>|<total 去除货币符号>
    expect(stored[0].uid).toBe('tx:2024-01-15|name:portal2|购买|32.80');
  });

  it('hydrate 应从 Dexie 加载', async () => {
    await useTransactionStore.getState().importTransactions([mockTx], 'import');
    useTransactionStore.setState({ transactions: [], hydrated: false });
    await useTransactionStore.getState().hydrate();
    expect(useTransactionStore.getState().transactions).toHaveLength(1);
  });

  it('重复导入相同记录应去重', async () => {
    await useTransactionStore.getState().importTransactions([mockTx], 'import');
    await useTransactionStore.getState().importTransactions([mockTx], 'import');
    expect(useTransactionStore.getState().transactions).toHaveLength(1);
  });
});

describe('PriceStore 持久化', () => {
  it('导入时长后应持久化', async () => {
    await usePriceStore.getState().importPlaytime([mockPlaytime], 'import');
    const db = getDB();
    const stored = await db.playtime.toArray();
    expect(stored).toHaveLength(1);
    expect(stored[0].foreverMinutes).toBe(60000);
  });

  it('导入愿望单后应持久化', async () => {
    await usePriceStore.getState().importWishlist([mockWishlist], 'import');
    const db = getDB();
    const stored = await db.wishlist.toArray();
    expect(stored).toHaveLength(1);
    expect(stored[0].appId).toBe(1086940);
  });

  it('hydrate 应加载时长和愿望单', async () => {
    await usePriceStore.getState().importPlaytime([mockPlaytime], 'import');
    await usePriceStore.getState().importWishlist([mockWishlist], 'import');
    usePriceStore.setState({ playtime: [], wishlist: [], prices: [], hydrated: false });
    await usePriceStore.getState().hydrate();
    expect(usePriceStore.getState().playtime).toHaveLength(1);
    expect(usePriceStore.getState().wishlist).toHaveLength(1);
  });

  it('upsertPrice 应更新价格', async () => {
    await usePriceStore.getState().upsertPrice({
      appId: 570, currentPrice: 49, historicalLow: 24, historicalLowRegion: 'TR',
      currentDiscount: 50, regionPrices: {}, updatedAt: Date.now(), source: 'itad',
    });
    const db = getDB();
    const stored = await db.prices.get(570);
    expect(stored?.currentPrice).toBe(49);
  });
});

describe('SettingsStore 持久化', () => {
  it('更新设置后应持久化', async () => {
    await useSettingsStore.getState().updateSettings({ integration: { baseCurrency: 'USD' }, ui: { theme: 'light' } });
    const db = getDB();
    const record = await db.settings.get(SETTINGS_KEY);
    const value = record?.value as { integration?: { baseCurrency?: string }; ui?: { theme?: string } };
    expect(value.integration?.baseCurrency).toBe('USD');
    expect(value.ui?.theme).toBe('light');
  });

  it('hydrate 应恢复设置', async () => {
    await useSettingsStore.getState().updateSettings({ integration: { baseCurrency: 'EUR' } });
    useSettingsStore.setState({ hydrated: false });
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings.integration.baseCurrency).toBe('EUR');
  });

  it('reset 应恢复默认', async () => {
    await useSettingsStore.getState().updateSettings({ integration: { baseCurrency: 'USD' } });
    await useSettingsStore.getState().reset();
    expect(useSettingsStore.getState().settings.integration.baseCurrency).toBe('CNY');
  });

  it('旧版平铺式数据应自动迁移为分组式', async () => {
    const db = getDB();
    // 模拟旧版平铺式数据写入
    await db.settings.put({
      key: SETTINGS_KEY,
      value: {
        steamApiKey: 'test-key',
        steamId: '76561198000000000',
        baseCurrency: 'USD',
        theme: 'light',
        language: 'en-US',
        aiProvider: 'gemini',
      },
    });
    useSettingsStore.setState({ hydrated: false });
    await useSettingsStore.getState().hydrate();
    const s = useSettingsStore.getState().settings;
    expect(s.steam.apiKey).toBe('test-key');
    expect(s.steam.steamId).toBe('76561198000000000');
    expect(s.integration.baseCurrency).toBe('USD');
    expect(s.ui.theme).toBe('light');
    expect(s.ui.language).toBe('en-US');
    expect(s.ai.provider).toBe('gemini');
  });
});

describe('hydrateAllStores', () => {
  it('应并行加载所有 store', async () => {
    const { hydrateAllStores } = await import('../index');
    await hydrateAllStores();
    expect(useGameStore.getState().hydrated).toBe(true);
    expect(useTransactionStore.getState().hydrated).toBe(true);
    expect(usePriceStore.getState().hydrated).toBe(true);
    expect(useSettingsStore.getState().hydrated).toBe(true);
  });
});
