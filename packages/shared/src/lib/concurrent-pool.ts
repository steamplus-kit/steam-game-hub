/**
 * 智能并发任务池
 *
 * 429 (Rate Limit) 自动检测 → 降低并发数 → 指数退避恢复。
 * 支持 AbortSignal 取消、进度回调、动态并发调整。
 *
 *
 */

// ═══ 类型定义 ═══

export interface ConcurrentPoolOptions {
  /** 初始并发数 (默认 6) */
  concurrency?: number;
  /** 最小并发数 (默认 1) */
  minConcurrency?: number;
  /** 最大并发数 (默认 12) */
  maxConcurrency?: number;
  /** 429 后退避基础毫秒 (默认 2000) */
  backoffBaseMs?: number;
  /** 最大退避毫秒 (默认 30000) */
  backoffMaxMs?: number;
  /** 恢复并发的间隔毫秒 (默认 10000) */
  recoveryIntervalMs?: number;
  /** 进度回调节流毫秒 (默认 300) */
  progressThrottleMs?: number;
  /** AbortSignal */
  signal?: AbortSignal;
  /** 进度回调 */
  onProgress?: (done: number, total: number, errors: number) => void;
}

export interface PoolTask<T> {
  (): Promise<T>;
}

export interface PoolResult<T> {
  results: T[];
  errors: Array<{ index: number; error: Error }>;
  aborted: boolean;
  totalDuration: number;
}

// ═══ 并发池实现 ═══

/**
 * 智能并发任务池
 *
 * @param tasks - 任务函数数组
 * @param opts - 配置选项
 * @returns 所有任务结果（失败项为 undefined）
 */
export async function concurrentPool<T>(
  tasks: PoolTask<T>[],
  opts: ConcurrentPoolOptions = {},
): Promise<PoolResult<T>> {
  const {
    concurrency: initConcurrency = 6,
    minConcurrency = 1,
    maxConcurrency = 12,
    backoffBaseMs = 2000,
    backoffMaxMs = 30000,
    recoveryIntervalMs = 10000,
    progressThrottleMs = 300,
    signal,
    onProgress,
  } = opts;

  const total = tasks.length;
  if (total === 0) {
    return { results: [], errors: [], aborted: false, totalDuration: 0 };
  }

  const results: T[] = new Array(total);
  const errors: Array<{ index: number; error: Error }> = [];
  let done = 0;
  let currentConcurrency = Math.min(initConcurrency, maxConcurrency);
  let nextIndex = 0;
  let aborted = false;
  let consecutive429 = 0;
  const startTime = Date.now();

  // ── 动态并发闸门 ──
  // worker 数量固定为 maxConcurrency，但每个任务执行前都要获取一个
  // 容量为 currentConcurrency 的槽位；降并发后新任务会等待，
  // 恢复定时器提升并发后立即唤醒等待者（原实现只修改变量，从未被消费）。
  let activeWorkers = 0;
  const waiters: Array<() => void> = [];
  const pump = () => {
    while (waiters.length > 0 && activeWorkers < currentConcurrency) {
      activeWorkers++;
      const resolve = waiters.shift()!;
      resolve();
    }
  };
  const acquireSlot = () =>
    new Promise<void>((resolve) => {
      waiters.push(resolve);
      pump();
    });
  const releaseSlot = () => {
    activeWorkers = Math.max(0, activeWorkers - 1);
    pump();
  };
  /** 唤醒所有等待槽位的 worker（取消时避免 Promise.all 永久挂起） */
  const wakeAll = () => {
    while (waiters.length > 0) {
      waiters.shift()!();
    }
  };
  signal?.addEventListener('abort', wakeAll);

  // 进度节流
  let lastProgressTime = 0;
  const throttledProgress = () => {
    const now = Date.now();
    if (onProgress && now - lastProgressTime >= progressThrottleMs) {
      lastProgressTime = now;
      onProgress(done, total, errors.length);
    }
  };

  // 并发恢复定时器：逐步恢复被降低的并发数
  let recoveryTimer: ReturnType<typeof setInterval> | null = null;
  if (recoveryIntervalMs > 0) {
    recoveryTimer = setInterval(() => {
      if (currentConcurrency < initConcurrency && !aborted) {
        currentConcurrency = Math.min(currentConcurrency + 1, maxConcurrency);
        pump();
      }
    }, recoveryIntervalMs);
  }

  const cleanup = () => {
    signal?.removeEventListener('abort', wakeAll);
    if (recoveryTimer) {
      clearInterval(recoveryTimer);
      recoveryTimer = null;
    }
  };

  try {
    const workers: Promise<void>[] = [];

    const runWorker = async () => {
      while (nextIndex < total && !aborted) {
        if (signal?.aborted) {
          aborted = true;
          wakeAll();
          break;
        }

        await acquireSlot();
        if (aborted || nextIndex >= total) {
          releaseSlot();
          break;
        }

        const idx = nextIndex++;
        try {
          results[idx] = await tasks[idx]();
          consecutive429 = 0; // 成功则重置 429 计数
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));

          // 429 检测
          if (is429Error(error)) {
            consecutive429++;
            // 降低并发
            currentConcurrency = Math.max(currentConcurrency - 1, minConcurrency);
            // 指数退避
            const backoff = Math.min(
              backoffBaseMs * 2 ** (consecutive429 - 1),
              backoffMaxMs,
            );
            try {
              await sleep(backoff, signal);
            } catch {
              // 退避期间被取消：正常结束 worker，避免整个池 Promise 被 reject
              aborted = true;
              wakeAll();
              break;
            }
            if (signal?.aborted) {
              aborted = true;
              wakeAll();
              break;
            }
            // 重试当前任务
            try {
              results[idx] = await tasks[idx]();
              consecutive429 = 0;
            } catch (retryErr) {
              errors.push({
                index: idx,
                error: retryErr instanceof Error ? retryErr : new Error(String(retryErr)),
              });
            }
          } else {
            errors.push({ index: idx, error });
          }
        } finally {
          done++;
          throttledProgress();
          releaseSlot();
        }
      }
    };

    // 启动固定数量的 worker，实际并发由动态槽位控制
    const workerCount = Math.min(maxConcurrency, total);
    for (let i = 0; i < workerCount; i++) {
      workers.push(runWorker());
    }

    await Promise.all(workers);
  } finally {
    cleanup();
  }

  // 最终进度回调
  onProgress?.(done, total, errors.length);

  return {
    results,
    errors,
    aborted,
    totalDuration: Date.now() - startTime,
  };
}

