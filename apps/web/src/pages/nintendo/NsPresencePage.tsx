/**
 * Nintendo Switch 状态页面
 *
 * 职责：展示 nintendo-kit sidecar 的实时 presence（当前游戏、主机型号、累计时长），
 * 以及 sidecar 自身的运行状态（版本、轮询间隔、钥匙中介、最近错误）。
 *
 * 关键约束：
 * - 数据全部来自 nintendo-kit sidecar，主应用不接触任何任天堂凭据。
 * - sidecar 不可用时展示明确的空状态指引（如何启动 sidecar），而不是假数据。
 */

import { RefreshCw, Server, Terminal, ShieldAlert, Gamepad2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { NsPresenceCard } from '@/components/nintendo/NsPresenceCard';
import { useNintendoPresence } from '@/hooks/useNintendoPresence';
import { NS_COLORS } from './constants';

/** 格式化时间戳为本地时间字符串 */
function formatTime(timestamp: number): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleString('zh-CN');
}

/** Nintendo Switch 状态页面 */
export default function NsPresencePage() {
  const { presence, health, isLoading, error, refresh } = useNintendoPresence();

  // sidecar 是否可用：能取到健康状态即视为可用
  const sidecarAvailable = health !== null;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      {/* 页头 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
            style={{
              background: `linear-gradient(135deg, ${NS_COLORS.primary}, ${NS_COLORS.secondary})`,
            }}
          >
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Nintendo Switch 状态</h1>
            <p className="text-sm text-muted-foreground">
              数据来自 nintendo-kit sidecar（本地只读接口），主应用不接触任天堂凭据
            </p>
          </div>
        </div>

        <Button onClick={() => void refresh()} disabled={isLoading} size="sm">
          <RefreshCw className={isLoading ? 'animate-spin' : undefined} />
          {isLoading ? '刷新中...' : '立即刷新'}
        </Button>
      </div>

      {/* sidecar 运行状态 */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="h-4 w-4" />
              nintendo-kit 状态
            </CardTitle>
            <Badge variant={sidecarAvailable ? 'success' : 'danger'}>
              {sidecarAvailable ? '运行中' : '未运行'}
            </Badge>
          </div>
          <CardDescription>
            {sidecarAvailable
              ? 'sidecar 正在本地轮询 NSO presence'
              : '无法连接本地 sidecar，请按下方指引启动'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {sidecarAvailable && health && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-foreground/[0.03] p-3">
                <p className="text-xs text-muted-foreground">版本</p>
                <p className="mt-1 font-mono text-sm text-foreground">{health.version || '未知'}</p>
              </div>
              <div className="rounded-lg bg-foreground/[0.03] p-3">
                <p className="text-xs text-muted-foreground">轮询间隔</p>
                <p className="mt-1 text-sm text-foreground">
                  {health.pollIntervalSeconds > 0 ? `${health.pollIntervalSeconds} 秒` : '未知'}
                </p>
              </div>
              <div className="rounded-lg bg-foreground/[0.03] p-3">
                <p className="text-xs text-muted-foreground">钥匙中介</p>
                <p className="mt-1 font-mono text-sm text-foreground">
                  {health.keyBroker || '未知'}
                </p>
              </div>
              <div className="rounded-lg bg-foreground/[0.03] p-3">
                <p className="text-xs text-muted-foreground">登录状态</p>
                <p className="mt-1 text-sm text-foreground">
                  {health.loggedIn ? '已登录' : '未登录'}
                </p>
              </div>
            </div>
          )}

          {sidecarAvailable && health?.lastError && (
            <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{health.lastError}</span>
            </div>
          )}

          {sidecarAvailable && health && health.lastPollAt > 0 && (
            <p className="text-xs text-muted-foreground">
              sidecar 最近轮询：{formatTime(health.lastPollAt)}
            </p>
          )}
        </CardContent>
      </Card>

      {/* presence 主卡片 */}
      {sidecarAvailable ? (
        <NsPresenceCard presence={presence} health={health} />
      ) : (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Terminal className="h-4 w-4" />
              nintendo-kit 未运行
            </CardTitle>
            <CardDescription>
              请先启动 nintendo-kit sidecar，本页面会在启动后自动获取 presence 数据。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border border-border bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">启动 sidecar</p>
              <code className="mt-1 block font-mono text-sm text-foreground">
                node nintendo-kit/dist/cli.js start
              </code>
            </div>
            <p className="text-xs text-muted-foreground">
              启动后请在「Nintendo 设置」页完成小号登录，再返回本页查看状态。
            </p>
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{error}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
