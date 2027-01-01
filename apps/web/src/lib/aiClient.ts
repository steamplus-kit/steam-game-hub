/**
 * AI 客户端公共模块
 *
 * 为 aiPersonaService / aiPricePredict 提供:
 *   - 统一的 AI 配置读取(getAiConfig)
 *   - 统一的 API 调用(callAiApi, 支持 OpenAI / Gemini)
 */

import { loadSetting, useUserSettingsStore } from '../store';

interface AiConfig {
  openaiApiKey?: string;
  geminiApiKey?: string;
  provider?: 'openai' | 'gemini';
  apiEndpoint?: string;
  modelName?: string;
}

/**
 * 从设置读取 AI 配置
 *
 * 优先级:
 *   1. userSettingsStore(明文,新 store,已解密)
 *   2. settingsStore 的 app-settings.ai 分组(legacy 兼容)
 *   3. settingsStore 的 app-settings 平铺根字段(更老的版本)
 */
export async function getAiConfig(): Promise<AiConfig> {
  // 1. 新 store
  const mem = useUserSettingsStore.getState().current;
  if (mem) {
    return {
      openaiApiKey: mem.openaiApiKey,
      geminiApiKey: mem.geminiApiKey,
      provider: mem.aiProvider,
      apiEndpoint: mem.aiEndpoint,
      modelName: mem.aiModel,
    };
  }

  // 2/3. 旧 settings
  try {
    const stored = (await loadSetting('app-settings')) as
      | { ai?: Record<string, unknown> }
      | Record<string, unknown>
      | null;
    if (!stored || typeof stored !== 'object') return {};
    if ('ai' in stored && typeof (stored as Record<string, unknown>).ai === 'object') {
      return (stored as { ai: Record<string, unknown> }).ai as AiConfig;
    }
    return stored as AiConfig;
  } catch {
    return {};
  }
}

/** 调用 AI API(OpenAI 兼容 / Gemini) */
export async function callAiApi(
  prompt: string,
  ai: AiConfig,
  apiKey: string,
  options?: { temperature?: number; maxTokens?: number },
): Promise<string> {
  const endpoint = ai.apiEndpoint || 'https://api.openai.com/v1/chat/completions';
  const model = ai.modelName || 'gpt-4o-mini';
  const isGemini = ai.provider === 'gemini' || endpoint.includes('generativelanguage');
  const temperature = options?.temperature ?? 0.6;
  const maxTokens = options?.maxTokens ?? 2048;

  if (isGemini) {
    // 保留用户自定义 endpoint 上的已有 query 参数
    const sep = endpoint.includes('?') ? '&' : '?';
    const url = `${endpoint}${sep}key=${apiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      }),
    });
    if (!response.ok) throw new Error(`Gemini API ${response.status}`);
    const data = await response.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature,
      max_tokens: maxTokens,
    }),
  });

  if (!response.ok) throw new Error(`AI API ${response.status}`);
  const data = await response.json();
  return data?.choices?.[0]?.message?.content || '';
}
