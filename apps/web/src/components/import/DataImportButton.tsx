/**
 * 数据导入按钮组件
 *
 * 根据 type 显示不同的图标和文本，点击后打开 UnifiedImportModal。
 * 支持自定义按钮变体和尺寸，并在导入完成后提供状态反馈。
 */

import { useState, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import {
  Gamepad2,
  Receipt,
  KeyRound,
  User,
  Award,
  Database,
  Download,
} from 'lucide-react';
import { UnifiedImportModal } from './UnifiedImportModal';
import type { ImportResult } from '@/services/data-parser';

// ═══════════════════════════════════════════════════════
// 类型定义
// ═══════════════════════════════════════════════════════

export type ImportDataType =
  | 'games'
  | 'transactions'
  | 'licenses'
  | 'player'
  | 'badges'
  | 'all';

export interface DataImportButtonProps {
  /** 导入数据类型 */
  type: ImportDataType;
  /** 按钮变体 */
  variant?: 'default' | 'outline' | 'ghost';
  /** 按钮尺寸 */
  size?: 'sm' | 'md' | 'lg';
  /** 导入完成回调 */
  onImportComplete?: (result: ImportResult) => void;
}

// ═══════════════════════════════════════════════════════
// 类型配置
// ═══════════════════════════════════════════════════════

interface TypeConfig {
  icon: React.ReactNode;
  label: string;
}

const TYPE_CONFIG: Record<ImportDataType, TypeConfig> = {
  games: {
    icon: <Gamepad2 className="h-4 w-4" />,
    label: '导入游戏',
  },
  transactions: {
    icon: <Receipt className="h-4 w-4" />,
    label: '导入消费记录',
  },
  licenses: {
    icon: <KeyRound className="h-4 w-4" />,
    label: '导入许可',
  },
  player: {
    icon: <User className="h-4 w-4" />,
    label: '导入玩家数据',
  },
  badges: {
    icon: <Award className="h-4 w-4" />,
    label: '导入徽章',
  },
  all: {
    icon: <Database className="h-4 w-4" />,
    label: '数据导入',
  },
};

// ═══════════════════════════════════════════════════════
// 组件
// ═══════════════════════════════════════════════════════

export function DataImportButton({
  type,
  variant = 'outline',
  size = 'sm',
  onImportComplete,
}: DataImportButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);

  const config = TYPE_CONFIG[type];

  const handleImportComplete = useCallback(
    (result: ImportResult) => {
      setLastResult(result);
      onImportComplete?.(result);

      // 导入成功后 3 秒清除状态反馈
      if (result.success) {
        setTimeout(() => setLastResult(null), 3000);
      }
    },
    [onImportComplete],
  );

  // 映射 size prop 到 Button 组件支持的 size
  const buttonSize = size === 'md' ? 'default' : size;

  return (
    <>
      <Button
        variant={variant}
        size={buttonSize}
        onClick={() => setModalOpen(true)}
        className="gap-1.5"
      >
        {lastResult?.success ? (
          <Download className="h-4 w-4 text-emerald-400" />
        ) : (
          config.icon
        )}
        <span>{config.label}</span>
        {lastResult?.success && (
          <span className="text-xs text-emerald-400 ml-1">
            +{lastResult.count}
          </span>
        )}
      </Button>

      <UnifiedImportModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onImportComplete={handleImportComplete}
      />
    </>
  );
}
