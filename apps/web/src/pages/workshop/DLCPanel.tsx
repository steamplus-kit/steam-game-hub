import React, { useMemo } from 'react';
import type { DLCRecord } from '../../db/types';
import { useDLCStore } from '../../store/dlcStore';
import { Package, Check, Star, DollarSign, BarChart3, Gamepad2, Puzzle, Ticket, Music, Box, BookOpen, Shirt, Users, Map, Layers, MonitorPlay, Shield } from 'lucide-react';

interface DLCPanelProps {
  baseGameAppId: number | null;
}

const TYPE_LABELS: Record<string, string> = {
  dlc: 'DLC',
  expansion: '扩展包',
  season_pass: '季票',
  soundtrack: '原声音乐',
  artbook: '艺术设定集',
  cosmetic: '外观/皮肤',
  character: '角色包',
  map: '地图/关卡',
  bundle: '捆绑包',
  demo: '试玩版',
};

const TYPE_ICONS: Record<string, React.ReactNode> = {
  dlc: <Gamepad2 size={16} />,
  expansion: <Puzzle size={16} />,
  season_pass: <Ticket size={16} />,
  soundtrack: <Music size={16} />,
  artbook: <BookOpen size={16} />,
  cosmetic: <Shirt size={16} />,
  character: <Users size={16} />,
  map: <Map size={16} />,
  bundle: <Layers size={16} />,
  demo: <MonitorPlay size={16} />,
};

export const DLCPanel: React.FC<DLCPanelProps> = ({ baseGameAppId }) => {
  const { dlcs, isSyncing, syncSource, getDLCsByBaseGame, getDLCStats, toggleFavorite, toggleOwned } = useDLCStore();

  const stats = useMemo(
    () => (baseGameAppId ? getDLCStats(baseGameAppId) : null),
    [baseGameAppId, dlcs],
  );

  const items = useMemo(
    () => (baseGameAppId ? getDLCsByBaseGame(baseGameAppId) : []),
    [baseGameAppId, dlcs],
  );

  if (!baseGameAppId) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary, hsl(240 5% 65%))' }}>
        <Package size={48} style={{ margin: '0 auto 16px', opacity: 0.3 }} />
        <div style={{ fontSize: 16, marginBottom: 8 }}>选择一个游戏查看 DLC 信息</div>
        <div style={{ fontSize: 13, opacity: 0.7 }}>点击左侧游戏工坊中的任意游戏</div>
      </div>
    );
  }

  if (isSyncing && items.length === 0) {
    return (
      <div style={{ padding: 48, textAlign: 'center' }}>
        <div className="animate-spin" style={{ width: 32, height: 32, border: '3px solid var(--border-subtle)', borderTopColor: 'hsl(217 91% 60%)', borderRadius: '50%', margin: '0 auto 12px' }} />
        <div style={{ color: 'var(--text-secondary)' }}>正在获取 DLC 数据...</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 统计仪表盘 */}
      {stats && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: 10,
        }}>
          <StatCard icon={<Package size={18} />} label="DLC 总数" value={String(stats.total)} color="hsl(217 91% 60%)" />
          <StatCard icon={<Check size={18} />} label="已拥有" value={String(stats.owned)} color="hsl(142 71% 45%)" />
          <StatCard icon={<DollarSign size={18} />} label="总价值" value={`¥${stats.totalValue.toFixed(0)}`} color="hsl(25 95% 53%)" />
          <StatCard icon={<Star size={18} />} label="折扣中" value={String(stats.discountedCount)} color="hsl(0 84% 60%)" />
          <StatCard
            icon={<BarChart3 size={18} />}
            label="完成度"
            value={`${stats.completionPercent}%`}
            color="hsl(262 83% 58%)"
            extra={
              <div style={{ width: '100%', height: 3, background: 'var(--surface-tertiary, hsl(240 4% 13%))', borderRadius: 2, marginTop: 4 }}>
                <div style={{
                  width: `${stats.completionPercent}%`, height: '100%',
                  background: 'hsl(262 83% 58%)', borderRadius: 2,
                  transition: 'width 0.3s ease',
                }} />
              </div>
            }
          />
          {/* 按类型统计 */}
          {Object.entries(stats.byType).map(([type, count]) => (
            <StatCard
              key={type}
              icon={<span>{TYPE_ICONS[type] || <Box size={16} />}</span>}
              label={TYPE_LABELS[type] || type}
              value={String(count)}
              color="var(--text-secondary, hsl(240 5% 65%))"
            />
          ))}
        </div>
      )}

      {/* 数据来源提示 */}
      {syncSource && (
        <div style={{
          fontSize: 12, color: 'var(--text-tertiary, hsl(240 5% 45%))',
          textAlign: 'center', padding: '2px 0',
        }}>
          数据来源: {syncSource === 'augmented-steam' ? 'AugmentedSteam (无价格)' : 'Steam API'}
          {syncSource === 'augmented-steam' && stats && stats.totalValue === 0 && (
            <span style={{ color: 'hsl(25 95% 53%)', marginLeft: 8 }}>· 同步价格数据以查看完整信息</span>
          )}
        </div>
      )}

      {/* DLC 列表 */}
      {items.length > 0 ? (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: 12,
        }}>
          {items.map((dlc) => (
            <DLCCard
              key={dlc.appId}
              dlc={dlc}
              onToggleFavorite={() => toggleFavorite(dlc.appId)}
              onToggleOwned={() => toggleOwned(dlc.appId)}
            />
          ))}
        </div>
      ) : (
        <div style={{
          padding: 48, textAlign: 'center',
          color: 'var(--text-secondary)',
          background: 'var(--surface-primary, hsl(240 6% 7%))',
          borderRadius: 12,
        }}>
          <Package size={48} style={{ margin: '0 auto 16px', opacity: 0.3 }} />
          <div style={{ fontSize: 16, marginBottom: 8 }}>暂无 DLC 数据</div>
          <div style={{ fontSize: 13, opacity: 0.7 }}>该游戏可能没有 DLC，或数据尚未同步</div>
        </div>
      )}
    </div>
  );
};

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
  extra?: React.ReactNode;
}

