import { useMemo, useState, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { Badge } from '../ui/badge';
import { usePriceAlertStore } from '../../store/priceAlertStore';
import type { PriceAlertRecord } from '../../db/types';
import {
  Bell,
  Plus,
  Trash2,
  ToggleLeft,
  ToggleRight,
  AlertTriangle,
  Check,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface PriceAlertPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ALERT_TYPE_LABELS: Record<PriceAlertRecord['alertType'], string> = {
  below_target: '低于目标价',
  historical_low: '史低价格',
  any_discount: '任意折扣',
};

const ALERT_TYPE_BADGE_VARIANTS: Record<PriceAlertRecord['alertType'], 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'danger'> = {
  below_target: 'warning',
  historical_low: 'success',
  any_discount: 'secondary',
};

export function PriceAlertPanel({ open, onOpenChange }: PriceAlertPanelProps) {
  const { priceAlerts, addAlert, removeAlert, toggleAlert } = usePriceAlertStore();

  const [newAppId, setNewAppId] = useState('');
  const [newTargetPrice, setNewTargetPrice] = useState('');
  const [newAlertType, setNewAlertType] = useState<PriceAlertRecord['alertType']>('below_target');
  const [addError, setAddError] = useState<string | null>(null);

  const activeAlerts = useMemo(
    () => priceAlerts.filter((a) => !a.triggered).sort((a, b) => b.updatedAt - a.updatedAt),
    [priceAlerts],
  );

  const triggeredAlerts = useMemo(
    () => priceAlerts.filter((a) => a.triggered).sort((a, b) => (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0)),
    [priceAlerts],
  );

  const handleAddAlert = useCallback(async () => {
    setAddError(null);
    const appId = Number(newAppId.trim());
    const targetPrice = Number(newTargetPrice.trim());

    if (!appId || appId <= 0) {
      setAddError('请输入有效的 AppID');
      return;
    }
    if (Number.isNaN(targetPrice) || targetPrice < 0) {
      setAddError('请输入有效的目标价格');
      return;
    }

    const exists = priceAlerts.some((a) => a.appId === appId && a.alertType === newAlertType && !a.triggered);
    if (exists) {
      setAddError('该游戏已存在同类型的活跃提醒');
      return;
    }

    await addAlert({
      appId,
      targetPrice,
      alertType: newAlertType,
      enabled: true,
      triggered: false,
      triggeredAt: null,
    });

    setNewAppId('');
    setNewTargetPrice('');
    setNewAlertType('below_target');
  }, [newAppId, newTargetPrice, newAlertType, priceAlerts, addAlert]);

  const handleRemove = useCallback(
    async (id: number) => {
      await removeAlert(id);
    },
    [removeAlert],
  );

  const handleToggle = useCallback(
    async (id: number) => {
      await toggleAlert(id);
    },
    [toggleAlert],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] w-full max-w-lg overflow-hidden p-0">
        <DialogHeader className="px-6 pt-6 pb-2">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Bell className="h-5 w-5 text-primary" />
            价格提醒
          </DialogTitle>
          <DialogDescription>管理游戏价格提醒，当条件满足时会自动触发。</DialogDescription>
        </DialogHeader>

        <div className="px-6 pb-2">
          {/* Add Alert Form */}
          <div className="rounded-xl border border-border bg-muted/50 p-4">
            <h4 className="mb-3 text-sm font-semibold text-foreground">添加新提醒</h4>
            <div className="flex flex-col gap-3">
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder="AppID"
                  value={newAppId}
                  onChange={(e) => setNewAppId(e.target.value)}
                  className="h-9 w-28 flex-shrink-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/50"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="目标价格 (CNY)"
                  value={newTargetPrice}
                  onChange={(e) => setNewTargetPrice(e.target.value)}
                  className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/50"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={newAlertType}
                  onChange={(e) => setNewAlertType(e.target.value as PriceAlertRecord['alertType'])}
                  className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/50"
                >
                  <option value="below_target">低于目标价</option>
                  <option value="historical_low">达到史低价</option>
                  <option value="any_discount">任意折扣</option>
                </select>
                <Button
                  size="sm"
                  onClick={handleAddAlert}
                  className="h-9 gap-1 px-4"
                >
                  <Plus className="h-4 w-4" />
                  添加
                </Button>
              </div>
              {addError && (
                <div className="flex items-center gap-1.5 text-xs text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                  {addError}
                </div>
              )}
            </div>
          </div>
        </div>

        <Tabs defaultValue="active" className="flex flex-col overflow-hidden">
          <div className="px-6">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="active">
                活跃提醒
                {activeAlerts.length > 0 && (
                  <span className="ml-1.5 inline-flex h-5 min-w-[18px] items-center justify-center rounded-full bg-primary/20 px-1 text-[10px] font-bold text-primary">
                    {activeAlerts.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="triggered">
                已触发
                {triggeredAlerts.length > 0 && (
                  <span className="ml-1.5 inline-flex h-5 min-w-[18px] items-center justify-center rounded-full bg-success/20 px-1 text-[10px] font-bold text-success">
                    {triggeredAlerts.length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="active" className="mt-0 flex-1 overflow-hidden px-6 pb-6 pt-3">
            <AlertList
              alerts={activeAlerts}
              onToggle={handleToggle}
              onRemove={handleRemove}
              emptyText="暂无活跃提醒，请在上方添加。"
              isTriggered={false}
            />
          </TabsContent>

          <TabsContent value="triggered" className="mt-0 flex-1 overflow-hidden px-6 pb-6 pt-3">
            <AlertList
              alerts={triggeredAlerts}
              onToggle={handleToggle}
              onRemove={handleRemove}
              emptyText="暂无已触发的提醒。"
              isTriggered
            />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Sub-components ─── */

interface AlertListProps {
  alerts: PriceAlertRecord[];
  onToggle: (id: number) => void;
  onRemove: (id: number) => void;
  emptyText: string;
  isTriggered: boolean;
}

function AlertList({ alerts, onToggle, onRemove, emptyText, isTriggered }: AlertListProps) {
  if (alerts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
        <Bell className="mb-2 h-8 w-8 opacity-30" />
        <p className="text-sm">{emptyText}</p>
      </div>
    );
  }

  return (
    <ScrollArea className="max-h-[320px] pr-2">
      <div className="flex flex-col gap-2">
        {alerts.map((alert) => (
          <AlertItem
            key={alert.id}
            alert={alert}
            onToggle={onToggle}
            onRemove={onRemove}
            isTriggered={isTriggered}
          />
        ))}
      </div>
    </ScrollArea>
  );
}

interface AlertItemProps {
  alert: PriceAlertRecord;
  onToggle: (id: number) => void;
  onRemove: (id: number) => void;
  isTriggered: boolean;
}

function AlertItem({ alert, onToggle, onRemove, isTriggered }: AlertItemProps) {
  return (
    <div
      className={cn(
        'group flex items-center gap-3 rounded-xl border p-3 transition-colors',
        isTriggered
          ? 'border-success/20 bg-success/5'
          : alert.enabled
            ? 'border-border bg-card'
            : 'border-border/50 bg-muted/30 opacity-70',
      )}
    >
      {/* Status indicator */}
      <div className="flex-shrink-0">
        {isTriggered ? (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-success/20">
            <Check className="h-4 w-4 text-success" />
          </div>
        ) : alert.enabled ? (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
            <Bell className="h-4 w-4 text-primary" />
          </div>
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
            <Bell className="h-4 w-4 text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">AppID: {alert.appId}</span>
          <Badge variant={ALERT_TYPE_BADGE_VARIANTS[alert.alertType]} className="text-[10px]">
            {ALERT_TYPE_LABELS[alert.alertType]}
          </Badge>
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          <span>目标价: ¥{alert.targetPrice.toFixed(2)}</span>
          {isTriggered && alert.triggeredAt && (
            <span className="text-success">
              触发于 {new Date(alert.triggeredAt).toLocaleDateString('zh-CN')}
            </span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-shrink-0 items-center gap-1">
        {!isTriggered && (
          <button
            type="button"
            onClick={() => alert.id !== undefined && onToggle(alert.id!)}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            aria-label={alert.enabled ? '关闭提醒' : '开启提醒'}
            title={alert.enabled ? '关闭提醒' : '开启提醒'}
          >
            {alert.enabled ? (
              <ToggleRight className="h-5 w-5 text-success" />
            ) : (
              <ToggleLeft className="h-5 w-5 text-muted-foreground" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => alert.id !== undefined && onRemove(alert.id!)}
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-400"
          aria-label="删除提醒"
          title="删除提醒"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
