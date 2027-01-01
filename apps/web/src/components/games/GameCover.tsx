/**
 * 游戏封面组件（多CDN降级链 + Store API 兜底 + SVG 占位符）
 *
 *
 *
 * 降级链（全部在后台静默执行）：
 *   阶段 1 - 静态 CDN 候选链（按尺寸格式依次预加载尝试）
 *     - 前 2 个格式：shared.akamai / shared.fastly 新式 store_item_assets 路径
 *       + cdn.cloudflare / cdn.akamai 旧式静态路径
 *     - 其余格式：shared.akamai 单点（控制请求量）
 *
 *   阶段 2 - 商店 API 兜底（静态链全部 404 时）：
 *     通过 /api/steamstore 代理请求 appdetails 接口，获取带 hash 的真实封面 URL
 *
 *   阶段 3 - 内置 SVG 占位符（基于游戏名首字符的渐变 + 16 色调色板）
 *
 * lazy 模式下通过 IntersectionObserver 延迟预加载，避免列表全量请求。
 */

import { useState, useMemo, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { resolveStoreCoverUrl } from '@/services/covers/storeCoverApi';

interface GameCoverProps {
  appId: number;
  name: string;
  className?: string;
  variant?: 'portrait' | 'landscape' | 'header' | 'icon';
  lazy?: boolean;
}

// ═══════════════════════════════════════════════════════
// CDN 候选链（按变体）
// ═══════════════════════════════════════════════════════

const SHARED_AK = 'https://shared.akamai.steamstatic.com';
const SHARED_FL = 'https://shared.fastly.steamstatic.com';
const CF = 'https://cdn.cloudflare.steamstatic.com';
const AK = 'https://cdn.akamai.steamstatic.com';

/** 新式 store_item_assets 路径（shared.* 主机动态解析，覆盖率最高） */
const storeItemAssets = (id: number, fmt: string): string[] => [
  `${SHARED_AK}/store_item_assets/steam/apps/${id}/${fmt}`,
  `${SHARED_FL}/store_item_assets/steam/apps/${id}/${fmt}`,
];

/** 旧式静态路径（老游戏兼容） */
const legacyStatic = (id: number, fmt: string): string[] => [
  `${CF}/steam/apps/${id}/${fmt}`,
  `${AK}/steam/apps/${id}/${fmt}`,
];

/**
 * 构建降级链：
 * - 前 2 个格式：新式路径（akamai + fastly）+ 旧式路径（cloudflare + akamai）完整尝试
 * - 其余格式：仅新式 akamai 单点尝试（控制链长，避免无效请求风暴）
 */
function buildChain(id: number, formats: string[]): string[] {
  const chain: string[] = [];
  formats.forEach((fmt, i) => {
    if (i < 2) {
      chain.push(...storeItemAssets(id, fmt));
      chain.push(...legacyStatic(id, fmt));
    } else {
      chain.push(storeItemAssets(id, fmt)[0]);
    }
  });
  return chain;
}

type CoverVariant = NonNullable<GameCoverProps['variant']>;

const VARIANT_FORMATS: Record<CoverVariant, string[]> = {
  portrait: ['library_600x900_2x.jpg', 'library_600x900.jpg', 'header.jpg', 'library_hero.jpg', 'capsule_231x87.jpg', 'capsule_231x87.png'],
  landscape: ['capsule_231x87.jpg', 'capsule_231x87.png', 'capsule_184x69.jpg', 'capsule_467x181.jpg', 'capsule_616x353.jpg', 'header.jpg', 'library_hero.jpg'],
  header: ['header.jpg', 'capsule_616x353.jpg', 'library_hero.jpg', 'capsule_467x181.jpg', 'capsule_231x87.jpg'],
  icon: ['capsule_184x69.jpg', 'capsule_231x87.jpg', 'header.jpg', 'library_hero.jpg'],
};

interface SizeConfigEntry {
  primary: (appId: number) => string;
  fallbacks: (appId: number) => string[];
}

function makeSizeConfig(formats: string[]): SizeConfigEntry {
  return {
    primary: (id) => buildChain(id, formats)[0],
    fallbacks: (id) => buildChain(id, formats).slice(1),
  };
}

const SIZE_CONFIG: Record<CoverVariant, SizeConfigEntry> = {
  portrait: makeSizeConfig(VARIANT_FORMATS.portrait),
  landscape: makeSizeConfig(VARIANT_FORMATS.landscape),
  header: makeSizeConfig(VARIANT_FORMATS.header),
  icon: makeSizeConfig(VARIANT_FORMATS.icon),
};

// ═══════════════════════════════════════════════════════
// 占位符：基于游戏名首字符的 16 色调色板
// ═══════════════════════════════════════════════════════

const PALETTE: Array<[string, string]> = [
  ['#1e40af', '#3b82f6'],
  ['#0e7490', '#06b6d4'],
  ['#047857', '#10b981'],
  ['#65a30d', '#84cc16'],
  ['#a16207', '#eab308'],
  ['#c2410c', '#f97316'],
  ['#b91c1c', '#ef4444'],
  ['#9f1239', '#f43f5e'],
  ['#a21caf', '#d946ef'],
  ['#6d28d9', '#8b5cf6'],
  ['#1e3a8a', '#6366f1'],
  ['#0c4a6e', '#0ea5e9'],
  ['#134e4a', '#14b8a6'],
  ['#3f6212', '#65a30d'],
  ['#7c2d12', '#ea580c'],
  ['#581c87', '#a855f7'],
];

function paletteFor(name: string): [string, string] {
  if (!name) return PALETTE[0];
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum = (sum + name.charCodeAt(i) * (i + 1)) % 9973;
  return PALETTE[sum % PALETTE.length];
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]!)
  );
}

