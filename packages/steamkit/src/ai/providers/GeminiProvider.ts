/**
 * Google Gemini 提供商实现
 *
 * 使用 Google Generative AI REST API 直接通信，无外部依赖。
 * 负责将内部统一的消息格式转换为 Gemini API 的 contents + systemInstruction 格式，
 * 并通过 SSE 流式接口实现实时内容生成。
 */

import type { AIModelConfig, ChatMessage, TokenUsage } from '../client/types.js';
import type {
  AIProvider,
  ProviderGenerateParams,
  ProviderGenerateResult,
  ProviderStreamChunk,
  ProviderStreamParams,
} from './types.js';

// ---------------------------------------------------------------------------
// Gemini API 类型（局部使用，无需导出）
// ---------------------------------------------------------------------------

interface GeminiContentPart {
  text: string;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiContentPart[];
}

interface GeminiGenerateRequest {
  contents: GeminiContent[];
  systemInstruction?: { parts: GeminiContentPart[] };
  generationConfig?: {
    temperature?: number;
    maxOutputTokens?: number;
  };
}

interface GeminiCandidate {
  content: {
    parts: Array<{ text?: string }>;
  };
  finishReason?: string;
}

interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

interface GeminiGenerateResponse {
  candidates?: GeminiCandidate[];
  usageMetadata?: GeminiUsageMetadata;
  error?: { code: number; message: string; status: string };
}

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const GEMINI_DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_TIMEOUT_MS = 60_000;

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

/**
 * 将内部 ChatMessage 列表转换为 Gemini contents 格式
 *
 * 转换规则：
 * - 'user'      -> role: 'user'
 * - 'assistant' -> role: 'model'
 * - 'system'    -> 跳过（系统指令由 systemInstruction 单独处理）
 * - 连续相同 role 的消息会被合并（Gemini 要求 user/model 交替）
 */
function toGeminiContents(messages: ChatMessage[]): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const msg of messages) {
    // 系统消息不在 contents 中处理
    if (msg.role === 'system') continue;

    const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';

    // 如果与上一条消息 role 相同，合并 parts
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text: msg.content });
    } else {
      contents.push({ role, parts: [{ text: msg.content }] });
    }
  }

  return contents;
}

/**
 * 提取系统指令（取第一条 system 消息或传入的 systemInstruction）
 */
function extractSystemInstruction(
  messages: ChatMessage[],
  systemInstruction?: string,
): { parts: GeminiContentPart[] } | undefined {
  const text = systemInstruction ?? messages.find((m) => m.role === 'system')?.content;
  if (!text) return undefined;
  return { parts: [{ text }] };
}

/**
 * 从 Gemini usageMetadata 转换为内部 TokenUsage
 */
function toTokenUsage(meta?: GeminiUsageMetadata): TokenUsage {
  return {
    promptTokens: meta?.promptTokenCount ?? 0,
    completionTokens: meta?.candidatesTokenCount ?? 0,
    totalTokens: meta?.totalTokenCount ?? 0,
  };
}

/**
 * 创建带超时的 AbortController
 */
