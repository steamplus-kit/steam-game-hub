/**
 * Nintendo 状态数据提供者
 *
 * 职责：把 nintendo-kit sidecar 的 HTTP 调用包装成最小接口，
 * 让 store / hook 只依赖「取 presence、取健康、探测可用性」三件事。
 *
 * 关键约束：
 * - 对齐仓库既有的 Provider 模式（interface + createXxxProvider() 工厂），
 *   便于后续替换实现或注入测试替身。
 * - Provider 层**吞掉异常并返回 null**，错误文案由 client 层负责翻译，
 *   上层不需要理解 fetch / AbortController 的细节。
 * - 因为异常被吞掉了，额外用模块级 lastError 记录最近一次失败原因，
 *   供 store 渲染出「为什么连不上」的具体中文提示。
 */

import { getHealth, getPresence } from './nintendo-client';
import type { NintendoKitHealth, NintendoPresence } from './types';

/** Nintendo 数据提供者接口 */
export interface NintendoProvider {
  /** sidecar 是否可用 */
  isAvailable(): Promise<boolean>;
  /** 取当前 presence；不可用时返回 null */
  fetchPresence(): Promise<NintendoPresence | null>;
  /** 取健康状态 */
  fetchHealth(): Promise<NintendoKitHealth | null>;
}

/**
 * 最近一次失败的错误描述（中文）
 *
 * 约定：每次成功的调用都会把它清空，因此调用方在一次 fetch 之后读取它，
 * 就能判断这次调用是「成功但无数据」还是「真的失败」。
 */
let lastError: string | null = null;

/** 读取最近一次失败的错误描述；没有失败记录时为 null */
export function getNintendoProviderLastError(): string | null {
  return lastError;
}

/** 把任意异常转成可展示的中文文案 */
function toMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return String(err);
}

/**
 * 默认 Nintendo 数据提供者
 *
 * - fetchPresence / fetchHealth 内部捕获异常：sidecar 没启动属于常见状态，
 *   不应该让调用方抛错，统一降级为 null。
 */
export function createNintendoProvider(): NintendoProvider {
  return {
    async isAvailable(): Promise<boolean> {
      try {
        await getHealth();
        lastError = null;
        return true;
      } catch (err) {
        lastError = toMessage(err);
        return false;
      }
    },

    async fetchPresence(): Promise<NintendoPresence | null> {
      try {
        const presence = await getPresence();
        lastError = null;
        return presence;
      } catch (err) {
        lastError = toMessage(err);
        console.warn('[NintendoProvider] 获取 presence 失败:', err);
        return null;
      }
    },

    async fetchHealth(): Promise<NintendoKitHealth | null> {
      try {
        const health = await getHealth();
        lastError = null;
        return health;
      } catch (err) {
        lastError = toMessage(err);
        console.warn('[NintendoProvider] 获取健康状态失败:', err);
        return null;
      }
    },
  };
}

/** 全局单例，避免每个组件各建一个 provider */
let nintendoProvider: NintendoProvider | null = null;

/** 获取全局 Nintendo provider（首次调用时创建） */
export function getNintendoProvider(): NintendoProvider {
  if (!nintendoProvider) {
    nintendoProvider = createNintendoProvider();
  }
  return nintendoProvider;
}
