/**
 * CSV 多区域价格导入服务
 *
 * 解析 ALL.csv 格式的多区域价格数据，返回结构化的价格记录。
 * CSV 中所有价格均已转换为 CNY，"锁区" 表示该区域不可用。
 *
 * 列结构：
 * AppID, 游戏名, STEAM商品页, 折扣, 好评率, 评论数, 最低价区, 国区差价,
 * 中国（CNY）, 俄罗斯（RUB）, 哈萨克斯坦（KZT）, 乌克兰（UAH）,
 * 南亚（South Asia - USD）, 土耳其（USD）, 阿根廷（USD）, 阿塞拜疆（USD）,
 * 越南（VND）, 印尼（IDR）, 印度（INR）, 巴西（BRL）, 智利（CLP）,
 * 日本（JPY）, 中国香港（HKD）, 菲律宾（PHP）
 */

// ── 区域列名 → 区域代码映射 ──

export const REGION_COLUMN_MAP: Record<string, string> = {
  '中国（CNY）': 'CN',
  '俄罗斯（RUB）': 'RU',
  '哈萨克斯坦（KZT）': 'KZ',
  '乌克兰（UAH）': 'UA',
  '南亚（South Asia - USD）': 'SA',
  '土耳其（USD）': 'TR',
  '阿根廷（USD）': 'AR',
  '阿塞拜疆（USD）': 'AZ',
  '越南（VND）': 'VN',
  '印尼（IDR）': 'ID',
  '印度（INR）': 'IN',
  '巴西（BRL）': 'BR',
  '智利（CLP）': 'CL',
  '日本（JPY）': 'JP',
  '中国香港（HKD）': 'HK',
  '菲律宾（PHP）': 'PH',
};

/** 区域代码 → 中文名称 */
export const REGION_NAME_MAP: Record<string, string> = {
  CN: '中国',
  RU: '俄罗斯',
  KZ: '哈萨克斯坦',
  UA: '乌克兰',
  SA: '南亚',
  TR: '土耳其',
  AR: '阿根廷',
  AZ: '阿塞拜疆',
  VN: '越南',
  ID: '印尼',
  IN: '印度',
  BR: '巴西',
  CL: '智利',
  JP: '日本',
  HK: '中国香港',
  PH: '菲律宾',
};

/** 区域代码 → 国旗 Emoji */
export const REGION_FLAG_MAP: Record<string, string> = {
  CN: '🇨🇳', RU: '🇷🇺', KZ: '🇰🇿', UA: '🇺🇦', SA: '🌏',
  TR: '🇹🇷', AR: '🇦🇷', AZ: '🇦🇿', VN: '🇻🇳', ID: '🇮🇩',
  IN: '🇮🇳', BR: '🇧🇷', CL: '🇨🇱', JP: '🇯🇵', HK: '🇭🇰', PH: '🇵🇭',
};

/** 区域排序优先级（用于展示） */
export const REGION_DISPLAY_ORDER = [
  'CN', 'HK', 'RU', 'UA', 'KZ', 'TR', 'AR', 'AZ',
  'IN', 'SA', 'VN', 'ID', 'BR', 'CL', 'JP', 'PH',
];

/** CSV 表头模板（用于生成示例文件） */
export const CSV_TEMPLATE_HEADER = 'AppID,游戏名,STEAM商品页,折扣,好评率,评论数,最低价区,国区差价,中国（CNY）,俄罗斯（RUB）,哈萨克斯坦（KZT）,乌克兰（UAH）,南亚（South Asia - USD）,土耳其（USD）,阿根廷（USD）,阿塞拜疆（USD）,越南（VND）,印尼（IDR）,印度（INR）,巴西（BRL）,智利（CLP）,日本（JPY）,中国香港（HKD）,菲律宾（PHP）';

// ── 类型定义 ──

export interface CSVPriceRecord {
  appId: number;
  gameName: string;
  steamUrl: string;
  discount: number;
  reviewRate: number;
  reviewCount: number;
  cheapestRegion: string;
  regionDiff: number;
  /** 区域代码 → CNY 价格（null 表示锁区） */
  regions: Record<string, number | null>;
}

/** CSV 导入结果 */
export interface CSVImportResult {
  records: CSVPriceRecord[];
  totalLines: number;
  validLines: number;
  skippedLines: number;
  errors: string[];
}

/** 导入进度回调 */
export interface CSVProgressCallback {
  (phase: 'parsing' | 'importing' | 'done', current: number, total: number): void;
}

// ── 解析函数 ──

/**
 * 将 CSV 文本解析为结构化价格记录数组
 *
 * 解析过程分片让出主线程，避免大文件阻塞 UI。
 *
 * @param csvText - 原始 CSV 文本内容
 * @param onProgress - 可选的进度回调
 * @returns 导入结果（含记录、统计和错误信息）
 */