// ═══ 两阶段批量抓取 ═══

export interface TwoPhaseFetchOptions<T> extends ConcurrentPoolOptions {
  /** 快阶段并发数 (默认 8) */
  fastConcurrency?: number;
  /** 仔细阶段并发数 (默认 3) */
  carefulConcurrency?: number;
  /** 快阶段完成后的回调（用于即时渲染） */
  onFastPhaseDone?: (results: T[]) => void;
}

/**
 * 两阶段批量抓取
 *
 * Phase 1 (Fast): 高并发快速抓取，失败项进入 Phase 2
 * Phase 2 (Careful): 低并发仔细重试，带更长超时
 *
 * @param items - 待抓取项
 * @param fastFn - 快速抓取函数
 * @param carefulFn - 仔细抓取函数（可选，默认用 fastFn）
 * @param opts - 配置选项
 * @returns 合并后的结果数组
 */
export async function twoPhaseFetch<I, T>(
  items: I[],
  fastFn: (item: I) => Promise<T | null>,
  carefulFn?: (item: I) => Promise<T | null>,
  opts: TwoPhaseFetchOptions<T> = {},
): Promise<T[]> {
  const {
    fastConcurrency = 8,
    carefulConcurrency = 3,
    onFastPhaseDone,
    ...poolOpts
  } = opts;

  if (items.length === 0) return [];

  // Phase 1: Fast
  const fastTasks = items.map((item) => () => fastFn(item));
  const fastResult = await concurrentPool(fastTasks, {
    ...poolOpts,
    concurrency: fastConcurrency,
  });

  const results: T[] = [];
  const failedIndices: number[] = [];

  for (let i = 0; i < items.length; i++) {
    // 用「索引是否存在」判断成功与否，避免把 0 / false / '' 等合法结果误判为失败
    if (i in fastResult.results) {
      results[i] = fastResult.results[i]!;
    } else {
      failedIndices.push(i);
    }
  }

  onFastPhaseDone?.(
    results.filter((_, i) => i in results) as T[],
  );

  // Phase 2: Careful (only for failures)
  if (failedIndices.length > 0 && carefulFn) {
    const carefulTasks = failedIndices.map((idx) => () => carefulFn(items[idx]));
    const carefulResult = await concurrentPool(carefulTasks, {
      ...poolOpts,
      concurrency: carefulConcurrency,
    });

    for (let i = 0; i < failedIndices.length; i++) {
      if (i in carefulResult.results) {
        results[failedIndices[i]] = carefulResult.results[i]!;
      }
    }
  }

  // 只保留实际拿到结果的索引，保留 falsy 值
  const final: T[] = [];
  for (let i = 0; i < results.length; i++) {
    if (i in results) final.push(results[i]!);
  }
  return final;
}

// ═══ 辅助函数 ═══

function is429Error(error: Error): boolean {
  const msg = error.message.toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('too many requests') ||
    msg.includes('rate limit') ||
    msg.includes('throttl')
  );
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

/**
 * 节流的进度回调包装器
 */
export function makeThrottledProgress(
  onProgress: (done: number, total: number, errors: number) => void,
  throttleMs = 300,
): (done: number, total: number, errors: number) => void {
  let lastTime = 0;
  return (done, total, errors) => {
    const now = Date.now();
    if (now - lastTime >= throttleMs || done === total) {
      lastTime = now;
      onProgress(done, total, errors);
    }
  };
}
