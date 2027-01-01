/**
 * 全局搜索组件
 *
 * 功能：
 * - 搜索输入框（150ms 防抖）
 * - 下拉结果浮层（缩略图 + 名称高亮 + 类型徽章 + 价格）
 * - 键盘导航（↑↓ 选择 / Enter 跳转 / Esc 关闭）
 * - 点击外部自动关闭
 * - 选择后跳转到 /game/:appid 详情页
 *
 * 性能优化（遵循 vercel-react-best-practices）：
 * - rerender-use-deferred-value: useDeferredValue 保持输入流畅
 * - js-hoist-regexp: 正则提升到模块级
 * - rerender-functional-setstate: 使用 useCallback 稳定回调
 */

import { useState, useRef, useEffect, useCallback, useDeferredValue } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useGlobalSearch, type SearchResult } from '../../hooks/useGlobalSearch';
import { usePriceStore } from '../../store';
import { cn } from '../../lib/utils';

const HIGHLIGHT_RE_CACHE = new Map<string, RegExp>();

function getHighlightRe(query: string): RegExp {
  let re = HIGHLIGHT_RE_CACHE.get(query);
  if (!re) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`(${escaped})`, 'gi');
    HIGHLIGHT_RE_CACHE.set(query, re);
    // 缓存上限：50 条
    if (HIGHLIGHT_RE_CACHE.size > 50) {
      const firstKey = HIGHLIGHT_RE_CACHE.keys().next().value;
      if (firstKey) HIGHLIGHT_RE_CACHE.delete(firstKey);
    }
  }
  return re;
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const re = getHighlightRe(query);
  const parts = text.split(re);
  return parts.map((part, i) =>
    re.test(part) ? (
      <mark key={i} className="rounded bg-primary/30 px-0.5 text-foreground">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function getThumbUrl(appId: number): string {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/capsule_184x69.jpg`;
}

function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '';
  return `¥${price.toFixed(2)}`;
}

export function GlobalSearch() {
  const navigate = useNavigate();
  const { search, isLoading, totalCount } = useGlobalSearch();
  const getPriceByAppId = usePriceStore((s) => s.getPriceByAppId);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [focusIdx, setFocusIdx] = useState(-1);

  const deferredQuery = useDeferredValue(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 防抖搜索
  useEffect(() => {
    const q = deferredQuery.trim();
    if (!q) {
      setResults([]);
      setOpen(false);
      return;
    }
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      const res = search(q, 20);
      setResults(res);
      setFocusIdx(-1);
      setOpen(true);
    }, 150);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [deferredQuery, search]);

  // 点击外部关闭
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // 跳转到游戏详情
  const jumpToGame = useCallback(
    (result: SearchResult) => {
      setOpen(false);
      setQuery('');
      setResults([]);
      navigate(`/game/${result.game.appId}`);
    },
    [navigate],
  );

  // 键盘导航
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!results.length) return;
        setOpen(true);
        setFocusIdx((prev) => (prev + 1) % results.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!results.length) return;
        setOpen(true);
        setFocusIdx((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (focusIdx >= 0 && results[focusIdx]) {
          jumpToGame(results[focusIdx]);
        } else if (results.length > 0) {
          jumpToGame(results[0]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (open) {
          setOpen(false);
        } else {
          setQuery('');
          inputRef.current?.blur();
        }
      }
    },
    [results, focusIdx, open, jumpToGame],
  );

  const handleClear = useCallback(() => {
    setQuery('');
    setResults([]);
    setOpen(false);
    inputRef.current?.focus();
  }, []);

  const placeholder = isLoading
    ? '加载游戏库...'
    : totalCount > 0
      ? `搜索 ${totalCount} 款游戏...`
      : '搜索游戏...';

  return (
    <div ref={containerRef} className="relative mr-3 hidden sm:block">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (results.length) setOpen(true);
          }}
          placeholder={placeholder}
          className="h-8 w-48 rounded-lg border border-border bg-white/[0.04] pl-9 pr-7 text-xs text-foreground transition-all placeholder:text-muted-foreground focus:border-border-hover focus:bg-white/[0.07] focus:outline-none lg:w-64"
        />
        {query && (
          <button
            onClick={handleClear}
            className="absolute right-2 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="清除搜索"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, visibility: 'hidden' }}
            animate={{ opacity: 1, y: 0, visibility: 'visible' }}
            exit={{ opacity: 0, y: -4, visibility: 'hidden' }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 top-full z-50 mt-1.5 w-[420px] overflow-hidden rounded-xl border border-border bg-card shadow-2xl backdrop-blur-xl lg:w-[480px]"
          >
            {results.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <Search size={24} className="text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">
                  {query ? `未找到与"${query}"相关的游戏` : '输入游戏名称或拼音首字母开始搜索'}
                </p>
              </div>
            ) : (
              <>
                {/* 结果计数 */}
                <div className="flex items-center justify-between border-b border-border/50 px-4 py-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    搜索结果
                  </span>
                  <span className="rounded-full bg-secondary/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {results.length} 款
                  </span>
                </div>

                {/* 结果列表 */}
                <div className="max-h-[calc(60vh-80px)] overflow-y-auto">
                  {results.map((result, idx) => {
                    const game = result.game;
                    const price = getPriceByAppId(game.appId);
                    return (
                      <button
                        key={game.appId}
                        onClick={() => jumpToGame(result)}
                        onMouseEnter={() => setFocusIdx(idx)}
                        className={cn(
                          'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
                          focusIdx === idx ? 'bg-accent/60' : 'hover:bg-accent/30',
                        )}
                      >
                        {/* 缩略图 */}
                        <div className="h-[27px] w-[72px] flex-shrink-0 overflow-hidden rounded bg-secondary/40">
                          <img
                            src={getThumbUrl(game.appId)}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        </div>

                        {/* 名称 + 副信息 */}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {highlightMatch(result.displayName, query)}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            {game.playtime !== undefined && game.playtime > 0 && (
                              <span className="flex items-center gap-0.5">
                                <Clock size={9} />
                                {Math.round(game.playtime / 60)}h
                              </span>
                            )}
                            <span>AppID {game.appId}</span>
                            {game.isWishlist && (
                              <span className="rounded bg-amber-500/15 px-1 text-[9px] font-medium text-amber-400">
                                愿望单
                              </span>
                            )}
                          </div>
                        </div>

                        {/* 价格 */}
                        <div className="flex flex-shrink-0 flex-col items-end gap-0.5">
                          {price?.currentPrice !== null && price?.currentPrice !== undefined ? (
                            price.currentPrice === 0 ? (
                              <span className="text-xs text-success">免费</span>
                            ) : (
                              <>
                                <span className="text-sm font-semibold text-foreground">
                                  {formatPrice(price.currentPrice)}
                                </span>
                                {price.currentDiscount > 0 && (
                                  <span className="rounded bg-danger/15 px-1 text-[9px] font-bold text-danger">
                                    -{price.currentDiscount}%
                                  </span>
                                )}
                              </>
                            )
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 底部键盘提示 */}
                <div className="flex items-center gap-4 border-t border-border/50 px-4 py-2 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-secondary/50 px-1 py-0.5 text-[9px]">↑</kbd>
                    <kbd className="rounded border border-border bg-secondary/50 px-1 py-0.5 text-[9px]">↓</kbd>
                    选择
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-secondary/50 px-1 py-0.5 text-[9px]">Enter</kbd>
                    查看
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-secondary/50 px-1 py-0.5 text-[9px]">Esc</kbd>
                    关闭
                  </span>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
