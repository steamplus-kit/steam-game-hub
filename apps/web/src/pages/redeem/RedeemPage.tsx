/**
 * Steam CDKey 激活页面（适配 steam-game-hub Tailwind 风格）
 *
 * 提供批量激活能力，使用项目统一的 Radix/Tailwind UI 体系。
 *
 * 关键点：
 * 1. Steam 官方没有提供激活 CDKey 的 Web API，只能模拟
 *    https://store.steampowered.com/account/ajaxregisterkey/
 *    需要 sessionid + steamLoginSecure Cookie。
 * 2. 浏览器 CORS 限制：必须通过 Vite 代理（/api/steamstore）或
 *    Tauri Rust 后端转发。
 * 3. 桌面端（Tauri）天然无 CORS，可直接 fetch。
 * 4. 单窗口并发 9 个、间隔 20s，参考 Steam 风控。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Key,
  Copy,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  Zap,
  Trash2,
  Settings,
  ShieldAlert,
  ExternalLink,
  Download,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal } from '@/components/animations';
import { isTauri } from '@/lib/tauri';
import {
  extractKeys,
  getStoredSessionId,
  getStoredSteamCookie,
  saveSessionId,
  saveSteamCookie,
  applySteamCookie,
  createBatchRedeemer,
  activateKey,
  type RedeemResult,
} from '@/services/steamRedeem';

export default function RedeemPage() {
  // === 会话凭据 ===
  const [sessionId, setSessionId] = useState<string>(() => getStoredSessionId());
  const [steamCookie, setSteamCookie] = useState<string>(() => getStoredSteamCookie());
  const [showConfig, setShowConfig] = useState(false);

  // === 批量输入 ===
  const [keyInput, setKeyInput] = useState('');
  const [parsedKeys, setParsedKeys] = useState<string[]>([]);
  const [isActivating, setIsActivating] = useState(false);
  const [activateDone, setActivateDone] = useState(false);

  // === 结果追踪 ===
  const [results, setResults] = useState<Map<string, RedeemResult>>(new Map());
  const [resultOrder, setResultOrder] = useState<string[]>([]);
  const cancelRef = useRef<(() => void) | null>(null);

  // 初始化时若存在 cookie 则应用
  useEffect(() => {
    if (steamCookie) applySteamCookie(steamCookie);
  }, [steamCookie]);

  // === 解析 Key ===
  const handleParseKeys = useCallback(() => {
    const keys = extractKeys(keyInput);
    setParsedKeys(keys);
  }, [keyInput]);

  // === 粘贴 ===
  const handlePaste = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      setKeyInput(text);
      setParsedKeys(extractKeys(text));
    } catch {
      /* 剪贴板读取被拒绝 */
    }
  }, []);

  // === 清空 ===
  const handleClear = useCallback(() => {
    if (isActivating) return;
    setKeyInput('');
    setParsedKeys([]);
    setResults(new Map());
    setResultOrder([]);
    setActivateDone(false);
  }, [isActivating]);

  // === 保存配置 ===
  const handleSaveConfig = useCallback(() => {
    saveSessionId(sessionId);
    saveSteamCookie(steamCookie);
    if (steamCookie) applySteamCookie(steamCookie);
  }, [sessionId, steamCookie]);

  // === 单个测试 ===
  const handleTestSingle = useCallback(async () => {
    if (!sessionId) {
      window.alert('请先在设置中填写 sessionid');
      return;
    }
    const keys = extractKeys(keyInput);
    if (keys.length === 0) {
      window.alert('未识别到任何 CDKey');
      return;
    }
    const testKey = keys[0];
    setIsActivating(true);
    setParsedKeys([testKey]);
    setResults(new Map());
    setResultOrder([]);
    setActivateDone(false);

    const result = await activateKey(testKey, sessionId, steamCookie);
    result.index = 0;
    const map = new Map<string, RedeemResult>();
    map.set(testKey, result);
    setResults(map);
    setResultOrder([testKey]);
    setIsActivating(false);
    setActivateDone(true);
  }, [sessionId, steamCookie, keyInput]);

  // === 批量激活 ===
  const handleBatchActivate = useCallback(() => {
    const keys = extractKeys(keyInput);
    if (keys.length === 0) {
      window.alert('请先粘贴 CDKey');
      return;
    }
    if (!sessionId) {
      window.alert('请先配置 sessionid');
      return;
    }

    setParsedKeys(keys);
    setIsActivating(true);
    setActivateDone(false);

    const initial = new Map<string, RedeemResult>();
    const order: string[] = [];
    keys.forEach((k, i) => {
      initial.set(k, {
        key: k,
        status: i < 9 ? 'redeeming' : 'waiting',
        detail: i < 9 ? '激活中' : '等待中',
        reasonKey: '',
        subId: 0,
        subName: '',
        index: i,
      });
      order.push(k);
    });
    setResults(initial);
    setResultOrder(order);

    const cancel = createBatchRedeemer(
      keys,
      sessionId,
      steamCookie,
      (r) => {
        setResults((prev) => {
          const next = new Map(prev);
          next.set(r.key, r);
          return next;
        });
      },
      () => {
        setIsActivating(false);
        setActivateDone(true);
      },
    );
    cancelRef.current = cancel;
  }, [keyInput, sessionId, steamCookie]);

  // === 取消 ===
  const handleCancel = useCallback(() => {
    cancelRef.current?.();
    setIsActivating(false);
  }, []);

  // === 复制失败 Key ===
  const handleCopyFailed = useCallback(() => {
    const failed = resultOrder.filter((k) => results.get(k)?.status === 'fail');
    if (failed.length === 0) return;
    navigator.clipboard.writeText(failed.join('\n')).catch(() => {
      /* noop */
    });
  }, [results, resultOrder]);

  // === 复制 Sub ID ===
  const handleCopySub = useCallback(() => {
    const lines = resultOrder
      .filter((k) => results.get(k)?.status === 'success')
      .map((k) => {
        const r = results.get(k)!;
        return r.subId ? `${r.subId}\t${r.subName || ''}` : '';
      })
      .filter(Boolean);
    if (lines.length === 0) return;
    navigator.clipboard.writeText(lines.join('\n')).catch(() => {
      /* noop */
    });
  }, [results, resultOrder]);

  // === 导出结果（CSV） ===
  const handleExport = useCallback(() => {
    const rows = [
      ['#', 'CDKey', '状态', '原因', 'SubId', 'SubName'].join(','),
      ...resultOrder.map((k, idx) => {
        const r = results.get(k);
        if (!r) return '';
        return [
          idx + 1,
          k,
          r.status,
          r.reasonKey || r.detail,
          r.subId || '',
          `"${(r.subName || '').replace(/"/g, '""')}"`,
        ].join(',');
      }),
    ].filter(Boolean);

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `steam-redeem-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [results, resultOrder]);

  const successCount = resultOrder.filter((k) => results.get(k)?.status === 'success').length;
  const failCount = resultOrder.filter((k) => results.get(k)?.status === 'fail').length;
  const desktop = isTauri();

  return (
    <div className="space-y-6">
      <ScrollReveal>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 shadow-lg shadow-amber-500/20">
            <Key size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">游戏激活</h1>
            <p className="text-sm text-muted-foreground">
              批量激活 Steam 零售 CDKey（需登录态 + sessionid）
            </p>
          </div>
        </div>
      </ScrollReveal>

      {/* 桌面端 / 浏览器端提示 */}
      <ScrollReveal delay={0.05}>
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4">
          <ShieldAlert size={18} className="mt-0.5 flex-shrink-0 text-amber-400" />
          <div className="text-sm leading-relaxed text-amber-100/85">
            <p>
              Steam 官方未提供激活 CDKey 的公开 API，本工具通过模拟
              <code className="mx-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[12px]">store.steampowered.com/account/ajaxregisterkey/</code>
              端点实现。
            </p>
            <p className="mt-1 text-amber-200/70">
              {desktop
                ? '当前为 Tauri 桌面端，可直连 Steam，无 CORS 限制。'
                : '当前为浏览器形态，依赖 Vite 代理 /api/steamstore 转发；请勿在生产环境公开部署。'}
              出于 Steam 风控，建议单窗口最大并发 9、间隔 20s。
            </p>
          </div>
        </div>
      </ScrollReveal>

      {/* 会话配置 */}
      <ScrollReveal delay={0.1}>
        <Card>
          <CardContent className="p-5">
            <button
              type="button"
              onClick={() => setShowConfig((s) => !s)}
              className="flex w-full items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <Settings size={16} className="text-muted-foreground" />
                <span className="text-sm font-semibold">会话凭据</span>
                <span className="text-xs text-muted-foreground">
                  sessionid · steamLoginSecure
                </span>
              </div>
              {showConfig ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {!showConfig && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>
                  sessionid：
                  {sessionId ? (
                    <code className="ml-1 rounded bg-white/5 px-1.5 py-0.5 text-foreground">
                      {sessionId.slice(0, 8)}…
                    </code>
                  ) : (
                    <span className="ml-1 text-rose-400">未设置</span>
                  )}
                </span>
                <span>·</span>
                <span>
                  Cookie：
                  {steamCookie ? (
                    <span className="ml-1 text-emerald-400">已配置</span>
                  ) : (
                    <span className="ml-1 text-rose-400">未设置</span>
                  )}
                </span>
              </div>
            )}

            {showConfig && (
              <div className="mt-4 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Steam sessionid（g_sessionID）
                  </label>
                  <input
                    type="text"
                    value={sessionId}
                    onChange={(e) => setSessionId(e.target.value)}
                    placeholder="从浏览器控制台 window.g_sessionID 复制"
                    className="w-full rounded-lg border border-border bg-white/[0.04] px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    steamLoginSecure Cookie
                  </label>
                  <input
                    type="password"
                    value={steamCookie}
                    onChange={(e) => setSteamCookie(e.target.value)}
                    placeholder="从浏览器 DevTools 复制 steamLoginSecure 的 value"
                    className="w-full rounded-lg border border-border bg-white/[0.04] px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="accent" size="sm" onClick={handleSaveConfig}>
                    保存配置
                  </Button>
                  <a
                    href="https://store.steampowered.com/account/registerkey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    打开 Steam 激活页 <ExternalLink size={12} />
                  </a>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  凭据仅保存在浏览器 localStorage / Tauri Store，不会上传服务器。
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* Key 输入区 */}
      <ScrollReveal delay={0.15}>
        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap size={16} className="text-amber-400" />
                <span className="text-sm font-semibold">CDKey 批量输入</span>
                {parsedKeys.length > 0 && (
                  <Badge variant="default">共 {parsedKeys.length} 个</Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={handlePaste} disabled={isActivating}>
                  <Copy size={14} />
                  粘贴
                </Button>
                <Button variant="ghost" size="sm" onClick={handleClear} disabled={isActivating}>
                  <Trash2 size={14} />
                  清空
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleParseKeys}
                  disabled={isActivating || !keyInput.trim()}
                >
                  解析
                </Button>
              </div>
            </div>

            <textarea
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              rows={5}
              disabled={isActivating}
              placeholder={'每行一个 CDKey，或用空格/逗号分隔，格式：XXXXX-XXXXX-XXXXX'}
              className="w-full resize-y rounded-lg border border-border bg-white/[0.04] px-3 py-2 font-mono text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
            />

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                variant="accent"
                size="lg"
                onClick={handleBatchActivate}
                disabled={isActivating || parsedKeys.length === 0 || !sessionId}
              >
                {isActivating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    激活中…
                  </>
                ) : (
                  <>
                    <Zap size={16} />
                    批量激活
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={handleTestSingle}
                disabled={isActivating || parsedKeys.length === 0 || !sessionId}
              >
                <Key size={16} />
                测试单个
              </Button>
              {isActivating && (
                <Button variant="destructive" size="lg" onClick={handleCancel}>
                  取消等待
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </ScrollReveal>

      {/* 结果表 */}
      {(resultOrder.length > 0 || activateDone) && (
        <ScrollReveal delay={0.2}>
          <Card>
            <CardContent className="p-0">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">激活结果</span>
                  {activateDone ? (
                    <Badge variant={failCount > 0 ? 'danger' : 'success'}>
                      共 {resultOrder.length} · 成功 {successCount} · 失败 {failCount}
                    </Badge>
                  ) : (
                    <Badge variant="warning">进行中 {successCount + failCount}/{resultOrder.length}</Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCopyFailed}
                    disabled={failCount === 0}
                  >
                    <Copy size={14} /> 复制失败 Key
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCopySub}
                    disabled={successCount === 0}
                  >
                    <Copy size={14} /> 复制 Sub
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleExport}>
                    <Download size={14} /> 导出 CSV
                  </Button>
                </div>
              </div>

              <div className="max-h-[480px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card/95 backdrop-blur">
                    <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">CDKey</th>
                      <th className="px-4 py-2 font-medium">状态</th>
                      <th className="px-4 py-2 font-medium">详情</th>
                      <th className="px-4 py-2 font-medium">Sub</th>
                      <th className="px-4 py-2 font-medium">项目</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultOrder.map((k, idx) => {
                      const r = results.get(k);
                      if (!r) return null;
                      return (
                        <tr
                          key={k}
                          className={cn(
                            'border-t border-border/50 transition-colors',
                            r.status === 'success' && 'bg-emerald-500/[0.06] hover:bg-emerald-500/[0.10]',
                            r.status === 'fail' && 'bg-rose-500/[0.06] hover:bg-rose-500/[0.10]',
                          )}
                        >
                          <td className="px-4 py-2 text-muted-foreground">{idx + 1}</td>
                          <td className="px-4 py-2 font-mono text-[12px] text-primary">
                            {k}
                          </td>
                          <td className="px-4 py-2">
                            <StatusTag status={r.status} />
                          </td>
                          <td
                            className={cn(
                              'px-4 py-2',
                              r.status === 'fail' ? 'text-rose-300' : 'text-foreground/80',
                            )}
                          >
                            {r.detail}
                          </td>
                          <td className="px-4 py-2">
                            {r.subId ? (
                              <a
                                href={`https://steamdb.info/sub/${r.subId}/`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-[12px] text-primary hover:underline"
                              >
                                {r.subId}
                              </a>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="max-w-[200px] truncate px-4 py-2 text-muted-foreground">
                            {r.subName || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </ScrollReveal>
      )}

      {/* 使用说明 */}
      <ScrollReveal delay={0.25}>
        <Card>
          <CardContent className="p-5 text-sm leading-relaxed text-muted-foreground">
            <h3 className="mb-2 text-sm font-semibold text-foreground">使用说明</h3>
            <ol className="list-decimal space-y-1 pl-5">
              <li>登录 <a className="text-primary hover:underline" href="https://store.steampowered.com/account/registerkey" target="_blank" rel="noopener noreferrer">store.steampowered.com/account/registerkey</a>。</li>
              <li>浏览器 DevTools → 控制台执行 <code className="rounded bg-white/5 px-1 text-foreground">window.g_sessionID</code> 取得 sessionid。</li>
              <li>Application → Cookies → https://store.steampowered.com 复制 <code className="rounded bg-white/5 px-1 text-foreground">steamLoginSecure</code> 的值。</li>
              <li>将二者填入上方「会话凭据」并保存。</li>
              <li>粘贴 CDKey（每行一个），点击「解析」→「批量激活」。</li>
            </ol>
            <p className="mt-3 text-rose-300/85">
              注意：本工具仅供个人学习与已有合法 CDKey 的激活辅助，请勿用于违规批量领号、撞号或商业转售。
            </p>
          </CardContent>
        </Card>
      </ScrollReveal>
    </div>
  );
}

function StatusTag({ status }: { status: RedeemResult['status'] }) {
  switch (status) {
    case 'success':
      return (
        <Badge variant="success" className="gap-1">
          <CheckCircle2 size={12} /> 成功
        </Badge>
      );
    case 'fail':
      return (
        <Badge variant="danger" className="gap-1">
          <XCircle size={12} /> 失败
        </Badge>
      );
    case 'redeeming':
      return (
        <Badge variant="warning" className="gap-1">
          <Loader2 size={12} className="animate-spin" /> 激活中
        </Badge>
      );
    case 'waiting':
      return (
        <Badge variant="warning" className="gap-1">
          <Clock size={12} /> 等待
        </Badge>
      );
    default:
      return <Badge variant="outline">待开始</Badge>;
  }
}
