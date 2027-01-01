import { loadSetting } from '../store';
import { getOrCreateTranslation } from '../lib/ai-translation-cache';

export interface AIAnalysisResult {
  summary: string;
  insights: string[];
  recommendations: string[];
}

// ─── 游戏库深度分析类型 ────────────────────────────────────────

export interface LibraryBasicStats {
  totalGames: number;
  totalHours: number;
  avgHours: number;
}

export interface LibraryPlayHabits {
  topGames: { name: string; hours: number }[];
  over100hCount: number;
  dustCollectorsCount: number;
  dustRate: number;
  recentGames: { name: string; hours: number }[];
}

export interface LibraryTagItem {
  tag: string;
  count: number;
}

export interface LibraryValueAnalysis {
  totalSpent: number;
  totalPlayedHours: number;
  costPerHour: number;
}

export interface LibraryAnalysisData {
  basic: LibraryBasicStats;
  habits: LibraryPlayHabits;
  tags: LibraryTagItem[];
  value: LibraryValueAnalysis;
}

export interface LibraryAnalysisResult {
  /** 完整分析报告（五维度拼接文本） */
  fullReport: string;
  /** 各维度分段内容 */
  sections: { title: string; content: string }[];
  /** 一句话总结 */
  oneLiner: string;
}

// ─── 提示词构建 ──────────────────────────────────────────────

function buildLibraryAnalysisPrompt(data: LibraryAnalysisData): string {
  const recentGamesText = data.habits.recentGames.length > 0
    ? data.habits.recentGames.map((g) => `${g.name}(${g.hours}h)`).join('、')
    : '暂无近期游玩记录';

  const topGamesText = data.habits.topGames
    .slice(0, 10)
    .map((g, i) => `${i + 1}. ${g.name}: ${g.hours}小时`)
    .join('\n');

  const tagsText = data.tags.length > 0
    ? data.tags.map((t) => `- ${t.tag}: ${t.count}款`).join('\n')
    : '- 暂无标签数据';

  return `你是一位资深的Steam游戏库分析师，擅长以幽默犀利又不失温度的口吻，对玩家的Steam游戏库进行深度画像分析。你的文风轻松俏皮，善用网络梗和emoji，评价要一针见血但不伤人。

【重要格式要求】
- 禁止使用任何Markdown格式符号（不要用 星号星号加粗星号星号、井号标题、减号列表、反引号代码块反引号、大于号引用 等）
- 直接输出纯文本，用【】标注五个维度的标题即可
- 数据用中文数字或阿拉伯数字直接写在句子里，不要加粗或特殊标记
- 换行用普通换行，不要用Markdown的列表符号

玩家游戏库数据

基础统计
- 游戏总数：${data.basic.totalGames} 款
- 总游玩时长：${data.basic.totalHours} 小时
- 平均每款时长：${data.basic.avgHours} 小时

游玩习惯
- 超100小时游戏：${data.habits.over100hCount} 款
- 吃灰游戏（<10小时）：${data.habits.dustCollectorsCount} 款，吃灰率 ${data.habits.dustRate}%
- 最近两周游玩：${recentGamesText}

Top游戏时长排行
${topGamesText}

游戏标签偏好
${tagsText}

性价比数据
- 总花费估算：¥${data.value.totalSpent.toFixed(2)}
- 总游玩时长：${data.value.totalPlayedHours.toFixed(1)}小时
- 平均每小时成本：¥${data.value.costPerHour.toFixed(2)}

📝 输出要求

请严格按以下五个维度输出分析报告（用【】标注标题），文风幽默犀利，善用网络梗和emoji：

【库存概况】
统计概况 + 玩家类型定性（如"仓鼠型收藏家"、"硬核肝帝"、"佛系休闲党"等） + 平均时长被哪些游戏拉高/拉低，要给出具体数据

【游玩习惯分析】
超百小时游戏占比 + 吃灰率深度分析（类比"买了健身房年卡只去了3次"等生活化比喻）+ 近期活跃度判断 + 指出真正的"心头好"游戏

【游戏偏好画像】
核心标签解读 + 品类偏好分析 + 性格推断（适度玩梗，比如"一边种田一边开黑的社恐兼社牛"、"表面佛系实则硬核的策略老炮"等）

【库存亮点与槽点】
亮点：品味独到之处、高性价比游戏、隐藏宝藏
槽点：吃灰重灾区、重复购买同类游戏、工具软件占时长等
各列2-3条，用✅和❌标注

【一句话总结】
用一句幽默精辟的话概括这位玩家，格式："这是一个把XX当主职、XX当副业、XX当精神寄托的______型玩家。"

注意：
- 数据引用要具体（如"55款<10小时"、"近400小时"）
- 避免过于恶毒的嘲讽，保持友好调侃的边界
- 适当使用emoji增加趣味性
- 每个维度控制在3-5句话，简洁有力
- 再次强调：不要使用任何Markdown格式，直接输出纯文本`;
}