const StatCard: React.FC<StatCardProps> = ({ icon, label, value, color, extra }) => (
  <div style={{
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    padding: 12,
    background: 'var(--surface-primary, hsl(240 6% 7%))',
    borderRadius: 10,
    border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
  }}>
    <div style={{ marginBottom: 4 }}>{icon}</div>
    <span style={{ fontSize: 11, color: 'var(--text-tertiary, hsl(240 5% 45%))', marginBottom: 2 }}>{label}</span>
    <span style={{ fontSize: 17, fontWeight: 700, color }}>{value}</span>
    {extra}
  </div>
);

interface DLCCardProps {
  dlc: DLCRecord;
  onToggleFavorite: () => void;
  onToggleOwned: () => void;
}

const DLCCard: React.FC<DLCCardProps> = ({ dlc, onToggleFavorite, onToggleOwned }) => {
  const hasDiscount = dlc.discountPercent > 0;
  const typeLabel = TYPE_LABELS[dlc.type] || 'DLC';
  // 年龄限制：>0 才显示
  const showAgeRating = dlc.requiredAge != null && dlc.requiredAge > 0;
  // 内容描述符备注
  const hasContentWarning = !!dlc.contentDescriptorNotes;
  // 开发商/发行商（去重合并展示）
  const creators = useMemo(() => {
    const set = new Set<string>();
    (dlc.developers || []).forEach((d) => set.add(d));
    (dlc.publishers || []).forEach((p) => set.add(p));
    return Array.from(set).slice(0, 2);
  }, [dlc.developers, dlc.publishers]);
  // 支持平台标签
  const platformLabels = useMemo(() => {
    if (!dlc.platforms) return [] as string[];
    const arr: string[] = [];
    if (dlc.platforms.windows) arr.push('Win');
    if (dlc.platforms.mac) arr.push('Mac');
    if (dlc.platforms.linux) arr.push('Linux');
    return arr;
  }, [dlc.platforms]);

  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column',
        background: 'var(--surface-primary, hsl(240 6% 7%))',
        borderRadius: 10,
        border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
        overflow: 'hidden',
        transition: 'transform 0.2s, box-shadow 0.2s',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.2)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.boxShadow = 'none';
      }}
    >
      {/* 图片区域 */}
      <div style={{ position: 'relative', height: 70, background: 'var(--surface-secondary, hsl(240 6% 10%))' }}>
        {dlc.headerImage ? (
          <img
            src={dlc.headerImage}
            alt={dlc.name}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        ) : (
          <div style={{
            width: '100%', height: '100%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 28,
          }}>
            {TYPE_ICONS[dlc.type] || <Box size={28} />}
          </div>
        )}

        {/* 类型标签 */}
        <span style={{
          position: 'absolute', top: 6, left: 6,
          padding: '2px 7px', borderRadius: 4, fontSize: 10, fontWeight: 600,
          background: 'rgba(0,0,0,0.65)', color: '#fff',
          backdropFilter: 'blur(4px)',
        }}>
          {typeLabel}
        </span>

        {/* 折扣标签 */}
        {hasDiscount && (
          <span style={{
            position: 'absolute', top: 6, right: 6,
            padding: '2px 6px', borderRadius: 4, fontSize: 11, fontWeight: 700,
            background: 'hsl(142 71% 45%)', color: '#fff',
          }}>
            -{dlc.discountPercent}%
          </span>
        )}

        {/* 拥有状态 */}
        {dlc.isOwned && (
          <span style={{
            position: 'absolute', bottom: 6, right: 6,
            padding: '2px 6px', borderRadius: 4, fontSize: 10, fontWeight: 600,
            background: 'hsl(142 71% 45%)', color: '#fff',
          }}>
            ✓ 已拥有
          </span>
        )}
      </div>

      {/* 内容区域 */}
      <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {dlc.name}
        </div>

        {/* 开发商/发行商 */}
        {creators.length > 0 && (
          <div style={{ fontSize: 10, color: 'var(--text-tertiary, hsl(240 5% 45%))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {creators.join(' · ')}
          </div>
        )}

        {/* 年龄限制 + 内容警示标签 */}
        {(showAgeRating || hasContentWarning) && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {showAgeRating && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 3,
                padding: '1px 5px', borderRadius: 3, fontSize: 10, fontWeight: 600,
                background: 'hsl(0 84% 60% / 0.15)', color: 'hsl(0 84% 65%)',
                border: '1px solid hsl(0 84% 60% / 0.3)',
              }}>
                <Shield size={10} /> {dlc.requiredAge}+
              </span>
            )}
            {hasContentWarning && (
              <span
                title={dlc.contentDescriptorNotes || ''}
                style={{
                  padding: '1px 5px', borderRadius: 3, fontSize: 10, fontWeight: 600,
                  background: 'hsl(25 95% 53% / 0.15)', color: 'hsl(25 95% 60%)',
                  border: '1px solid hsl(25 95% 53% / 0.3)',
                  maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}
              >
                ⚠ 内容警示
              </span>
            )}
          </div>
        )}

        {/* 类型标签 chips（genres） */}
        {dlc.genres && dlc.genres.length > 0 && (
          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
            {dlc.genres.slice(0, 3).map((g) => (
              <span key={g} style={{
                padding: '1px 5px', borderRadius: 3, fontSize: 10,
                background: 'var(--surface-tertiary, hsl(240 4% 13%))',
                color: 'var(--text-secondary, hsl(240 5% 65%))',
              }}>
                {g}
              </span>
            ))}
          </div>
        )}

        {/* 价格区域 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {dlc.currentPrice != null ? (
            <>
              {hasDiscount && dlc.originalPrice != null && (
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)', textDecoration: 'line-through' }}>
                  ¥{dlc.originalPrice.toFixed(2)}
                </span>
              )}
              <span style={{
                fontSize: 15, fontWeight: 700,
                color: hasDiscount ? 'hsl(142 71% 45%)' : 'var(--text-primary, hsl(0 0% 93%))',
              }}>
                ¥{dlc.currentPrice.toFixed(2)}
              </span>
            </>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--text-tertiary, hsl(240 5% 45%))' }}>价格未知</span>
          )}
          {platformLabels.length > 0 && (
            <span style={{ fontSize: 10, color: 'var(--text-tertiary, hsl(240 5% 45%))', marginLeft: 'auto' }}>
              {platformLabels.join(' / ')}
            </span>
          )}
        </div>

        {/* 操作按钮 */}
        <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleOwned(); }}
            style={{
              flex: 1, padding: '5px 10px', borderRadius: 6,
              border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
              background: dlc.isOwned ? 'hsl(142 71% 45%)' : 'var(--surface-secondary, hsl(240 6% 10%))',
              color: dlc.isOwned ? '#fff' : 'var(--text-primary)',
              fontSize: 11, fontWeight: 600, cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            {dlc.isOwned ? '✓ 已拥有' : '标记拥有'}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
            style={{
              padding: '5px 8px', borderRadius: 6,
              border: '1px solid var(--border-subtle, hsl(240 4% 16%))',
              background: dlc.isFavorite ? 'hsl(25 95% 53%)' : 'var(--surface-secondary, hsl(240 6% 10%))',
              color: dlc.isFavorite ? '#fff' : 'var(--text-primary)',
              fontSize: 13, cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            {dlc.isFavorite ? '★' : '☆'}
          </button>
        </div>
      </div>
    </div>
  );
};
