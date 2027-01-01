/**
 * AI 客户端类型定义
 * 
 * 本文件定义了 Steam 游戏分析 AI 客户端所需的所有类型，
 * 针对 Steam 游戏分析场景进行了适配。
 */

/**
 * AI 提供商类型
 * 支持 OpenAI 和 Gemini 两种主流 AI 服务提供商
 */
export type AIProvider = 'openai' | 'gemini';

/**
 * AI 模型配置接口
 * 用于配置单个 AI 模型的连接和行为参数
 */
export interface AIModelConfig {
  /** 模型唯一标识符 */
  id: string;
  
  /** 模型显示名称，用于 UI 展示 */
  name: string;
  
  /** AI 服务提供商 */
  provider: AIProvider;
  
  /** API 密钥，用于身份验证 */
  apiKey: string;
  
  /** API 基础 URL，支持自定义端点（如代理或私有部署） */
  baseUrl?: string;
  
  /** 模型名称，如 'gpt-4'、'gemini-pro' 等 */
  modelName: string;
  
  /** 生成温度参数，控制输出的随机性，范围 0-2 */
  temperature?: number;
  
  /** 最大生成 token 数量 */
  maxTokens?: number;
  
  /** 是否为默认模型，客户端初始化时自动选择 */
  isDefault?: boolean;
}

/**
 * AI 客户端初始化选项
 * 用于配置 AI 客户端实例的全局行为
 */
export interface AIClientOptions {
  /** 可用的模型配置列表 */
  models: AIModelConfig[];
  
  /** 默认使用的模型 ID，若未指定则使用标记为 isDefault 的模型 */
  defaultModelId?: string;
  
  /** 请求超时时间（毫秒），默认 30000ms */
  timeout?: number;
}

/**
 * 生成选项接口
 * 控制单次 AI 生成请求的行为
 */
export interface GenerateOptions {
  /** 指定使用的模型 ID，覆盖默认模型 */
  modelId?: string;
  
  /** 本次请求的温度参数，覆盖模型默认配置 */
  temperature?: number;
  
  /** 本次请求的最大 token 数，覆盖模型默认配置 */
  maxTokens?: number;
  
  /** 系统指令，用于设定 AI 的行为和角色 */
  systemInstruction?: string;
  
  /** 用于取消请求的 AbortSignal */
  signal?: AbortSignal;
  
  /** 历史对话消息，用于多轮对话场景 */
  history?: ChatMessage[];
  
  /** 本次请求的超时时间（毫秒），覆盖客户端默认配置 */
  timeoutMs?: number;
}

/**
 * 流式生成选项接口
 * 继承基础生成选项，增加推理过程回调
 */
export interface GenerateStreamOptions extends GenerateOptions {
  /** 推理过程回调函数，用于接收 AI 的思考过程 */
  onReasoning?: (reasoning: string) => void;
}

/**
 * 聊天消息接口
 * 表示对话中的单条消息
 */
export interface ChatMessage {
  /** 消息角色：用户、助手或系统 */
  role: 'user' | 'assistant' | 'system';
  
  /** 消息内容 */
  content: string;
}

/**
 * Token 使用量接口
 * 记录 API 调用消耗的 token 数量
 */
export interface TokenUsage {
  /** 提示词消耗的 token 数 */
  promptTokens: number;
  
  /** 生成内容消耗的 token 数 */
  completionTokens: number;
  
  /** 总消耗 token 数 */
  totalTokens: number;
}

/**
 * AI 响应接口
 * 封装 AI 生成的响应数据
 */
export interface AIResponse {
  /** 生成的文本内容 */
  text: string;
  
  /** 使用的模型标识 */
  model: string;
  
  /** token 使用统计 */
  usage: TokenUsage;
}

/**
 * AI 分析类型
 * 定义 Steam 游戏分析支持的所有分析维度
 */
export type AIAnalysisType =
  | 'library'        // 游戏库整体分析
  | 'game'           // 单款游戏深度分析
  | 'comparison'     // 多款游戏对比分析
  | 'genre'          // 游戏类型偏好分析
  | 'trend'          // 游戏趋势分析
  | 'recommendation' // 游戏推荐分析
  | 'radar';         // 雷达图维度分析

/**
 * 连接测试结果接口
 * 用于验证 AI 模型连接是否正常
 */
export interface ConnectionTestResult {
  /** 测试是否成功 */
  success: boolean;
  
  /** 测试结果消息 */
  message: string;
  
  /** 响应时间（毫秒），仅测试成功时有值 */
  responseTime?: number;
  
  /** 附加详情，如模型信息、错误堆栈等 */
  details?: Record<string, unknown>;
}