// ─── Markdown 符号清理 ────────────────────────────────────────

/**
 * 清理文本中残留的 Markdown 格式符号
 * 即使提示词明确要求纯文本，部分 LLM 仍可能输出 Markdown，此处做兜底清理
 */
function stripMarkdown(text: string): string {
  return text
    // 移除标题符号 (# ## ### #### 等)
    .replace(/^#{1,6}\s+/gm, '')
    // 移除加粗 (**text** 或 __text__)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    // 移除斜体 (*text* 或 _text_)
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, '$1')
    // 移除行内代码 (`text`)
    .replace(/`([^`]+)`/g, '$1')
    // 移除代码块 (```...```)
    .replace(/```[\s\S]*?```/g, (match) => match.replace(/```\w*\n?/g, '').trim())
    // 移除引用 (> text)
    .replace(/^>\s*/gm, '')
    // 移除无序列表前缀 (- 或 * 开头)
    .replace(/^[\s]*[-*]\s+/gm, '')
    // 移除有序列表前缀 (1. 2. 等)
    .replace(/^[\s]*\d+\.\s+/gm, '')
    // 移除链接格式 [text](url)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // 移除图片格式 ![alt](url)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    // 移除水平线 (--- 或 ***)
    .replace(/^[-*_]{3,}\s*$/gm, '')
    // 清理多余空行（保留最多2个连续换行）
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ─── 解析五维度结果 ─────────────────────────────────────────

function parseLibraryReport(text: string): { sections: { title: string; content: string }[]; oneLiner: string } {
  const sections: { title: string; content: string }[] = [];
  let oneLiner = '';

  // 按【】标题分段
  const regex = /【(.+?)】/g;
  const matches: { title: string; index: number; fullMatch: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    matches.push({ title: m[1], index: m.index, fullMatch: m[0] });
  }

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i].fullMatch.length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const rawContent = text.slice(start, end).trim();
    // 清理残留的 Markdown 格式符号
    const content = stripMarkdown(rawContent);
    const title = matches[i].title;

    sections.push({ title, content });

    if (title === '一句话总结') {
      oneLiner = content;
    }
  }

  // 如果解析失败，兜底
  if (sections.length === 0) {
    sections.push({ title: 'AI 分析报告', content: text });
  }
  if (!oneLiner) {
    const summarySection = sections.find((s) => s.title === '一句话总结');
    oneLiner = summarySection?.content || '分析完成，请查看上方报告。';
  }

  return { sections, oneLiner };
}

// ─── AIService ────────────────────────────────────────────────

export class AIService {
  private apiKey: string | null = null;
  private provider: 'openai' | 'gemini' = 'openai';
  private geminiApiKey: string | null = null;
  private apiEndpoint: string = 'https://api.openai.com/v1';
  private modelName: string = 'gpt-4o-mini';

  async loadApiKey(): Promise<void> {
    const stored = await loadSetting('app-settings');
    if (stored && typeof stored === 'object') {
      const s = stored as Record<string, unknown>;
      // 兼容新版分组式和旧版平铺式
      if ('steam' in s && typeof s.steam === 'object') {
        // 新格式
        const ai = (s as { ai?: Record<string, unknown> }).ai;
        if (ai) {
          this.apiKey = typeof ai.openaiApiKey === 'string' ? ai.openaiApiKey : null;
          this.geminiApiKey = typeof ai.geminiApiKey === 'string' ? ai.geminiApiKey : null;
          if (ai.provider === 'openai' || ai.provider === 'gemini') {
            this.provider = ai.provider;
          }
          if (typeof ai.apiEndpoint === 'string' && ai.apiEndpoint) {
            this.apiEndpoint = ai.apiEndpoint;
          }
          if (typeof ai.modelName === 'string' && ai.modelName) {
            this.modelName = ai.modelName;
          }
        }
      } else {
        // 旧格式兼容
        this.apiKey = typeof s.openaiApiKey === 'string' ? s.openaiApiKey : null;
        this.geminiApiKey = typeof s.geminiApiKey === 'string' ? s.geminiApiKey : null;
        if (s.aiProvider === 'openai' || s.aiProvider === 'gemini') {
          this.provider = s.aiProvider;
        }
      }
    }
  }

