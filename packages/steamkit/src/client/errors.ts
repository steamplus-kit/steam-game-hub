/**
 * Steam Web API 错误类
 * 
 * 统一的 API 错误处理，支持 HTTP 状态码、限流重试时间、端点信息
 */

/** Steam Web API 错误 */
export class SteamWebAPIError extends Error {
  /** HTTP 状态码 */
  public status?: number;
  /** 限流后建议的重试等待时间（秒） */
  public retryAfter?: number;
  /** 请求的 API 端点 */
  public endpoint?: string;

  constructor(
    message: string,
    status?: number,
    retryAfter?: number,
    endpoint?: string
  ) {
    super(message);
    this.name = 'SteamWebAPIError';
    this.status = status;
    this.retryAfter = retryAfter;
    this.endpoint = endpoint;
  }
}

/**
 * 判断是否为可重试的网络错误
 */
export function isRetryableNetworkError(err: unknown): boolean {
  if (err instanceof TypeError && err.message === 'Failed to fetch') return true;
  if (err instanceof DOMException && err.name === 'AbortError') return false;

  const msg = String(err);
  if (msg.includes('ETIMEDOUT')) return true;
  if (msg.includes('ECONNRESET')) return true;
  if (msg.includes('ENOTFOUND')) return false;
  if (msg.includes('NetworkError')) return true;
  if (msg.includes('network socket')) return true;
  if (msg.includes('socket hang up')) return true;
  if (msg.includes('502')) return true;
  if (msg.includes('proxy_error')) return true;

  return false;
}
