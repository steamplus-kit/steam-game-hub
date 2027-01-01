/**
 * AI JSON 鲁棒解析器
 *
 * 处理 AI 返回的常见问题:
 *  1. think 块(尖括号包裹)
 *  2. markdown 围栏代码块
 *  3. 尾部多余的 }, ]
 *  4. 单行注释
 *  5. 块注释
 *  6. 未闭合字符串
 *  7. trailing comma
 *  8. 单引号(字段名)
 */

export function safeParseAiJson<T = unknown>(content: string, expectKey?: '{' | '['): T | null {
  if (!content) return null;
  let text = content;

  // 1. 去除 <think>...</think>
  text = text.replace(/<think>[\s\S]*?<\/think>/g, '');

  // 2. 剥离 markdown 代码块
  text = text.replace(/```(?:json)?\s*([\s\S]*?)```/g, '$1');

  // 3. 提取最外层 JSON
  let startIdx = -1;
  if (expectKey === '{') {
    startIdx = text.indexOf('{');
  } else if (expectKey === '[') {
    startIdx = text.indexOf('[');
  } else {
    const braceIdx = text.indexOf('{');
    const bracketIdx = text.indexOf('[');
    startIdx =
      braceIdx === -1 ? bracketIdx : bracketIdx === -1 ? braceIdx : Math.min(braceIdx, bracketIdx);
  }
  if (startIdx === -1) return null;

  // 4. 括号配对法找匹配闭合位置
  const open = text[startIdx];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escape = false;
  let endIdx = -1;
  for (let i = startIdx; i < text.length; i++) {
    const c = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\' && inString) {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }
  if (endIdx === -1) return null;
  let json = text.substring(startIdx, endIdx + 1);

  // 5. 清理常见错误
  // 5.1 移除尾部多余的 }, ]
  json = json.replace(/[}\]]\s*[,}\]]+\s*$/, '$1');

  // 5.2 移除 // 单行注释(不在字符串内)
  json = removeLineComments(json);

  // 5.3 移除 /* */ 块注释
  json = json.replace(/\/\*[\s\S]*?\*\//g, '');

  // 5.4 修复未闭合字符串
  const quoteCount = (json.match(/(?<!\\)"/g) || []).length;
  if (quoteCount % 2 !== 0) {
    json = json.replace(/[,}\]]\s*$/, '$1"');
  }

  // 5.5 修复 trailing comma
  json = json.replace(/,(\s*[}\]])/g, '$1');

  // 5.6 修复单引号为双引号(仅字段名位置)
  json = json.replace(/'([^']+?)'\s*:/g, '"$1":');

  // 6. 解析
  try {
    return JSON.parse(json) as T;
  } catch {
    // 7. 二次尝试:激进清理
    try {
      const aggressive = json
        .replace(/[\u0000-\u001F]+/g, ' ')
        .replace(/\n\s*\n/g, '\n');
      return JSON.parse(aggressive) as T;
    } catch {
      return null;
    }
  }
}

function removeLineComments(text: string): string {
  let result = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (escape) {
      result += c;
      escape = false;
      continue;
    }
    if (c === '\\' && inString) {
      result += c;
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      result += c;
      continue;
    }
    if (!inString && c === '/' && text[i + 1] === '/') {
      // 跳过到行尾
      while (i < text.length && text[i] !== '\n') i++;
      if (i < text.length) result += '\n';
      continue;
    }
    result += c;
  }
  return result;
}
