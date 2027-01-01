import { useEffect, useState, useCallback, useMemo } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useDLCStore } from '../../store/dlcStore';
import { useProgressStore } from '../../store/progressStore';
import { DLCPanel } from './DLCPanel';
import { Package, Zap, DollarSign, RefreshCw, Wrench, Search, Gamepad2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export default function WorkshopPage() {
  const { games, hydrate: loadGames } = useGameStore();
  const { dlcs, isSyncing: isDLCSyncing, syncSource, lastSyncAt, hydrate: hydrateDLC, syncDLCsForGames, fetchDLCsFromAugSteam } = useDLCStore();
  const { startProgress, updateProgress, completeProgress, failProgress, tasks: progressTasks } = useProgressStore();

  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [syncMode, setSyncMode] = useState<'augmented-steam' | 'steam'>('augmented-steam');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadGames();
    hydrateDLC();
  }, []);

  // 获取有 DLC 标记的游戏
  const gamesWithDLC = useMemo(() => {
    return games.filter((g) => g.extensions?.dlc?.hasDLC);
  }, [games]);

  // 搜索过滤
  const filteredGames = useMemo(() => {
    if (!searchQuery.trim()) return gamesWithDLC;
    const q = searchQuery.toLowerCase();
    return gamesWithDLC.filter((g) => {
      const name = g.name.cn || g.name.en || '';
      return name.toLowerCase().includes(q) || String(g.appId).includes(q);
    });
  }, [gamesWithDLC, searchQuery]);

  // 为每个游戏计算 DLC 统计
  const gameDLCStats = useMemo(() => {
    const statsMap: Record<number, { total: number; owned: number; hasDiscount: boolean }> = {};
    for (const game of gamesWithDLC) {
      const gameDLCs = dlcs.filter((d) => d.baseGameAppId === game.appId);
      statsMap[game.appId] = {
        total: gameDLCs.length,
        owned: gameDLCs.filter((d) => d.isOwned).length,
        hasDiscount: gameDLCs.some((d) => d.discountPercent > 0),
      };
    }
    return statsMap;
  }, [gamesWithDLC, dlcs]);

  const handleGameSelect = useCallback((appId: number) => {
    setSelectedGameId(appId);
  }, []);

  // 使用 AugmentedSteam 快速获取所有游戏的 DLC 列表
  const handleFetchFromAugSteam = useCallback(async () => {
    if (gamesWithDLC.length === 0) return;

    const progressId = 'dlc-augsteam-sync';
    startProgress(progressId, 'AugmentedSteam DLC 快速获取', gamesWithDLC.length);

    try {
      await fetchDLCsFromAugSteam(
        gamesWithDLC.map((g) => g.appId),
        {
          onProgress: (done) => {
            updateProgress(progressId, done);
          },
        },
      );
      completeProgress(progressId);
    } catch (err) {
      failProgress(progressId, err instanceof Error ? err.message : '未知错误');
    }
  }, [gamesWithDLC, fetchDLCsFromAugSteam, startProgress, updateProgress, completeProgress, failProgress]);

  // 使用 Steam API 同步 DLC 价格数据
  const handleSyncFromSteam = useCallback(async () => {
    if (gamesWithDLC.length === 0) return;

    const progressId = 'dlc-steam-sync';
    startProgress(progressId, 'Steam DLC 价格同步', gamesWithDLC.length);

    try {
      await syncDLCsForGames(
        gamesWithDLC.map((g) => g.appId),
        {
          onProgress: (done) => {
            updateProgress(progressId, done);
          },
        },
      );
      completeProgress(progressId);
    } catch (err) {
      failProgress(progressId, err instanceof Error ? err.message : '未知错误');
    }
  }, [gamesWithDLC, syncDLCsForGames, startProgress, updateProgress, completeProgress, failProgress]);

  // 混合模式：先快速获取列表，再补充价格
  const handleHybridSync = useCallback(async () => {
    if (gamesWithDLC.length === 0) return;

    const progressId = 'dlc-hybrid-sync';
    startProgress(progressId, 'DLC 混合同步 (列表+价格)', gamesWithDLC.length * 2);

    try {
      await fetchDLCsFromAugSteam(
        gamesWithDLC.map((g) => g.appId),
        {
          onProgress: (done) => {
            updateProgress(progressId, done);
          },
        },
      );

      await syncDLCsForGames(
        gamesWithDLC.map((g) => g.appId),
        {
          onProgress: (done) => {
            updateProgress(progressId, gamesWithDLC.length + done);
          },
        },
      );

      completeProgress(progressId);
    } catch (err) {
      failProgress(progressId, err instanceof Error ? err.message : '未知错误');
    }
  }, [gamesWithDLC, fetchDLCsFromAugSteam, syncDLCsForGames, startProgress, updateProgress, completeProgress, failProgress]);

  const handleSync = useCallback(() => {
    if (syncMode === 'augmented-steam') return handleFetchFromAugSteam();
    return handleSyncFromSteam();
  }, [syncMode, handleFetchFromAugSteam, handleSyncFromSteam]);

  // 获取当前活跃进度
  const activeProgress = useMemo(() => {
    return Object.values(progressTasks).find((t) => t.status === 'running') ?? null;
  }, [progressTasks]);

  const totalDLCCount = dlcs.length;
  const discountedDLCCount = dlcs.filter((d) => d.discountPercent > 0).length;

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 60px)', gap: 16, padding: 16 }}>
      {/* 左侧：游戏工坊列表 */}
      <div style={{
        width: 420,
        minWidth: 360,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--surface-secondary, hsl(240 6% 10%))',
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
      }}>
        {/* 头部 */}
        <div style={{ padding: 16, borderBottom: '1px solid var(--border-subtle, hsl(240 4% 16%))' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Wrench size={20} className="text-blue-400" />
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>游戏工坊</h2>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary, hsl(240 5% 65%))' }}>
            管理游戏的 DLC 内容和 Mod
          </p>
        </div>

        {/* 搜索栏 */}
        <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle, hsl(240 4% 16%))' }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '6px 10px', borderRadius: 8,
            background: 'var(--surface-primary, hsl(240 6% 7%))',
            border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
          }}>
            <Search size={14} style={{ color: 'var(--text-tertiary, hsl(240 5% 45%))' }} />
            <input
              type="text"
              placeholder="搜索游戏..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                flex: 1, background: 'none', border: 'none', outline: 'none',
                color: 'var(--text-primary, hsl(0 0% 93%))', fontSize: 13,
              }}
            />
          </div>
        </div>

        {/* 工具栏 */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '8px 12px', flexWrap: 'wrap',
          borderBottom: '1px solid var(--border-subtle, hsl(240 4% 16%))',
        }}>
          <select
            value={syncMode}
            onChange={(e) => setSyncMode(e.target.value as 'augmented-steam' | 'steam')}
            style={{
              padding: '5px 8px', borderRadius: 6,
              border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
              background: 'var(--surface-primary, hsl(240 6% 7%))',
              color: 'var(--text-primary, hsl(0 0% 93%))', fontSize: 12,
            }}
          >
            <option value="augmented-steam">快速 (无价格)</option>
            <option value="steam">Steam API (含价格)</option>
          </select>

          <button
            onClick={handleSync}
            disabled={isDLCSyncing || gamesWithDLC.length === 0}
            style={{
              padding: '5px 12px', borderRadius: 6, border: 'none',
              background: 'hsl(217 91% 60%)', color: '#fff',
              fontSize: 12, fontWeight: 600,
              cursor: isDLCSyncing ? 'not-allowed' : 'pointer',
              opacity: isDLCSyncing ? 0.6 : 1,
              display: 'flex', alignItems: 'center', gap: 4,
            }}
          >
            <Zap size={13} />
            {isDLCSyncing ? '同步中...' : '同步 DLC'}
          </button>

          <button
            onClick={handleHybridSync}
            disabled={isDLCSyncing || gamesWithDLC.length === 0}
            style={{
              padding: '5px 12px', borderRadius: 6,
              border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
              background: 'var(--surface-primary, hsl(240 6% 7%))',
              color: 'var(--text-primary, hsl(0 0% 93%))', fontSize: 12,
              cursor: isDLCSyncing ? 'not-allowed' : 'pointer',
              opacity: isDLCSyncing ? 0.6 : 1,
              display: 'flex', alignItems: 'center', gap: 4,
            }}
          >
            <RefreshCw size={13} />
            混合
          </button>
        </div>

        {/* 进度条 */}
        {activeProgress && (
          <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle, hsl(240 4% 16%))' }}>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary, hsl(240 5% 45%))', marginBottom: 4 }}>
              {activeProgress.label}
            </div>
            <div style={{
              width: '100%', height: 4, borderRadius: 2,
              background: 'var(--surface-tertiary, hsl(240 4% 13%))',
            }}>
              <div style={{
                width: `${activeProgress.total > 0 ? (activeProgress.done / activeProgress.total) * 100 : 0}%`,
                height: '100%', borderRadius: 2,
                background: 'hsl(217 91% 60%)',
                transition: 'width 0.3s ease',
              }} />
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-tertiary, hsl(240 5% 45%))', marginTop: 2 }}>
              {activeProgress.done} / {activeProgress.total}
            </div>
          </div>
        )}

        {/* 统计信息 */}
        <div style={{
          display: 'flex', gap: 12, padding: '6px 12px',
          borderBottom: '1px solid var(--border-subtle, hsl(240 4% 16%))',
          fontSize: 11, color: 'var(--text-tertiary, hsl(240 5% 45%))',
        }}>
          <span className="flex items-center gap-1"><Package size={12} /> {totalDLCCount} DLC</span>
          <span className="flex items-center gap-1"><DollarSign size={12} /> {discountedDLCCount} 折扣</span>
          <span className="flex items-center gap-1"><Gamepad2 size={12} /> {gamesWithDLC.length} 游戏</span>
          {syncSource && (
            <span style={{ marginLeft: 'auto', color: syncSource === 'augmented-steam' ? 'hsl(217 91% 60%)' : 'hsl(142 71% 45%)' }}>
              {syncSource === 'augmented-steam' ? 'AugSteam' : 'Steam API'}
            </span>
          )}
        </div>

        {/* 游戏列表 */}
        <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
          {filteredGames.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-tertiary, hsl(240 5% 45%))' }}>
              <Package size={48} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
              <div style={{ fontSize: 14 }}>
                {searchQuery ? '没有匹配的游戏' : '没有找到有 DLC 的游戏'}
              </div>
              <div style={{ fontSize: 12, marginTop: 4, opacity: 0.7 }}>
                {searchQuery ? '尝试其他关键词' : '请先在游戏库中同步游戏数据'}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filteredGames.map((game) => {
                const stats = gameDLCStats[game.appId];
                const gameName = game.name.cn || game.name.en || `App ${game.appId}`;
                const isSelected = selectedGameId === game.appId;

                return (
                  <div
                    key={game.appId}
                    onClick={() => handleGameSelect(game.appId)}
                    className={cn(
                      'flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-all duration-200',
                      isSelected
                        ? 'bg-blue-500/15 ring-1 ring-blue-500/30'
                        : 'hover:bg-white/[0.04]',
                    )}
                  >
                    <img
                      src={`https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/capsule_231x87.jpg`}
                      alt={gameName}
                      style={{ width: 80, height: 30, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }}
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = `https://cdn.akamai.steamstatic.com/steam/apps/${game.appId}/header.jpg`;
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {gameName}
                      </div>
                      {stats && (
                        <div style={{ fontSize: 11, color: 'var(--text-tertiary, hsl(240 5% 45%))', marginTop: 2 }}>
                          {stats.total > 0 ? (
                            <>
                              {stats.total} DLC
                              {stats.owned > 0 && ` · ${stats.owned} 已拥有`}
                              {stats.hasDiscount && <span style={{ color: 'hsl(142 71% 45%)' }}> · 有折扣</span>}
                            </>
                          ) : '未同步'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 右侧：DLC 详情面板 */}
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        background: 'var(--surface-secondary, hsl(240 6% 10%))',
        borderRadius: 12, overflow: 'hidden',
        border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: 16, borderBottom: '1px solid var(--border-subtle, hsl(240 4% 16%))',
        }}>
          <Package size={20} className="text-blue-400" />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>DLC 详情</h2>
          {selectedGameId && (
            <span style={{ fontSize: 12, color: 'var(--text-tertiary, hsl(240 5% 45%))', marginLeft: 'auto' }}>
              App ID: {selectedGameId}
            </span>
          )}
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
          <DLCPanel baseGameAppId={selectedGameId} />
        </div>
      </div>
    </div>
  );
}
