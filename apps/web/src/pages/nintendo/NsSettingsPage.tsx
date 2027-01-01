/**
 * Nintendo 设置页面
 *
 * 职责：展示 nintendo-kit sidecar 的连接状态，讲解如何接入（准备小号 → 启动 sidecar
 * → 登录小号 → 检测连接），并给出凭据安全提示。
 *
 * 关键约束：
 * - 主应用**不接触任何任天堂凭据**：NA session_token 只存在于 sidecar 本机目录；
 *   仅 NA id_token 会经过钥匙中介（默认 imink）。
 * - 「检测连接」必须在 sidecar 真正可用（health.ok）后才注册平台用户，
 *   避免 sidecar 没起来时留下「已接入」的假象。
 */

import { useCallback, useState } from 'react';
import {
  Settings,
  Server,
  ShieldCheck,
  Plug,
  CheckCircle2,
  XCircle,
  Terminal,
  KeyRound,
  LoaderCircle,
  Info,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useNintendoPresence } from '@/hooks/useNintendoPresence';
import { useNintendoStore } from '@/store/nintendoStore';
import { ensureNintendoPlatformUser, hasNintendoPlatformUser } from '@/services/nintendo';
import { NS_COLORS } from './constants';

/** 接入步骤 */
const SETUP_STEPS: { title: string; description: string; command?: string }[] = [
  {
    title: '准备一个任天堂小号',
    description:
      '小号需与主号互为好友；小号要绑过主机并打开过一次 eShop。不需要 NSO 会员——查询好友 presence 走的是好友关系，不是会员权益。',
  },
  {
    title: '启动 sidecar',
    description: '在项目根目录启动 nintendo-kit，它会在本机监听 127.0.0.1:4871。',
    command: 'node nintendo-kit/dist/cli.js start',
  },
  {
    title: '登录小号',
    description:
      '按提示在浏览器完成小号登录。NA session_token 会保存在 sidecar 的本机目录里，主应用读不到。',
    command: 'node nintendo-kit/dist/cli.js login',
  },
  {
    title: '回到本页点「检测连接」',
    description: '检测通过后，本应用会拉取 presence 并在状态页展示当前游戏。',
  },
];

/** Nintendo 设置页面 */
export default function NsSettingsPage() {
  const { presence, health, isLoading, error, refresh } = useNintendoPresence();
  // 检测结果：null 表示尚未检测；true/false 表示本次检测的结论
  const [detectResult, setDetectResult] = useState<boolean | null>(null);
  const [detecting, setDetecting] = useState(false);

  const sidecarAvailable = health !== null;
  const connected = detectResult ?? hasNintendoPlatformUser();

  /** 检测连接：先刷新 sidecar 状态，通过后再注册平台用户 */
  const handleDetect = useCallback(async () => {
    setDetecting(true);
    try {
      await refresh();
      // refresh 内部已经写过 store，这里直接读最新的健康信息（避免闭包读到旧值）
      const currentHealth = useNintendoStore.getState().health;
      if (currentHealth?.ok) {
        const ok = await ensureNintendoPlatformUser(presence?.friendName || 'Nintendo Switch');
        setDetectResult(ok);
      } else {
        setDetectResult(false);
      }
    } finally {
      setDetecting(false);
    }
  }, [refresh, presence?.friendName]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      {/* 页头 */}
      <div className="flex items-center gap-3">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
          style={{
            background: `linear-gradient(135deg, ${NS_COLORS.primary}, ${NS_COLORS.secondary})`,
          }}
        >
          <Settings className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Nintendo 设置</h1>
          <p className="text-sm text-muted-foreground">
            管理 nintendo-kit sidecar 的连接与账号接入状态
          </p>
        </div>
      </div>

      {/* sidecar 连接状态 */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="h-4 w-4" />
              sidecar 连接状态
            </CardTitle>
            <Badge variant={sidecarAvailable ? 'success' : 'danger'}>
              {sidecarAvailable ? '已连接' : '未连接'}
            </Badge>
          </div>
          <CardDescription>
            sidecar 在本机运行，负责采集 NSO presence；本应用只通过只读 HTTP 接口取数。
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">健康状态</p>
              <p className="mt-1 text-sm text-foreground">
                {sidecarAvailable ? (health?.ok ? '正常' : '异常') : '未知'}
              </p>
            </div>
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">账号登录</p>
              <p className="mt-1 text-sm text-foreground">
                {sidecarAvailable ? (health?.loggedIn ? '已登录' : '未登录') : '未知'}
              </p>
            </div>
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">版本</p>
              <p className="mt-1 font-mono text-sm text-foreground">{health?.version || '未知'}</p>
            </div>
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">钥匙中介</p>
              <p className="mt-1 font-mono text-sm text-foreground">
                {health?.keyBroker || '未知'}
              </p>
            </div>
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">轮询间隔</p>
              <p className="mt-1 text-sm text-foreground">
                {health && health.pollIntervalSeconds > 0
                  ? `${health.pollIntervalSeconds} 秒`
                  : '未知'}
              </p>
            </div>
          </div>

          {/* 检测连接 */}
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button onClick={() => void handleDetect()} disabled={detecting || isLoading} size="sm">
              {detecting ? <LoaderCircle className="animate-spin" /> : <Plug className="h-4 w-4" />}
              {detecting ? '检测中...' : '检测连接'}
            </Button>

            {connected !== null && (
              <span className="inline-flex items-center gap-1.5 text-sm">
                {connected ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-success" />
                    <span className="text-success">已接入</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 text-danger" />
                    <span className="text-danger">未接入</span>
                  </>
                )}
              </span>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{error}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 如何接入 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="h-4 w-4" />
            如何接入
          </CardTitle>
          <CardDescription>按顺序完成下面四步，然后回到本页点「检测连接」。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {SETUP_STEPS.map((step, index) => (
            <div key={step.title} className="flex gap-3">
              <div
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                style={{ backgroundColor: NS_COLORS.primary }}
              >
                {index + 1}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">{step.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
                {step.command && (
                  <code className="mt-2 block rounded-md border border-border bg-foreground/[0.03] px-3 py-2 font-mono text-xs text-foreground">
                    {step.command}
                  </code>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 安全提示 */}
      <Card className="border-warning/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4" style={{ color: NS_COLORS.warning }} />
            凭据安全提示
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start gap-2 text-sm text-foreground">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span>
              NA session_token <strong>只保存在 sidecar 的本机目录</strong>，主应用不会读取、
              不会存储、也不会上传任何任天堂凭据。
            </span>
          </div>
          <div className="flex items-start gap-2 text-sm text-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span>
              但 NA id_token 会经过<strong>钥匙中介</strong>生成（默认 imink，也可用 flapg），
              这是任天堂 f 生成流程的必经环节。当前使用的中介：
              <code className="mx-1 font-mono">{health?.keyBroker || '未知'}</code>
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            建议只在自有账号、离线环境使用；主应用侧仅保留 presence 与健康状态等只读数据。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