function makePlaceholder(name: string, w: number, h: number): string {
  const display = (name || '?').trim().slice(0, 4) || '?';
  const [c1, c2] = paletteFor(name);
  const fontSize = Math.max(10, Math.round(h * 0.32));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/>
</linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<text x="50%" y="50%" text-anchor="middle" font-size="${fontSize}" font-weight="700" fill="rgba(255,255,255,0.88)" font-family="system-ui,-apple-system,sans-serif" dominant-baseline="central">${escapeXml(display)}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// ═══════════════════════════════════════════════════════
// 离屏预加载：验证 URL 是否可加载，不触碰可见 DOM
// ═══════════════════════════════════════════════════════

const _resolvedCoverCache = new Map<string, string | null>();
const _coverPending = new Map<string, Promise<string | null>>();

function preloadImage(url: string, timeoutMs = 10000): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

async function resolveCoverUrl(
  appId: number,
  variant: CoverVariant,
  staticChain: string[]
): Promise<string | null> {
  const cacheKey = `${appId}:${variant}`;
  const cached = _resolvedCoverCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const pending = _coverPending.get(cacheKey);
  if (pending) return pending;

  const promise = (async (): Promise<string | null> => {
    for (const url of staticChain) {
      if (await preloadImage(url)) {
        _resolvedCoverCache.set(cacheKey, url);
        return url;
      }
    }
    try {
      const apiUrl = await resolveStoreCoverUrl(appId, variant);
      if (apiUrl && (await preloadImage(apiUrl))) {
        _resolvedCoverCache.set(cacheKey, apiUrl);
        return apiUrl;
      }
    } catch {
      // API 请求失败 → 静默进入占位符
    }
    _resolvedCoverCache.set(cacheKey, null);
    return null;
  })();

  _coverPending.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    _coverPending.delete(cacheKey);
  }
}

// ═══════════════════════════════════════════════════════
// 主组件
// ═══════════════════════════════════════════════════════

export function GameCover({ appId, name, className, variant = 'portrait', lazy = true }: GameCoverProps) {
  const config = SIZE_CONFIG[variant];
  const staticChain = useMemo(
    () => [config.primary(appId), ...config.fallbacks(appId)],
    [appId, variant]
  );

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    const cached = _resolvedCoverCache.get(`${appId}:${variant}`);
    return cached !== undefined ? cached : null;
  });
  const [shouldResolve, setShouldResolve] = useState(!lazy);
  const containerRef = useRef<HTMLDivElement>(null);

  const w = variant === 'portrait' ? 200 : variant === 'header' ? 460 : 231;
  const h = variant === 'portrait' ? 300 : variant === 'header' ? 215 : 87;

  useEffect(() => {
    if (!lazy || shouldResolve) return;
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setShouldResolve(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [lazy, shouldResolve]);

  useEffect(() => {
    if (!shouldResolve) return;
    let cancelled = false;
    resolveCoverUrl(appId, variant, staticChain).then((url) => {
      if (cancelled) return;
      setResolvedUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [shouldResolve, appId, variant, staticChain]);

  if (!resolvedUrl) {
    return (
      <div
        ref={containerRef}
        className={cn('flex items-center justify-center overflow-hidden bg-muted', className)}
        title={name}
        aria-label={name}
        style={{
          backgroundImage: `url("${makePlaceholder(name, w, h)}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={name}
      loading={lazy ? 'lazy' : 'eager'}
      className={cn('object-cover bg-muted', className)}
      onError={() => setResolvedUrl(null)}
    />
  );
}

export function GameIcon({ appId, name, className }: { appId: number; name: string; className?: string }) {
  return <GameCover appId={appId} name={name} variant="icon" className={className} />;
}

export function GameLandscapeCover({ appId, name, className }: { appId: number; name: string; className?: string }) {
  return <GameCover appId={appId} name={name} variant="landscape" className={className} />;
}

export function GameHeaderCover({ appId, name, className, lazy = true }: { appId: number; name: string; className?: string; lazy?: boolean }) {
  return <GameCover appId={appId} name={name} variant="header" className={className} lazy={lazy} />;
}
