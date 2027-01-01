/**
 * 统一 CSV 解析器
 * 替代两个项目中 4 处独立的 CSV 解析实现
 */

/** CSV 解析选项 */
export interface CSVParseOptions {
  /** 分隔符，默认逗号 */
  delimiter?: string;
  /** 是否跳过 BOM 头 */
  skipBOM?: boolean;
  /** 是否跳过空行 */
  skipEmptyLines?: boolean;
  /** 是否跳过注释行（以 # 开头） */
  skipComments?: boolean;
  /** 注释前缀 */
  commentPrefix?: string;
  /** 最大列数限制 */
  maxColumns?: number;
  /** 自定义列名映射 */
  columnMapping?: Record<string, string>;
}

/** 解析后的 CSV 数据 */
export interface CSVParseResult<T extends Record<string, string> = Record<string, string>> {
  headers: string[];
  rows: T[];
  errors: string[];
  stats: {
    totalLines: number;
    parsedRows: number;
    skippedLines: number;
    commentLines: number;
  };
}

/** 默认解析选项 */
const DEFAULT_OPTIONS: Required<CSVParseOptions> = {
  delimiter: ',',
  skipBOM: true,
  skipEmptyLines: true,
  skipComments: true,
  commentPrefix: '#',
  maxColumns: 100,
  columnMapping: {},
};

/**
 * 移除 BOM 头
 */
export function removeBOM(text: string): string {
  if (text.charCodeAt(0) === 0xFEFF) {
    return text.slice(1);
  }
  return text;
}

/**
 * 解析单行 CSV
 * 支持引号包裹、转义引号、嵌套逗号
 */
export function parseCSVLine(line: string, delimiter: string = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        // 转义引号
        current += '"';
        i += 2;
      } else if (char === '"') {
        // 结束引号
        inQuotes = false;
        i++;
      } else {
        current += char;
        i++;
      }
    } else {
      if (char === '"') {
        // 开始引号
        inQuotes = true;
        i++;
      } else if (char === delimiter) {
        // 分隔符
        result.push(current.trim());
        current = '';
        i++;
      } else {
        current += char;
        i++;
      }
    }
  }

  // 添加最后一个字段
  result.push(current.trim());

  return result;
}

/**
 * 解析 CSV 内容为对象数组
 */
export function parseCSV<T extends Record<string, string> = Record<string, string>>(
  content: string,
  options: CSVParseOptions = {}
): CSVParseResult<T> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const errors: string[] = [];
  const stats = {
    totalLines: 0,
    parsedRows: 0,
    skippedLines: 0,
    commentLines: 0,
  };

  // 移除 BOM
  let text = opts.skipBOM ? removeBOM(content) : content;

  // 分割行
  const lines = text.split(/\r?\n/);
  stats.totalLines = lines.length;

  // 跳过空行和注释，找到真正的数据行
  const dataLines: string[] = [];
  let headerFound = false;
  let headers: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // 跳过空行
    if (opts.skipEmptyLines && (!line || line.length === 0)) {
      stats.skippedLines++;
      continue;
    }

    // 跳过注释行
    if (opts.skipComments && line.startsWith(opts.commentPrefix)) {
      stats.commentLines++;
      // 尝试从注释中提取元数据（如家庭组信息）
      continue;
    }

    // 第一个非空非注释行作为表头
    if (!headerFound) {
      headers = parseCSVLine(line, opts.delimiter);
      if (headers.length > opts.maxColumns) {
        errors.push(`第 ${i + 1} 行: 列数过多 (${headers.length} > ${opts.maxColumns})`);
      }
      headerFound = true;
      continue;
    }

    dataLines.push(line);
  }

  if (!headerFound) {
    errors.push('未找到表头行');
    return { headers: [], rows: [], errors, stats };
  }

  // 应用列名映射
  const mappedHeaders = headers.map(h => {
    const normalized = h.replace(/^\uFEFF/, '').trim();
    return opts.columnMapping[normalized] || normalized;
  });

  // 解析数据行
  const rows: T[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    try {
      const values = parseCSVLine(dataLines[i], opts.delimiter);

      // 列数不匹配时补齐或截断
      if (values.length !== mappedHeaders.length) {
        if (values.length < mappedHeaders.length) {
          // 补齐空列
          while (values.length < mappedHeaders.length) {
            values.push('');
          }
        } else {
          // 截断多余列
          values.length = mappedHeaders.length;
        }
      }

      // 构建对象
      const row: Record<string, string> = {};
      for (let j = 0; j < mappedHeaders.length; j++) {
        row[mappedHeaders[j]] = values[j];
      }

      rows.push(row as T);
      stats.parsedRows++;
    } catch (err) {
      errors.push(`第 ${i + 1} 行解析失败: ${err instanceof Error ? err.message : String(err)}`);
      stats.skippedLines++;
    }
  }

  return { headers: mappedHeaders, rows, errors, stats };
}

/**
 * 检测 CSV 是否包含指定列
 */
export function hasColumns(headers: string[], requiredColumns: string[]): boolean {
  return requiredColumns.every(col => headers.includes(col));
}

/**
 * 检测 CSV 是否为 Steam 28列游戏数据格式
 */
export function isSteamGameCSV(headers: string[]): boolean {
  const required = ['appid'];
  const optional = ['名称', '好评率', '评论数', '折扣', '国区价格', '史低价'];
  return hasColumns(headers, required) && optional.some(col => headers.includes(col));
}

/**
 * 检测 CSV 是否为游玩时长格式
 */
export function isPlaytimeCSV(headers: string[]): boolean {
  const required = ['AppID'];
  const optional = ['名称', '总游玩时长(分钟)', '总游玩时长(小时)', '最近两周(分钟)'];
  return hasColumns(headers, required) && optional.some(col => headers.includes(col));
}

/**
 * 检测 CSV 是否为许可记录格式
 */
export function isLicenseCSV(headers: string[]): boolean {
  const required = ['Date', 'Name'];
  const optional = ['Category', 'Details'];
  return hasColumns(headers, required) && optional.some(col => headers.includes(col));
}

/**
 * 检测 CSV 是否为消费历史格式
 */
export function isHistoryCSV(headers: string[]): boolean {
  const required = ['日期', '物品'];
  const optional = ['操作类型', '分类', '总金额'];
  return hasColumns(headers, required) && optional.some(col => headers.includes(col));
}

/**
 * 检测 CSV 是否为新游戏库数据库格式
 * Headers: AppID,GameName,PlaytimeHours,IsOwned,Owners,OwnerCount,AcquiredTime,Publisher,Series
 */
export function isGameLibraryCSV(headers: string[]): boolean {
  const required = ['AppID'];
  const optional = ['GameName', 'PlaytimeHours', 'IsOwned', 'Owners', 'OwnerCount', 'AcquiredTime', 'Publisher', 'Series'];
  return hasColumns(headers, required) && optional.filter(col => headers.includes(col)).length >= 2;
}

/**
 * 检测 CSV 是否为家庭组格式
 */
export function isFamilyCSV(content: string): boolean {
  return content.includes('# 家庭组:') || content.includes('# 成员数:');
}
