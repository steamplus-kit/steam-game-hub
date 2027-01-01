/**
 * 商店 API 封面兜底服务
 *
 *
 * 当静态 CDN 路径链全部 404 时（资产只存在于带 hash 的 store_item_assets 路径），
 * 通过 Steam Store API (appdetails) 获取真实的 hash 封面 URL。
 *
 * 特性：
 * - 模块级缓存：appId → 封面 URL 集（含失败空值缓存，避免重复请求）
 * - 并发去重：同一 appId 的进行中请求共享同一个 Promise
 * - 走 vite 开发代理 /api/steamstore（生产环境无代理时快速失败，由调用方降级占位图）
 */

export interface StoreCoverUrls {
  /** 231×87 小胶囊图 */
  capsule?: string;
  /** 467×181 大胶囊图 */
  capsuleV5?: string;
  /** 460×215 商店头图 */
  header?: string;
}

type CoverVariantKey = 'portrait' | 'landscape' | 'header' | 'icon';

/** 各变体对 API 返回字段的偏好顺序 */
const VARIANT_FIELD_PRIORITY: Record<CoverVariantKey, Array<keyof StoreCoverUrls>> = {
  portrait: ['header', 'capsuleV5', 'capsule'],
  landscape: ['capsule', 'capsuleV5', 'header'],
  header: ['header', 'capsuleV5', 'capsule'],
  icon: ['capsule', 'capsuleV5', 'header'],
};

// 缓存：appId → URL 集（null 表示已请求过但没有可用封面）
const _coverCache = new Map<number, StoreCoverUrls | null>();
// 进行中的请求：appId → 共享 Promise（并发去重）
const _coverPending = new Map<number, Promise<StoreCoverUrls | null>>();

/** 请求商店 API 获取真实封面 URL（带缓存与并发去重） */
export function fetchStoreCoverUrls(appId: number): Promise<StoreCoverUrls | null> {
  if (_coverCache.has(appId)) {
    return Promise.resolve(_coverCache.get(appId) ?? null);
  }

  const pending = _coverPending.get(appId);
  if (pending) return pending;

  const request = (async (): Promise<StoreCoverUrls | null> => {
    try {
      // 走 Vite proxy /api/steamstore → https://store.steampowered.com
      // 注意：不能带 filters 参数 —— 实测该端点带 filters 会返回空 data
      const url = `/api/steamstore/api/appdetails?appids=${appId}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const json = (await res.json()) as Record<
        string,
        {
          success?: boolean;
          data?: {
            capsule_image?: string;
            capsule_imagev5?: string;
            header_image?: string;
          };
        }
      >;

      const data = json[String(appId)];
      if (!data?.success || !data.data) {
        _coverCache.set(appId, null);
        return null;
      }

      const urls: StoreCoverUrls = {
        capsule: data.data.capsule_image || undefined,
        capsuleV5: data.data.capsule_imagev5 || undefined,
        header: data.data.header_image || undefined,
      };

      // 三个字段全空视为无封面
      if (!urls.capsule && !urls.capsuleV5 && !urls.header) {
        _coverCache.set(appId, null);
        return null;
      }

      _coverCache.set(appId, urls);
      return urls;
    } catch {
      // 网络错误 / 无代理（生产静态部署）→ 缓存空值，本次会话内不再重试
      _coverCache.set(appId, null);
      return null;
    } finally {
      _coverPending.delete(appId);
    }
  })();

  _coverPending.set(appId, request);
  return request;
}

/** 按变体偏好从 API 结果中挑选最合适的 URL */
export function pickStoreCoverUrl(
  urls: StoreCoverUrls | null,
  variant: CoverVariantKey,
): string | null {
  if (!urls) return null;
  for (const field of VARIANT_FIELD_PRIORITY[variant]) {
    const url = urls[field];
    if (url) return url;
  }
  return null;
}

/** 获取 API 兜底封面 URL（缓存 + 挑选，一步到位） */
export async function resolveStoreCoverUrl(
  appId: number,
  variant: CoverVariantKey,
): Promise<string | null> {
  const urls = await fetchStoreCoverUrls(appId);
  return pickStoreCoverUrl(urls, variant);
}