function createTimeoutController(
  signal: AbortSignal | undefined,
  timeoutMs: number,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let onAbort: (() => void) | undefined;
  if (signal) {
    onAbort = () => controller.abort();
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      if (signal && onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// GeminiProvider 实现
// ---------------------------------------------------------------------------

export class GeminiProvider implements AIProvider {
  readonly id = 'gemini';

  protected baseUrl: string;
  protected timeoutMs: number;

  constructor(options?: { baseUrl?: string; timeoutMs?: number }) {
    this.baseUrl = options?.baseUrl ?? GEMINI_DEFAULT_BASE_URL;
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // -----------------------------------------------------------------------
  // AIProvider 接口实现
  // -----------------------------------------------------------------------

  canHandle(model: AIModelConfig): boolean {
    return model.provider === 'gemini';
  }

  async generate(params: ProviderGenerateParams): Promise<ProviderGenerateResult> {
    const { model, messages, systemInstruction, signal, temperature, maxTokens } = params;
    const url = this.buildUrl(model, ':generateContent');

    const body: GeminiGenerateRequest = {
      contents: toGeminiContents(messages),
    };

    const sysInst = extractSystemInstruction(messages, systemInstruction);
    if (sysInst) body.systemInstruction = sysInst;

    const effectiveTemp = temperature ?? model.temperature;
    const effectiveMaxTokens = maxTokens ?? model.maxTokens;
    if (effectiveTemp != null || effectiveMaxTokens != null) {
      body.generationConfig = {};
      if (effectiveTemp != null) body.generationConfig.temperature = effectiveTemp;
      if (effectiveMaxTokens != null) body.generationConfig.maxOutputTokens = effectiveMaxTokens;
    }

    const { controller, cleanup } = createTimeoutController(signal, this.timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: this.buildHeaders(model),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      const data = (await response.json()) as GeminiGenerateResponse;

      if (data.error) {
        throw new Error(`Gemini API 错误：${data.error.message}（${data.error.status}）`);
      }

      const text =
        data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      const usage = toTokenUsage(data.usageMetadata);

      return { text, usage };
    } finally {
      cleanup();
    }
  }

  async *generateStream(
    params: ProviderStreamParams,
  ): AsyncGenerator<ProviderStreamChunk, ProviderGenerateResult> {
    const { model, messages, systemInstruction, signal, temperature, maxTokens } =
      params;

    // Gemini 流式接口：streamGenerateContent?alt=sse
    const url = this.buildUrl(model, ':streamGenerateContent?alt=sse');

    const body: GeminiGenerateRequest = {
      contents: toGeminiContents(messages),
    };

    const sysInst = extractSystemInstruction(messages, systemInstruction);
    if (sysInst) body.systemInstruction = sysInst;

    const effectiveTemp = temperature ?? model.temperature;
    const effectiveMaxTokens = maxTokens ?? model.maxTokens;
    if (effectiveTemp != null || effectiveMaxTokens != null) {
      body.generationConfig = {};
      if (effectiveTemp != null) body.generationConfig.temperature = effectiveTemp;
      if (effectiveMaxTokens != null) body.generationConfig.maxOutputTokens = effectiveMaxTokens;
    }

    const { controller, cleanup } = createTimeoutController(signal, this.timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: this.buildHeaders(model),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      if (!response.body) {
        throw new Error('服务器未返回流式响应体');
      }

      let fullText = '';
      let usage: TokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // 按 SSE 行拆分
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          // SSE 格式：data: {...}
          if (!trimmed.startsWith('data: ')) continue;
          const payload = trimmed.slice(6).trim();
          if (!payload) continue;

          let chunkData: GeminiGenerateResponse;
          try {
            chunkData = JSON.parse(payload) as GeminiGenerateResponse;
          } catch {
            continue;
          }

          // 提取 usage metadata（通常在最后一个 chunk 中）
          if (chunkData.usageMetadata) {
            usage = toTokenUsage(chunkData.usageMetadata);
          }

          // 提取文本片段
          const parts = chunkData.candidates?.[0]?.content?.parts;
          if (parts) {
            for (const part of parts) {
              if (part.text) {
                fullText += part.text;
                yield { type: 'content', text: part.text };
              }
            }
          }
        }
      }

      // Gemini 目前不支持推理 token，但保留回调接口以兼容
      // 如果未来 Gemini 支持类似功能，可在此扩展

      return { text: fullText, usage };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new Error('请求已取消或超时');
      }
      throw error;
    } finally {
      cleanup();
    }
  }

  // -----------------------------------------------------------------------
  // 内部方法
  // -----------------------------------------------------------------------

  /**
   * 构建完整请求 URL
   * 格式：{baseUrl}/models/{modelName}{path}
   */
  protected buildUrl(model: AIModelConfig, path: string): string {
    const base = (model.baseUrl || this.baseUrl).replace(/\/+$/, '');
    return `${base}/models/${model.modelName}${path}`;
  }

  /**
   * 构建请求头
   * Gemini 使用 x-goog-api-key 进行身份验证
   */
  protected buildHeaders(model: AIModelConfig): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': model.apiKey,
    };
  }

  /**
   * 处理非 2xx 响应，抛出中文错误信息
   */
  protected async handleErrorResponse(response: Response): Promise<never> {
    let detail = '';
    try {
      const errorBody = (await response.json()) as GeminiGenerateResponse;
      detail = errorBody.error?.message ?? JSON.stringify(errorBody);
    } catch {
      detail = await response.text().catch(() => '');
    }

    const status = response.status;
    switch (status) {
      case 400:
        throw new Error(`请求参数错误，请检查消息格式和模型配置：${detail}`);
      case 401:
      case 403:
        throw new Error(`API 密钥无效或无权访问，请检查密钥配置：${detail}`);
      case 404:
        throw new Error(`指定的模型不存在，请检查模型名称：${detail}`);
      case 429:
        throw new Error(`请求频率过高，已触发速率限制，请稍后重试：${detail}`);
      case 500:
      case 502:
      case 503:
        throw new Error(`Gemini 服务暂时不可用（HTTP ${status}），请稍后重试：${detail}`);
      default:
        throw new Error(`Gemini 请求失败（HTTP ${status}）：${detail}`);
    }
  }
}
