/**
 * 重试机制与网络工具
 *
 * 从 SyncEngine.ts 提取的纯异步工具函数，不引入 store/db/shared 依赖。
 */

// ═══ 重试包装 ═══

/**
 * 带指数退避的重试包装器
 *
 * @param fn - 需要重试的异步函数
 * @param maxRetries - 最大重试次数
 * @param onRetry - 每次重试时的回调（可选）
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  onRetry?: (attempt: number, error: Error) => void,
): Promise<T> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries) {
        const delay = Math.min(1000 * 2 ** attempt, 10000);
        onRetry?.(attempt + 1, lastError);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastError ?? new Error('同步失败');
}

// ═══ 网络工具 ═══

/**
 * 带超时的 fetch 请求
 *
 * @param url - 请求地址
 * @param timeout - 超时时间（毫秒）
 */
export async function fetchWithTimeout(url: string, timeout: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 安全地解析 JSON 响应
 * 检查 Content-Type 是否为 JSON，避免解析 HTML 响应导致 "Unexpected token '<'" 错误
 */
export async function safeParseJson(resp: Response): Promise<unknown> {
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await resp.text().catch(() => '');
    const preview = text.slice(0, 120);
    throw new Error(
      `服务器返回了非 JSON 响应 (Content-Type: ${contentType || '未知'}): ${preview}`,
    );
  }
  return resp.json();
}
