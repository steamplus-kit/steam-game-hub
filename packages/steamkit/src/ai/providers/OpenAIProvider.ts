/**
 * OpenAI 兼容提供商实现
 *
 * 支持所有 OpenAI 兼容 API（OpenAI、DeepSeek、SiliconFlow 等）。
 * 使用原生 fetch API，无外部依赖。
 * 支持 SSE 流式解析、推理 token 提取（如 DeepSeek R1）、
 * 自定义 baseUrl 以及 JSON 结构化输出。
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
// OpenAI API 类型（局部使用，无需导出）
// ---------------------------------------------------------------------------

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OpenAIChatRequest {
  model: string;
  messages: OpenAIMessage[];
  temperature?: number;
  max_tokens?: number;
  stream: boolean;
  response_format?: { type: 'json_object' };
}

interface OpenAIChoiceDelta {
  content?: string | null;
  reasoning_content?: string | null;
  reasoning?: string | null;
}

interface OpenAIStreamChoice {
  index: number;
  delta: OpenAIChoiceDelta;
  finish_reason: string | null;
}

interface OpenAIStreamChunk {
  id: string;
  object: string;
  choices: OpenAIStreamChoice[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  } | null;
}

interface OpenAIChatResponse {
  id: string;
  object: string;
  choices: Array<{
    index: number;
    message: { role: string; content: string };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_TIMEOUT_MS = 60_000;

/** 支持 OpenAI 兼容 API 的 provider 标识列表 */
const OPENAI_COMPAT_PROVIDERS = new Set(['openai', 'deepseek', 'siliconflow']);

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

/**
 * 将内部 ChatMessage 转换为 OpenAI 消息格式
 */
function toOpenAIMessages(
  messages: ChatMessage[],
  systemInstruction?: string,
): OpenAIMessage[] {
  const result: OpenAIMessage[] = [];

  if (systemInstruction) {
    result.push({ role: 'system', content: systemInstruction });
  }

  for (const msg of messages) {
    result.push({ role: msg.role, content: msg.content });
  }

  return result;
}

/**
 * 创建带超时的 AbortController
 * 如果传入了外部 signal，会在外部中止或超时时取消请求。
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

/**
 * 解析 SSE 行中的 data 字段
 * 返回 null 表示需要跳过（空行或 [DONE]）。
 */
function parseSSEData(line: string): OpenAIStreamChunk | null {
  if (!line.startsWith('data: ')) return null;
  const payload = line.slice(6).trim();
  if (payload === '[DONE]') return null;
  try {
    return JSON.parse(payload) as OpenAIStreamChunk;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// OpenAIProvider 实现
// ---------------------------------------------------------------------------

export class OpenAIProvider implements AIProvider {
  readonly id = 'openai';

  // 暴露为可覆盖的实例属性，方便测试/自定义
  protected baseUrl: string;
  protected timeoutMs: number;

  constructor(options?: { baseUrl?: string; timeoutMs?: number }) {
    this.baseUrl = options?.baseUrl ?? DEFAULT_BASE_URL;
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // -----------------------------------------------------------------------
  // AIProvider 接口实现
  // -----------------------------------------------------------------------

  canHandle(model: AIModelConfig): boolean {
    return OPENAI_COMPAT_PROVIDERS.has(model.provider);
  }

  async generate(params: ProviderGenerateParams): Promise<ProviderGenerateResult> {
    const { model, messages, systemInstruction, signal, temperature, maxTokens } = params;
    const url = this.buildUrl(model, '/chat/completions');

    const body: OpenAIChatRequest = {
      model: model.modelName,
      messages: toOpenAIMessages(messages, systemInstruction),
      stream: false,
    };

    if (temperature != null) body.temperature = temperature;
    if (maxTokens != null) body.max_tokens = maxTokens;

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

      const data = (await response.json()) as OpenAIChatResponse;

      const text = data.choices?.[0]?.message?.content ?? '';
      const usage: TokenUsage = {
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.total_tokens ?? 0,
      };

      return { text, usage };
    } finally {
      cleanup();
    }
  }

  async *generateStream(
    params: ProviderStreamParams,
  ): AsyncGenerator<ProviderStreamChunk, ProviderGenerateResult> {
    const { model, messages, systemInstruction, signal, temperature, maxTokens, onReasoning } =
      params;
    const url = this.buildUrl(model, '/chat/completions');

    const body: OpenAIChatRequest = {
      model: model.modelName,
      messages: toOpenAIMessages(messages, systemInstruction),
      stream: true,
    };

    if (temperature != null) body.temperature = temperature;
    if (maxTokens != null) body.max_tokens = maxTokens;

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

      // 累积变量
      let fullText = '';
      let fullReasoning = '';
      let usage: TokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

      // 逐行读取 SSE 流
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // 按行拆分，保留未完成的尾部
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          const chunk = parseSSEData(trimmed);
          if (!chunk) continue;

          // 提取 usage（通常在最后一个 chunk 中）
          if (chunk.usage) {
            usage = {
              promptTokens: chunk.usage.prompt_tokens ?? 0,
              completionTokens: chunk.usage.completion_tokens ?? 0,
              totalTokens: chunk.usage.total_tokens ?? 0,
            };
          }

          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;

          // 推理内容（DeepSeek R1 等模型使用 reasoning_content 或 reasoning 字段）
          const reasoningText = delta.reasoning_content ?? delta.reasoning ?? null;
          if (reasoningText) {
            fullReasoning += reasoningText;
            onReasoning?.(reasoningText);
            yield { type: 'reasoning', text: reasoningText };
          }

          // 正文内容
          if (delta.content) {
            fullText += delta.content;
            yield { type: 'content', text: delta.content };
          }
        }
      }

      // 如果未从流中获取到 usage，尝试根据累积文本估算
      if (usage.totalTokens === 0 && (fullText || fullReasoning)) {
        usage.completionTokens = Math.ceil((fullText.length + fullReasoning.length) / 4);
      }

      return { text: fullText, usage };
    } catch (error) {
      // 将 fetch 中止转化为更友好的错误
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
   * 优先使用模型配置中的 baseUrl，其次使用提供商默认值。
   */
  protected buildUrl(model: AIModelConfig, path: string): string {
    const base = (model.baseUrl || this.baseUrl).replace(/\/+$/, '');
    return `${base}${path}`;
  }

  /**
   * 构建请求头
   */
  protected buildHeaders(model: AIModelConfig): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${model.apiKey}`,
    };
  }

  /**
   * 处理非 2xx 响应，抛出中文错误信息
   */
  protected async handleErrorResponse(response: Response): Promise<never> {
    let detail = '';
    try {
      const errorBody = await response.json() as Record<string, unknown>;
      const errObj = errorBody.error as Record<string, unknown> | undefined;
      detail = (errObj?.message as string) ?? JSON.stringify(errorBody);
    } catch {
      detail = await response.text().catch(() => '');
    }

    const status = response.status;
    switch (status) {
      case 401:
        throw new Error(`API 密钥无效或已过期：${detail}`);
      case 403:
        throw new Error(`无权访问该资源，请检查 API 密钥权限：${detail}`);
      case 404:
        throw new Error(`请求的端点不存在，请检查 baseUrl 配置：${detail}`);
      case 429:
        throw new Error(`请求频率过高，已触发速率限制，请稍后重试：${detail}`);
      case 500:
      case 502:
      case 503:
        throw new Error(`AI 服务暂时不可用（HTTP ${status}），请稍后重试：${detail}`);
      default:
        throw new Error(`AI 请求失败（HTTP ${status}）：${detail}`);
    }
  }
}
