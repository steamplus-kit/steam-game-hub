/**
 * 功能门控组件
 *
 * 根据功能开关配置条件渲染子组件。
 * 支持单个功能、多个功能（AND/OR 逻辑）、以及 fallback 内容。
 *
 * @example
 * ```tsx
 * // 单个功能门控
 * <FeatureGate feature="card-farm">
 *   <CardFarmPanel />
 * </FeatureGate>
 *
 * // 多个功能（AND 逻辑 - 全部启用才显示）
 * <FeatureGate features={['achievement-analytics', 'achievement-compare']} mode="all">
 *   <AchievementDashboard />
 * </FeatureGate>
 *
 * // 多个功能（OR 逻辑 - 任一启用即显示）
 * <FeatureGate features={['market-trading', 'card-farm']} mode="any">
 *   <TradingPanel />
 * </FeatureGate>
 *
 * // 带 fallback
 * <FeatureGate feature="player-statistics" fallback={<UpgradePrompt />}>
 *   <PlayerStats />
 * </FeatureGate>
 * ```
 */

import type { ReactNode } from 'react';
import type { FeatureId } from '@steam/shared';
import { useFeatureFlag, useFeatureFlags } from '../store/featureFlagStore';

interface FeatureGateProps {
  /** 单个功能 ID */
  feature?: FeatureId;
  /** 多个功能 ID */
  features?: FeatureId[];
  /** 多功能模式：'all' = 全部启用, 'any' = 任一启用 (默认 'all') */
  mode?: 'all' | 'any';
  /** 功能未启用时显示的内容 */
  fallback?: ReactNode;
  /** 子组件 */
  children: ReactNode;
}

export function FeatureGate({
  feature,
  features,
  mode = 'all',
  fallback = null,
  children,
}: FeatureGateProps) {
  // 单功能模式
  if (feature) {
    const isEnabled = useFeatureFlag(feature);
    if (import.meta.env.DEV && !isEnabled) {
      console.debug(`[FeatureGate] Feature "${feature}" is disabled, rendering fallback`);
    }
    return isEnabled ? <>{children}</> : <>{fallback}</>;
  }

  // 多功能模式
  if (features && features.length > 0) {
    return (
      <MultiFeatureGate
        features={features}
        mode={mode}
        fallback={fallback}
      >
        {children}
      </MultiFeatureGate>
    );
  }

  // 未指定功能，默认显示
  return <>{children}</>;
}

/** 多功能门控内部组件 */
function MultiFeatureGate({
  features,
  mode,
  fallback,
  children,
}: {
  features: FeatureId[];
  mode: 'all' | 'any';
  fallback: ReactNode;
  children: ReactNode;
}) {
  const flags = useFeatureFlags(features);

  const isEnabled = mode === 'all'
    ? features.every((id) => flags[id])
    : features.some((id) => flags[id]);

  if (import.meta.env.DEV && !isEnabled) {
    console.debug(`[FeatureGate] Features [${features.join(', ')}] mode="${mode}" are disabled, rendering fallback`);
  }

  return isEnabled ? <>{children}</> : <>{fallback}</>;
}

/**
 * 功能门控 HOC（高阶组件）
 *
 * **注意**: 当前实现不转发 ref。如果被包裹组件需要 ref，请使用 `FeatureGate` 组件包裹代替。
 *
 * @example
 * ```tsx
 * const EnhancedPlayerStats = withFeatureFlag('player-statistics')(PlayerStats);
 * ```
 */
export function withFeatureFlag(featureId: FeatureId) {
  return function <T extends object>(Component: React.ComponentType<T>) {
    const FeatureGatedComponent = (props: T) => {
      const isEnabled = useFeatureFlag(featureId);
      if (!isEnabled) return null;
      return <Component {...props} />;
    };

    FeatureGatedComponent.displayName = `withFeatureFlag(${Component.displayName || Component.name || 'Component'})`;
    return FeatureGatedComponent;
  };
}
