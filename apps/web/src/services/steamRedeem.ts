/**
 * Steam CDKey 批量激活服务（适配 steam-game-hub）
 *
 * 关键约束：Steam 官方没有提供激活零售 CDKey 的公开 Web API。
 * 业界通用的做法是模拟 store.steampowered.com 的
 *   POST /account/ajaxregisterkey/
 * 端点，请求体为：
 *   product_key=XXXXX-XXXXX-XXXXX
 *   sessionid=<g_sessionID>
 *
 * 必须携带的 Cookie：
 *   - steamLoginSecure=<token>
 *   - sessionid（同时存在于 Cookie）
 *   - browserid（可选，但部分风控会校验）
 *
 * 浏览器直接 fetch 会触发 CORS，因此本项目通过 Vite dev proxy
 * 或 Tauri Rust 后端转发到 https://store.steampowered.com。
 */

export const REDEEM_CONFIG = {
  MAX_CONCURRENT: 9,
  WAIT_SECONDS: 20,
};

// purchase_result_details -> 失败原因 key
const FAILURE_DETAILS: Record<number, string> = {
  14: 'invalidKey',
  15: 'duplicateKey',
  53: 'rateLimit',
  13: 'regionRestrict',
  9: 'alreadyOwned',
  24: 'missingDep',
  50: 'walletCode',
};

export const FAILURE_LABELS: Record<string, string> = {
  invalidKey: '无效激活码',
  duplicateKey: '重复激活',
  rateLimit: '次数上限',
  regionRestrict: '地区限制',
  alreadyOwned: '已拥有',
  missingDep: '缺少主游戏',
  walletCode: '这是充值码',
  networkError: '网络错误或超时',
  noSession: '未配置 sessionid',
  noCookie: '未配置 steamLoginSecure',
  corsError: '跨域限制（需 Tauri/Rust 转发）',
  othersError: '其他错误',
};

export function getFailureLabel(reasonKey: string): string {
  return FAILURE_LABELS[reasonKey] || FAILURE_LABELS.othersError;
}

export type RedeemStatus =
  | 'success'
  | 'fail'
  | 'pending'
  | 'redeeming'
  | 'waiting';

export interface RedeemResult {
  key: string;
  status: RedeemStatus;
  detail: string;
  reasonKey: string;
  subId: number;
  subName: string;
  index: number;
}

export interface SteamActivateResponse {
  success: number;
  purchase_result_details?: number;
  purchase_receipt_info?: {
    line_items?: Array<{
      packageid?: number;
      line_item_description?: string;
    }>;
  };
}

/**
 * 从文本中提取 CDKey（格式：XXXXX-XXXXX-XXXXX）
 */
export function extractKeys(text: string): string[] {
  const matches = (text || '').trim().toUpperCase().match(/([0-9A-Z]{5}-){2,4}[0-9A-Z]{5}/g);
  return Array.from(new Set(matches || []));
}

// ================ sessionid / steamLoginSecure 存取 ================

const SS_KEY_SESSION = 'steam_redeem_sessionid';
const SS_KEY_COOKIE = 'steam_redeem_steamLoginSecure';

export function getStoredSessionId(): string {
  try {
    return localStorage.getItem(SS_KEY_SESSION) || '';
  } catch {
    return '';
  }
}

export function saveSessionId(value: string): void {
  try {
    localStorage.setItem(SS_KEY_SESSION, value);
  } catch {
    /* noop */
  }
}

export function getStoredSteamCookie(): string {
  try {
    return localStorage.getItem(SS_KEY_COOKIE) || '';
  } catch {
    return '';
  }
}

export function saveSteamCookie(value: string): void {
  try {
    localStorage.setItem(SS_KEY_COOKIE, value);
  } catch {
    /* noop */
  }
}

/**
 * 将 steamLoginSecure 写入当前域 Cookie，供 Vite dev 代理透传。
 * 浏览器端需要 Secure + SameSite=None 才允许第三方 cookie，
 * 这里主要服务同域调用 / Tauri 内置 fetch。
 */
export function applySteamCookie(cookieValue: string): void {
  if (!cookieValue) return;
  // 同源 / 桌面端：常规写入
  document.cookie = `steamLoginSecure=${cookieValue}; path=/; SameSite=Lax`;
}

// ================ 单 Key 激活 ================

