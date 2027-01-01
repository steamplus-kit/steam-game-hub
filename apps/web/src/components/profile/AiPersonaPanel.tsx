/**
 * AI 游戏人格分析面板
 *
 * 流程:
 *   1. 默认显示"生成 AI 游戏人格分析"按钮
 *   2. 触发后调用 triggerAiPersona,展示加载态
 *   3. 成功后渲染 type / description / traits[] / detail
 *   4. 失败显示错误 + 重试按钮
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Brain, Sparkles, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';
import { triggerAiPersona, type PersonaResult } from '../../services/aiPersonaService';
import type { GameRecord } from '../../db/types';
import { cn } from '../../lib/utils';

interface AiPersonaPanelProps {
  games: GameRecord[];
  personaName?: string;
  level?: number;
  className?: string;
}

export function AiPersonaPanel({ games, personaName, level, className }: AiPersonaPanelProps) {
  const [result, setResult] = useState<PersonaResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleTrigger() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const r = await triggerAiPersona(games, { personaName, level });
      setResult(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-violet-500/20 p-4',
        'bg-gradient-to-br from-violet-500/[0.08] via-indigo-500/[0.04] to-[#0f0d20]/60',
        className,
      )}
    >
      {/* 装饰光晕 */}
      <div className="pointer-events-none absolute -top-12 -right-10 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.18)_0%,transparent_60%)]" />
      <div className="pointer-events-none absolute bottom-0 left-[10%] right-[10%] h-[1.5px] bg-gradient-to-r from-transparent via-violet-500/40 to-transparent" />

      <div className="relative z-10">
        <div className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
          <Brain size={18} className="text-violet-300" />
          AI 游戏人格分析
        </div>

        <AnimatePresence mode="wait">
          {loading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
            >
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />
              AI 人格分析中...
            </motion.div>
          ) : error ? (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-lg border border-red-500/20 bg-red-500/5 p-3"
            >
              <div className="flex items-start gap-2 text-sm text-red-300">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <div>
                  <div className="font-medium">分析失败</div>
                  <div className="mt-0.5 text-xs text-red-400/80">{error}</div>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-1.5 text-xs"
                onClick={handleTrigger}
              >
                <RefreshCw size={12} />
                重试
              </Button>
            </motion.div>
          ) : result ? (
            <motion.div
              key="result"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <div className="mb-2 text-xl font-bold text-violet-200">
                {result.type}
              </div>
              <div className="mb-3 text-sm text-white/90">
                {result.description}
              </div>
              {result.traits && result.traits.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {result.traits.map((t, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 rounded-md border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-xs text-violet-200"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {result.detail && (
                <div className="text-[11px] leading-relaxed text-muted-foreground">
                  {result.detail}
                </div>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-violet-500/10 pt-2 text-[10px] text-muted-foreground">
                <span>由 AI 生成 · 仅供参考</span>
                <button
                  onClick={handleTrigger}
                  className="flex items-center gap-1 text-violet-300 hover:text-violet-200"
                >
                  <RefreshCw size={10} />
                  重新生成
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="trigger"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <Button
                onClick={handleTrigger}
                disabled={games.length === 0}
                className="w-full gap-2 bg-gradient-to-r from-violet-500 to-blue-500 text-white hover:from-violet-600 hover:to-blue-600"
              >
                <Sparkles size={14} />
                生成 AI 游戏人格分析
              </Button>
              <div className="mt-2 text-center text-[10px] text-muted-foreground">
                基于 {games.length} 款游戏数据,使用 AI 模型生成你的游戏画像
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
