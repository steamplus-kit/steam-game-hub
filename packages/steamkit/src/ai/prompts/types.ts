/**
 * Steam Kit - Prompt Template Types
 *
 * 定义提示词模板系统的核心类型
 */

/** 提示词消息角色 */
export type PromptRole = 'system' | 'user';

/** 提示词消息 */
export interface PromptMessage {
  role: PromptRole;
  content: string;
}

/** 提示词模板 */
export interface PromptTemplate {
  /** 模板唯一标识 */
  id: string;
  /** 模板名称 */
  name: string;
  /** 模板描述 */
  description: string;
  /** 构建提示词消息的函数 */
  build: (...args: any[]) => PromptMessage[];
}

/** 提示词注册表 */
export interface PromptRegistry {
  [key: string]: PromptTemplate;
}