  /**
   * 旧版简单分析（兼容已有调用）
   */
  async analyzeGameData(gameData: unknown): Promise<AIAnalysisResult> {
    if (!this.apiKey && !this.geminiApiKey) {
      return {
        summary: '请在设置中配置 OpenAI 或 Gemini API Key 以启用 AI 分析功能',
        insights: [],
        recommendations: [],
      };
    }

    try {
      const text = await this.callLLM(
        '你是一个 Steam 游戏数据分析助手。请分析用户的游戏数据并提供洞察。输出纯文本，不要使用Markdown格式符号。',
        JSON.stringify(gameData),
      );
      return { summary: text, insights: [], recommendations: [] };
    } catch {
      return { summary: 'AI 分析失败，请稍后重试', insights: [], recommendations: [] };
    }
  }

  /**
   * 游戏库深度分析（五维度犀利评价）
   */
  async analyzeLibrary(data: LibraryAnalysisData): Promise<LibraryAnalysisResult> {
    const hasKey = (this.provider === 'gemini' ? this.geminiApiKey : this.apiKey) || this.apiKey || this.geminiApiKey;
    if (!hasKey) {
      const fallbackText = '⚠️ 请先在「设置」页配置 OpenAI 或 Gemini API Key，才能启用 AI 游戏库深度分析功能。';
      return {
        fullReport: fallbackText,
        sections: [{ title: '提示', content: fallbackText }],
        oneLiner: '请先配置 API Key',
      };
    }

    const prompt = buildLibraryAnalysisPrompt(data);

    try {
      const text = await this.callLLM(
        '你是一位资深的Steam游戏库分析师，文风幽默犀利，善用网络梗和emoji。严格要求：输出纯文本，禁止使用任何Markdown格式符号（如**加粗**、##标题、-列表、```代码块```等），只用【】标注标题。',
        prompt,
      );
      const cleaned = stripMarkdown(text);
      const { sections, oneLiner } = parseLibraryReport(cleaned);
      return { fullReport: cleaned, sections, oneLiner };
    } catch (e) {
      const msg = e instanceof Error ? e.message : '未知错误';
      return {
        fullReport: `AI 分析请求失败：${msg}`,
        sections: [{ title: '错误', content: `请求失败：${msg}` }],
        oneLiner: '分析失败，请稍后重试',
      };
    }
  }

  // ─── 底层 LLM 调用（支持 OpenAI / Gemini）──────────────────

  private async callLLM(systemPrompt: string, userPrompt: string): Promise<string> {
    if (this.provider === 'gemini' && this.geminiApiKey) {
      return this.callGemini(systemPrompt, userPrompt);
    }
    if (this.apiKey) {
      return this.callOpenAI(systemPrompt, userPrompt);
    }
    // fallback：哪个有 key 用哪个
    if (this.geminiApiKey) {
      return this.callGemini(systemPrompt, userPrompt);
    }
    throw new Error('未配置任何 AI API Key');
  }

  private async callOpenAI(systemPrompt: string, userPrompt: string): Promise<string> {
    const endpoint = this.apiEndpoint.replace(/\/+$/, '');
    const res = await fetch(`${endpoint}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.85,
        max_tokens: 2500,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`API 错误 ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  private async callGemini(systemPrompt: string, userPrompt: string): Promise<string> {
    const endpoint = this.apiEndpoint.replace(/\/+$/, '');
    const res = await fetch(
      `${endpoint}/${this.modelName}:generateContent?key=${this.geminiApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.85, maxOutputTokens: 2500 },
        }),
      },
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API 错误 ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  /**
   * 测试 AI 连接
   */
  async testConnection(): Promise<{ success: boolean; message: string; responseTime?: number }> {
    const startTime = Date.now();
    try {
      await this.loadApiKey();
      const hasKey = (this.provider === 'gemini' ? this.geminiApiKey : this.apiKey) || this.apiKey || this.geminiApiKey;
      if (!hasKey) {
        return { success: false, message: '未配置 API Key' };
      }
      await this.callLLM('你好', '请回复"连接成功"');
      return { success: true, message: '连接成功', responseTime: Date.now() - startTime };
    } catch (e) {
      const msg = e instanceof Error ? e.message : '未知错误';
      return { success: false, message: `连接失败: ${msg}`, responseTime: Date.now() - startTime };
    }
  }

  /**
   * 带缓存的 AI 翻译
   * 使用 ai_translation_cache 表缓存翻译结果，避免重复调用 LLM
   */
  async translateWithCache(sourceText: string, targetLang: string): Promise<string> {
    await this.loadApiKey();

    return getOrCreateTranslation(
      sourceText,
      targetLang,
      this.modelName,
      async () => {
        const systemPrompt = 'You are a professional translator. Translate the user\'s text accurately and concisely.';
        const userPrompt = `Translate the following text to ${targetLang}: ${sourceText}`;
        return this.callLLM(systemPrompt, userPrompt);
      },
    );
  }
}