export async function parseCSVPriceData(csvText: string, onProgress?: CSVProgressCallback): Promise<CSVImportResult> {
  const lines = csvText.trim().split('\n');
  if (lines.length < 2) {
    return { records: [], totalLines: lines.length, validLines: 0, skippedLines: 0, errors: ['CSV 文件为空或仅包含表头'] };
  }

  const header = parseCSVLine(lines[0]);
  const regionColumns: { colIndex: number; regionCode: string }[] = [];

  // 识别区域列
  for (let i = 0; i < header.length; i++) {
    const colName = header[i].trim();
    if (REGION_COLUMN_MAP[colName]) {
      regionColumns.push({ colIndex: i, regionCode: REGION_COLUMN_MAP[colName] });
    }
  }

  if (regionColumns.length === 0) {
    return { records: [], totalLines: lines.length, validLines: 0, skippedLines: lines.length - 1, errors: ['未识别到区域价格列，请确认 CSV 表头格式正确'] };
  }

  const results: CSVPriceRecord[] = [];
  const errors: string[] = [];
  let skipped = 0;
  const totalDataLines = lines.length - 1;
  const CHUNK_SIZE = 500;

  for (let lineIdx = 1; lineIdx < lines.length; lineIdx++) {
    // 每 CHUNK_SIZE 行报告一次进度并让出主线程，避免大文件阻塞 UI
    if (lineIdx % CHUNK_SIZE === 0) {
      if (onProgress) onProgress('parsing', lineIdx, totalDataLines);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const line = lines[lineIdx].trim();
    if (!line) { skipped++; continue; }

    const cols = parseCSVLine(line);
    if (cols.length < 8) {
      skipped++;
      if (errors.length < 5) errors.push(`第 ${lineIdx + 1} 行：列数不足（${cols.length} < 8）`);
      continue;
    }

    const appId = parseInt(cols[0], 10);
    if (isNaN(appId)) {
      skipped++;
      if (errors.length < 5) errors.push(`第 ${lineIdx + 1} 行：无效 AppID "${cols[0]}"`);
      continue;
    }

    const gameName = cols[1].trim();
    const steamUrl = cols[2].trim();
    const discount = parsePercent(cols[3]);
    const reviewRate = parsePercent(cols[4]);
    const reviewCount = parseInt(cols[5].replace(/,/g, ''), 10) || 0;
    const cheapestRegion = cols[6].trim();
    const regionDiff = parseFloat(cols[7]) || 0;

    // 解析各区域价格
    const regions: Record<string, number | null> = {};
    for (const { colIndex, regionCode } of regionColumns) {
      if (colIndex < cols.length) {
        const raw = cols[colIndex].trim();
        if (raw === '锁区' || raw === '' || raw === '-') {
          regions[regionCode] = null;
        } else {
          const price = parseFloat(raw);
          regions[regionCode] = isNaN(price) ? null : price;
        }
      }
    }

    results.push({
      appId,
      gameName,
      steamUrl,
      discount,
      reviewRate,
      reviewCount,
      cheapestRegion,
      regionDiff,
      regions,
    });
  }

  if (onProgress) onProgress('parsing', totalDataLines, totalDataLines);

  return {
    records: results,
    totalLines: lines.length,
    validLines: results.length,
    skippedLines: skipped,
    errors,
  };
}

/**
 * 从 CSVPriceRecord 数组获取汇总统计
 */
export function getCSVSummary(records: CSVPriceRecord[]) {
  if (records.length === 0) {
    return {
      totalGames: 0,
      regionStats: {} as Record<string, { cheapestCount: number; avgPrice: number; availableCount: number }>,
      avgRegionDiff: 0,
      totalSavings: 0,
      mostCheapestRegion: '',
      discountCount: 0,
      avgDiscount: 0,
    };
  }

  // 统计每个区域作为最低价区出现的次数
  const cheapestCount: Record<string, number> = {};
  const regionPriceSums: Record<string, number> = {};
  const regionPriceCounts: Record<string, number> = {};

  for (const record of records) {
    // 最低价区计数
    const cheapest = extractRegionCode(record.cheapestRegion);
    if (cheapest) {
      cheapestCount[cheapest] = (cheapestCount[cheapest] || 0) + 1;
    }

    // 累加各区域价格用于计算均值
    for (const [code, price] of Object.entries(record.regions)) {
      if (price !== null) {
        regionPriceSums[code] = (regionPriceSums[code] || 0) + price;
        regionPriceCounts[code] = (regionPriceCounts[code] || 0) + 1;
      }
    }
  }

  const regionStats: Record<string, { cheapestCount: number; avgPrice: number; availableCount: number }> = {};
  const allRegions = new Set([...Object.keys(regionPriceSums), ...Object.keys(cheapestCount)]);

  for (const code of allRegions) {
    regionStats[code] = {
      cheapestCount: cheapestCount[code] || 0,
      avgPrice: regionPriceCounts[code]
        ? Math.round((regionPriceSums[code] / regionPriceCounts[code]) * 100) / 100
        : 0,
      availableCount: regionPriceCounts[code] || 0,
    };
  }

  const totalDiff = records.reduce((sum, r) => sum + r.regionDiff, 0);
  const avgRegionDiff = Math.round((totalDiff / records.length) * 100) / 100;

  // 计算潜在节省金额（国区价格 - 各区域最低价的总和）
  const totalSavings = records.reduce((sum, r) => {
    const cnPrice = r.regions['CN'];
    const allPrices = Object.values(r.regions).filter((p): p is number => p !== null);
    const minPrice = allPrices.length > 0 ? Math.min(...allPrices) : 0;
    if (cnPrice !== null && cnPrice > minPrice) {
      return sum + (cnPrice - minPrice);
    }
    return sum;
  }, 0);

  // 最常最低价区
  let mostCheapestRegion = '';
  let maxCount = 0;
  for (const [code, count] of Object.entries(cheapestCount)) {
    if (count > maxCount) { maxCount = count; mostCheapestRegion = code; }
  }

  // 折扣统计
  const discountCount = records.filter((r) => r.discount > 0).length;
  const avgDiscount = discountCount > 0
    ? Math.round(records.filter((r) => r.discount > 0).reduce((s, r) => s + r.discount, 0) / discountCount)
    : 0;

  return {
    totalGames: records.length,
    regionStats,
    avgRegionDiff,
    totalSavings: Math.round(totalSavings),
    mostCheapestRegion,
    discountCount,
    avgDiscount,
  };
}

/**
 * 生成 CSV 模板文件内容（含表头 + 2 行示例数据）
 */
export function generateCSVTemplate(): string {
  const exampleRows = [
    '570,Dota 2,,0%,86.5%,2500000,哈萨克斯坦（KZT）,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0',
    '730,Counter-Strike 2,,-50%,88.2%,800000,乌克兰（UAH）,30.5,73,42.3,15.8,16.2,20.1,35.6,35.6,25.3,30.1,28.5,18.9,25.7,32.1,38.9,45.2,30.8',
  ];
  return [CSV_TEMPLATE_HEADER, ...exampleRows].join('\n');
}

/**
 * 下载 CSV 模板文件
 */
export function downloadCSVTemplate() {
  const content = generateCSVTemplate();
  const BOM = '\uFEFF'; // UTF-8 BOM for Excel compatibility
  const blob = new Blob([BOM + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'steam-price-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 导出数据为 CSV 文件
 */
export function exportPriceCSV(records: CSVPriceRecord[]) {
  const header = CSV_TEMPLATE_HEADER;
  const rows = records.map((r) => {
    const regionPrices = REGION_DISPLAY_ORDER.map((code) => {
      const price = r.regions[code];
      if (price === null || price === undefined) return '锁区';
      return price.toFixed(1);
    });
    return [
      r.appId,
      `"${r.gameName}"`,
      r.steamUrl,
      `-${r.discount}%`,
      `${r.reviewRate}%`,
      r.reviewCount,
      r.cheapestRegion,
      r.regionDiff.toFixed(1),
      ...regionPrices,
    ].join(',');
  });

  const csvText = [header, ...rows].join('\n');
  const BOM = '\uFEFF';
  const blob = new Blob([BOM + csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `steam-price-export-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── 内部工具函数 ──

/**
 * 解析 CSV 行，正确处理带逗号和引号的字段
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++; // 跳过转义引号
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}

/**
 * 解析百分比字符串（如 "-60%" → 60, "87.3%" → 87.3）
 */
function parsePercent(raw: string): number {
  const cleaned = raw.replace(/[%\-]/g, '').trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : Math.abs(num);
}

/**
 * 从"最低价区"列提取区域代码
 * 如 "哈萨克斯坦（KZT）" → "KZ"
 */
function extractRegionCode(regionStr: string): string | null {
  for (const [colName, code] of Object.entries(REGION_COLUMN_MAP)) {
    if (regionStr.includes(colName) || regionStr.includes(code)) {
      return code;
    }
  }
  // 模糊匹配
  const mapping: Record<string, string> = {
    '中国': 'CN', '俄罗斯': 'RU', '哈萨克斯坦': 'KZ', '乌克兰': 'UA',
    '南亚': 'SA', '土耳其': 'TR', '阿根廷': 'AR', '阿塞拜疆': 'AZ',
    '越南': 'VN', '印尼': 'ID', '印度': 'IN', '巴西': 'BR',
    '智利': 'CL', '日本': 'JP', '香港': 'HK', '菲律宾': 'PH',
  };
  for (const [keyword, code] of Object.entries(mapping)) {
    if (regionStr.includes(keyword)) return code;
  }
  return null;
}
