/**
 * 名称标准化工具
 * 统一两个项目中的名称归一化逻辑
 *
 * 提供两套算法：
 * - 原版（Levenshtein 系）：normalizeName + calculateSimilarity，analytics 默认使用
 * - 融合版（Jaccard 系）：normalizeNameFused + calculateSimilarityFused，library 默认使用
 *   融合 library dataLinkage 与 gameMatcher 两处算法的优点
 */

// ═══ 原版算法（analytics 兼容，勿改） ═══

/**
 * 标准化游戏名称（原版）
 * 用于匹配和比较
 *
 * 类型加宽：接受 string | undefined | null，适配调用方传入可选名称的场景；
 * 后续新版 data-core 将内置此加宽。
 */
export function normalizeName(name: string | undefined | null): string {
  if (!name) return '';

  return name
    .toLowerCase()                           // 转小写
    .replace(/[®™©]/g, '')                   // 移除商标符号
    .replace(/\b(the|a|an)\b/g, '')          // 移除冠词
    .replace(/[^a-z0-9\u4e00-\u9fa5\s]/g, '') // 只保留字母、数字、中文、空格
    .replace(/\s+/g, ' ')                    // 合并多个空格
    .trim();
}

/**
 * 计算两个字符串的相似度（原版）
 * 使用 Levenshtein 距离算法
 */
export function calculateSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  if (str1 === str2) return 1;

  const len1 = str1.length;
  const len2 = str2.length;

  // 创建距离矩阵
  const dp: number[][] = Array(len1 + 1)
    .fill(null)
    .map(() => Array(len2 + 1).fill(0));

  // 初始化边界
  for (let i = 0; i <= len1; i++) dp[i][0] = i;
  for (let j = 0; j <= len2; j++) dp[0][j] = j;

  // 计算距离
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,      // 删除
        dp[i][j - 1] + 1,      // 插入
        dp[i - 1][j - 1] + cost // 替换
      );
    }
  }

  const maxLen = Math.max(len1, len2);
  if (maxLen === 0) return 1;

  return 1 - dp[len1][len2] / maxLen;
}

// ═══ 融合算法（library 默认） ═══

/**
 * 标准化游戏名称（融合版）
 * 融合 library dataLinkage.normalize 与 gameMatcher.normalizeGameName 的优点：
 * - 转小写
 * - 移除商标符号 ®™©
 * - 移除括号内容 (...) [...]（来自 gameMatcher，处理"DLC 名(原版)"等）
 * - 替换标点 :-_–— 为空格（来自 gameMatcher，保留词边界）
 * - 只保留字母、数字、中文、空格（来自 core 原版，过滤杂字符）
 * - 合并空格 + trim
 * - 不移除冠词（library 特性，保留完整名称信息）
 */
export function normalizeNameFused(name: string | undefined | null): string {
  if (!name) return '';

  return name
    .toLowerCase()
    .replace(/[®™©]/g, '')
    .replace(/\([^)]*\)/g, '')               // 移除圆括号内容
    .replace(/\[[^\]]*\]/g, '')              // 移除方括号内容
    .replace(/[:\-_–—]/g, ' ')               // 标点替换为空格
    .replace(/[^a-z0-9\u4e00-\u9fa5\s]/g, '') // 只保留字母数字中文空格
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 计算两个字符串的相似度（融合版）
 * 采用 library dataLinkage.calcSimilarity 的 Jaccard-like 算法：
 * - 标准化后完全相同 → 1
 * - 一方包含另一方 → 0.9（子串包含加分，处理简称/全称）
 * - 否则按字符交集计算 Jaccard 相似度
 *
 * 相比 Levenshtein 的优势：O(m+n) 时间复杂度，中文游戏名匹配率更高
 */
export function calculateSimilarityFused(str1: string | undefined, str2: string | undefined): number {
  if (!str1 || !str2) return 0;

  const s1 = str1.toLowerCase().trim();
  const s2 = str2.toLowerCase().trim();

  if (s1 === s2) return 1;
  if (!s1 || !s2) return 0;

  // 子串包含加分（处理 "GTA" vs "Grand Theft Auto V" 等简称场景）
  if (s1.includes(s2) || s2.includes(s1)) return 0.9;

  // Jaccard-like：字符交集 / 字符并集
  const charsA = s1.split('');
  const charsB = s2.split('');
  const setB = new Set(charsB);
  const common = charsA.filter(c => setB.has(c)).length;
  return common / Math.max(s1.length, s2.length);
}

/**
 * 从物品名称提取折扣百分比
 * 例如 "游戏名 -50%" -> 50
 */
export function extractDiscountFromName(name: string): number | null {
  if (!name) return null;

  const match = name.match(/-?(\d+)%/);
  if (match) {
    const discount = parseInt(match[1], 10);
    if (discount >= 0 && discount <= 100) {
      return discount;
    }
  }

  return null;
}

/**
 * 清理游戏名称中的多余信息
 * 移除折扣、版本号、DLC 标记等
 */
export function cleanGameName(name: string): string {
  if (!name) return '';

  return name
    .replace(/-?\d+%/g, '')                    // 移除折扣
    .replace(/\b(DLC|dlc|Expansion|Pack)\b/g, '') // 移除 DLC 标记
    .replace(/\b(v?\d+\.\d+(\.\d+)?)\b/g, '') // 移除版本号
    .replace(/\s+/g, ' ')                      // 合并空格
    .trim();
}

/**
 * 生成搜索关键词
 * 用于模糊匹配
 */
export function generateSearchQuery(name: string): string {
  return normalizeName(name)
    .replace(/\s+/g, '')  // 移除所有空格
    .substring(0, 50);    // 限制长度
}
