import type { AIModelConfig, AIClientOptions, GenerateOptions, GenerateStreamOptions, ChatMessage, AIResponse, ConnectionTestResult } from './types.js';
import { OpenAIProvider } from '../providers/OpenAIProvider.js';
import { GeminiProvider } from '../providers/GeminiProvider.js';
import type { AIProvider, ProviderStreamChunk } from '../providers/types.js';

/**
 * AI 客户端
 * 
 * 提供统一的 AI 模型调用接口
 * 支持多模型配置、Provider 自动路由、流式输出、连接测试
 */
export class AIClient {
  private models: AIModelConfig[];
  private defaultModelId: string | undefined;
  private defaultTimeoutMs: number;
  private providers: AIProvider[];

  constructor(options: AIClientOptions) {
    this.models = options.models ?? [];
    this.defaultModelId = options.defaultModelId;
    this.defaultTimeoutMs = options.timeout ?? 60000;
    this.providers = [
      new OpenAIProvider(),
      new GeminiProvider(),
    ];
  }

  /** 获取所有可用模型 */
  getModels(): AIModelConfig[] {
    return [...this.models];
  }

  /** 获取默认模型 */
  getDefaultModel(): AIModelConfig | undefined {
    if (this.defaultModelId) {
      return this.models.find(m => m.id === this.defaultModelId);
    }
    return this.models.find(m => m.isDefault) ?? this.models[0];
  }

  /** 获取指定模型 */
  getModel(modelId: string): AIModelConfig | undefined {
    return this.models.find(m => m.id === modelId);
  }

  /** 更新模型配置 */
  setModels(models: AIModelConfig[]): void {
    this.models = models;
  }

  /** 设置默认模型 */
  setDefaultModel(modelId: string): void {
    this.defaultModelId = modelId;
  }

  /**
   * 解析模型（支持 fallback）
   */
  private resolveModel(options?: GenerateOptions): { model: AIModelConfig; isFallback: boolean } {
    const requestedId = options?.modelId ?? this.defaultModelId;
    if (requestedId) {
      const model = this.models.find(m => m.id === requestedId);
      if (model) return { model, isFallback: false };
    }
    // fallback: 找默认模型或第一个可用模型
    const fallback = this.models.find(m => m.isDefault) ?? this.models[0];
    if (!fallback) {
      throw new Error('没有可用的 AI 模型配置，请先在设置中添加模型');
    }
    return { model: fallback, isFallback: !!requestedId };
  }

  /**
   * 匹配合适的 Provider
   */
  private resolveProvider(model: AIModelConfig): AIProvider {
    for (const provider of this.providers) {
      if (provider.canHandle(model)) return provider;
    }
    throw new Error(`找不到适合模型 ${model.id} (${model.provider}) 的 Provider`);
  }

  /**
   * 非流式生成
   */
  async generate(prompt: string, options?: GenerateOptions): Promise<AIResponse> {
    const { model } = this.resolveModel(options);
    const provider = this.resolveProvider(model);

    const messages: ChatMessage[] = [
      ...(options?.history ?? []),
      { role: 'user', content: prompt },
    ];

    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    // 合并外部 signal
    if (options?.signal) {
      options.signal.addEventListener('abort', () => controller.abort());
    }

    try {
      const result = await provider.generate({
        model,
        messages,
        systemInstruction: options?.systemInstruction,
        signal: controller.signal,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
      });

      return {
        text: result.text,
        model: model.id,
        usage: result.usage,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * 流式生成
   */
  async *generateStream(
    prompt: string,
    options?: GenerateStreamOptions
  ): AsyncGenerator<ProviderStreamChunk, AIResponse> {
    const { model } = this.resolveModel(options);
    const provider = this.resolveProvider(model);

    if (!provider.generateStream) {
      // fallback: 非流式
      const result = await this.generate(prompt, options);
      yield { type: 'content', text: result.text };
      return result;
    }

    const messages: ChatMessage[] = [
      ...(options?.history ?? []),
      { role: 'user', content: prompt },
    ];

    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    if (options?.signal) {
      options.signal.addEventListener('abort', () => controller.abort());
    }

    try {
      const generator = provider.generateStream({
        model,
        messages,
        systemInstruction: options?.systemInstruction,
        signal: controller.signal,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
        onReasoning: options?.onReasoning,
      });

      let result = await generator.next();
      while (!result.done) {
        yield result.value;
        result = await generator.next();
      }

      return {
        text: '', // 流式模式下文本由调用方累积
        model: model.id,
        usage: result.value?.usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * 测试模型连接
   */
  async testConnection(modelId?: string): Promise<ConnectionTestResult> {
    const startTime = Date.now();
    try {
      const model = modelId 
        ? this.models.find(m => m.id === modelId) 
        : this.getDefaultModel();
      
      if (!model) {
        return { success: false, message: '没有可用的模型配置' };
      }

      const provider = this.resolveProvider(model);
      const result = await provider.generate({
        model,
        messages: [{ role: 'user', content: 'Hello, this is a connection test.' }],
        maxTokens: 10,
      });

      const responseTime = Date.now() - startTime;
      return {
        success: true,
        message: `连接成功 (${model.name})`,
        responseTime,
        details: {
          model: model.id,
          provider: model.provider,
          tokens: result.usage,
        },
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const err = error instanceof Error ? error : new Error(String(error));
      return {
        success: false,
        message: `连接失败: ${err.message}`,
        responseTime,
        details: { error: err.message },
      };
    }
  }
}

/**
 * 创建 AI 客户端实例
 */
export function createAIClient(options: AIClientOptions): AIClient {
  return new AIClient(options);
}
