/**
 * AI 提供商（Provider）接口定义
 *
 * 定义了统一的传输层/提供商抽象，所有具体的 AI 服务提供商
 * （如 OpenAI、Gemini）均需实现此接口。
 */

import type { AIModelConfig, ChatMessage, TokenUsage } from '../client/types.js';

/**
 * AI 提供商接口
 *
 * 每个提供商负责管理与特定 AI 后端的通信，
 * 包括模型路由判断、同步/流式生成等核心能力。
 */
export interface AIProvider {
  /** 提供商唯一标识符，如 'openai'、'gemini' */
  readonly id: string;

  /**
   * 判断当前提供商是否能处理指定模型
   * @param model 模型配置
   * @returns 如果能处理返回 true
   */
  canHandle(model: AIModelConfig): boolean;

  /**
   * 同步生成（非流式）
   * @param params 生成参数
   * @returns 生成结果，包含文本和 token 用量
   */
  generate(params: ProviderGenerateParams): Promise<ProviderGenerateResult>;

  /**
   * 流式生成
   * @param params 流式生成参数
   * @returns 异步生成器，逐块产出内容，最终返回完整结果
   */
  generateStream(
    params: ProviderStreamParams,
  ): AsyncGenerator<ProviderStreamChunk, ProviderGenerateResult>;
}

/**
 * 同步生成请求参数
 */
export interface ProviderGenerateParams {
  /** 目标模型配置 */
  model: AIModelConfig;

  /** 对话消息列表 */
  messages: ChatMessage[];

  /** 系统指令（system prompt），用于设定 AI 行为和角色 */
  systemInstruction?: string;

  /** 用于取消请求的 AbortSignal */
  signal?: AbortSignal;

  /** 生成温度，控制输出随机性（0-2） */
  temperature?: number;

  /** 最大生成 token 数 */
  maxTokens?: number;
}

/**
 * 同步生成返回结果
 */
export interface ProviderGenerateResult {
  /** 生成的文本内容 */
  text: string;

  /** token 使用统计 */
  usage: TokenUsage;
}

/**
 * 流式生成请求参数
 * 继承同步参数，增加推理过程回调
 */
export interface ProviderStreamParams extends ProviderGenerateParams {
  /**
   * 推理过程回调
   * 部分模型（如 DeepSeek R1）会在正式回复前输出思考过程，
   * 通过此回调可实时获取推理内容。
   */
  onReasoning?: (chunk: string) => void;
}

/**
 * 流式生成产出的单个数据块
 */
export interface ProviderStreamChunk {
  /**
   * 数据块类型：
   * - 'content'   : 正文内容片段
   * - 'reasoning' : 推理/思考过程片段
   * - 'error'     : 错误信息
   */
  type: 'content' | 'reasoning' | 'error';

  /** 文本内容（content / reasoning / error 类型均可能携带） */
  text?: string;
}