/**
 * 调用 Steam 激活 API
 * 浏览器端：走 /api/steamstore/account/ajaxregisterkey/（Vite 代理）
 * 桌面端：走相同的代理（Tauri 内部 HTTP）
 */
export async function activateKey(
  key: string,
  sessionId: string,
  steamCookie: string,
): Promise<RedeemResult> {
  const failResult = (
    detail: string,
    reasonKey = 'networkError',
  ): RedeemResult => ({
    key,
    status: 'fail',
    detail,
    reasonKey,
    subId: 0,
    subName: '',
    index: -1,
  });

  if (!sessionId) {
    return failResult('未配置 sessionid', 'noSession');
  }
  if (!steamCookie) {
    return failResult('未配置 steamLoginSecure', 'noCookie');
  }

  applySteamCookie(steamCookie);

  try {
    const formBody = `product_key=${encodeURIComponent(key)}&sessionid=${encodeURIComponent(sessionId)}`;

    const response = await fetch('/api/steamstore/account/ajaxregisterkey/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Origin: 'https://store.steampowered.com',
        Referer: 'https://store.steampowered.com/account/registerkey',
      },
      body: formBody,
      credentials: 'include',
    });

    if (!response.ok) {
      return failResult(`HTTP ${response.status}`, 'networkError');
    }

    const data: SteamActivateResponse = await response.json();
    const lineItem = data.purchase_receipt_info?.line_items?.[0];

    if (data.success === 1) {
      return {
        key,
        status: 'success',
        detail: '激活成功',
        reasonKey: '',
        subId: Number(lineItem?.packageid) || 0,
        subName: lineItem?.line_item_description || '',
        index: -1,
      };
    }

    const reasonKey =
      FAILURE_DETAILS[data.purchase_result_details ?? 0] || 'othersError';
    return {
      key,
      status: 'fail',
      detail: getFailureLabel(reasonKey),
      reasonKey,
      subId: Number(lineItem?.packageid) || 0,
      subName: lineItem?.line_item_description || '',
      index: -1,
    };
  } catch (err) {
    // 浏览器同源策略：若没有代理成功转发，会抛 CORS
    const isCors =
      err instanceof TypeError && /fetch/i.test(err.message || '');
    return failResult(
      isCors ? getFailureLabel('corsError') : getFailureLabel('networkError'),
      isCors ? 'corsError' : 'networkError',
    );
  }
}

// ================ 批量激活调度 ================

export type RedeemProgressHandler = (result: RedeemResult) => void;
export type RedeemCompleteHandler = () => void;

/**
 * 创建批量激活调度器
 * - 最多 MAX_CONCURRENT 个并发请求
 * - 超过部分每隔 WAIT_SECONDS 秒再放行一个
 * - 支持取消（已发请求无法终止）
 */
export function createBatchRedeemer(
  keys: string[],
  sessionId: string,
  steamCookie: string,
  onResult: RedeemProgressHandler,
  onDone: RedeemCompleteHandler,
): () => void {
  let activeCount = 0;
  let completedCount = 0;
  let nextIndex = 0;
  let cancelled = false;
  let batchTimer: ReturnType<typeof setInterval> | null = null;

  const activateNext = () => {
    if (cancelled) return;
    applySteamCookie(steamCookie);

    while (
      activeCount < REDEEM_CONFIG.MAX_CONCURRENT &&
      nextIndex < keys.length
    ) {
      const currentKey = keys[nextIndex];
      const currentIndex = nextIndex;
      nextIndex++;
      activeCount++;

      activateKey(currentKey, sessionId, steamCookie).then((result) => {
        if (cancelled) return;
        result.index = currentIndex;
        onResult(result);
        activeCount--;
        completedCount++;

        if (completedCount >= keys.length) {
          if (batchTimer) {
            clearInterval(batchTimer);
            batchTimer = null;
          }
          onDone();
        } else {
          activateNext();
        }
      });
    }
  };

  if (keys.length > REDEEM_CONFIG.MAX_CONCURRENT) {
    batchTimer = setInterval(() => {
      if (cancelled || completedCount >= keys.length) {
        if (batchTimer) {
          clearInterval(batchTimer);
          batchTimer = null;
        }
        return;
      }
      activateNext();
    }, REDEEM_CONFIG.WAIT_SECONDS * 1000);
  }

  activateNext();

  return () => {
    cancelled = true;
    if (batchTimer) {
      clearInterval(batchTimer);
      batchTimer = null;
    }
  };
}
