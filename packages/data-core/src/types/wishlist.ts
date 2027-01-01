/**
 * 统一愿望单类型定义
 * 支持旧版 wishlist.json 与新版 v2.1 smallfork 导出格式
 */

/** 统一愿望单记录 */
export interface UnifiedWishlist {
  /** App ID */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 添加日期 */
  addedDate?: string;
  /** 添加时间戳（毫秒） */
  addedTimestamp?: number;
  /** 发布日期 */
  releaseDate?: string;
  /** 当前价格（解析后的数字，单位：元） */
  currentPrice?: number;
  /** 当前折扣百分比 */
  currentDiscount?: number;
  /** 原价 */
  originalPrice?: number;
  /** 评测数量 */
  reviewsCount?: number;
  /** 好评百分比 */
  reviewsPositivePercent?: number;
  /** 评测评分（0-10） */
  reviewScore?: number;
  /** 优先级 */
  priority?: number;
  /** 是否已在库中 */
  isInLibrary: boolean;
  /** 商店 URL */
  url?: string;
  /** 备注 */
  note?: string;
  /** 分类标签（名称数组） */
  tags?: string[];
  /** 标签对象（含 id） */
  tagObjects?: Array<{ id?: number; name: string }>;
  /** 商品类型标识（game/bundle/dlc 等） */
  type?: string;
  /** 商品类型中文名 */
  typeName?: string;
  /** 是否免费 */
  isFree?: boolean;
  /** 是否抢先体验 */
  isEarlyAccess?: boolean;
  /** 是否即将推出 */
  isComingSoon?: boolean;
  /** 是否在促销 */
  onSale?: boolean;
  /** 格式化后的当前价格字符串 */
  formattedPrice?: string;
  /** 格式化后的原价字符串 */
  formattedOrigPrice?: string;
  /** 支持平台 */
  platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
}

/** 愿望单 JSON 原始格式（旧版） */
export interface WishlistJSONRaw {
  version: number;
  data: WishlistJSONItem[];
}

/** 愿望单 JSON 单条记录（旧版） */
export interface WishlistJSONItem {
  gameid: string[];
  title: string;
  url: string;
  added_date: string;
  release_date: string;
  release_string: string;
  priority: number;
  free: boolean;
  windows: boolean;
  mac: boolean;
  linux: boolean;
  reviews: {
    total: number;
    percent_positive: number;
    review_score: number;
    review_score_desc: string;
  };
  tags: Array<{ id: number; name: string }>;
  is_early_access: boolean;
  isEA?: boolean;
  price: string;
  discount: number;
  note: string;
  purchased: boolean;
}

/**
 * 愿望单 v2.1 smallfork 导出格式
 * 由 steam-game-data 导出器生成
 */
export interface WishlistV21Raw {
  /** 导出时间字符串 */
  exportTime: string;
  /** 导出时间戳（毫秒） */
  exportTimestamp?: number;
  /** 愿望单总数 */
  totalCount: number;
  /** 货币代码（如 CNY/USD） */
  currency?: string;
  /** 愿望单总价值（当前价格之和） */
  totalValue?: number;
  /** 原始总价值（原价之和） */
  totalOriginalValue?: number;
  /** 愿望单条目 */
  items: WishlistV21Item[];
}

/** 愿望单 v2.1 单条记录 */
export interface WishlistV21Item {
  /** App ID */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 优先级（0 最高） */
  priority: number;
  /** 添加日期字符串 */
  addedDate: string;
  /** 添加时间戳（秒） */
  addedTimestamp: number;
  /** 当前价格（单位：元） */
  finalPrice: number;
  /** 原价（单位：元） */
  originalPrice: number;
  /** 折扣百分比 */
  discountPct: number;
  /** 格式化后的当前价格 */
  formattedPrice: string;
  /** 格式化后的原价 */
  formattedOrigPrice: string;
  /** 是否在促销 */
  onSale: boolean;
  /** 评测评分（0-10） */
  reviewScore: number;
  /** 好评百分比（0-100） */
  reviewPercent: number;
  /** 评测总数 */
  reviewCount: number;
  /** 是否免费 */
  isFree: boolean;
  /** 是否抢先体验 */
  isEarlyAccess: boolean;
  /** 是否即将推出 */
  isComingSoon: boolean;
  /** 发布日期字符串 */
  releaseDate: string;
  /** 商品类型标识 */
  type: string;
  /** 商品类型中文名 */
  typeName: string;
  /** 标签列表 */
  tags: Array<{ id: number; name: string }>;
  /** 商店 URL */
  url?: string;
}

/** 愿望单元信息（导出概要） */
export interface WishlistMeta {
  /** 导出时间字符串 */
  exportTime: string;
  /** 愿望单总数 */
  totalCount: number;
  /** 货币代码 */
  currency?: string;
  /** 总价值 */
  totalValue?: number;
  /** 原始总价值 */
  totalOriginalValue?: number;
  /** 数据格式版本 */
  formatVersion: 'legacy' | 'v2.1';
}

/** 价格区间分布 */
export interface PriceBucket {
  label: string;
  count: number;
}

/** 折扣区间分布 */
export interface DiscountBucket {
  label: string;
  count: number;
}

/** 按年份添加数量 */
export interface AddedByYear {
  year: string;
  count: number;
}

/** 热门标签 */
export interface TopTag {
  name: string;
  count: number;
}

/** 类型分布 */
export interface TypeDist {
  type: string;
  typeName: string;
  count: number;
}

/** 评测分布 */
export interface ReviewDist {
  label: string;
  count: number;
}

/** 愿望单分析结果 */
export interface WishlistAnalytics {
  /** 总游戏数 */
  totalGames: number;
  /** 总价值（当前价格之和） */
  totalValue: number;
  /** 原始总价值（原价之和） */
  totalOriginalValue: number;
  /** 促销中游戏数 */
  onSaleCount: number;
  /** 免费游戏数 */
  freeCount: number;
  /** 即将推出游戏数 */
  comingSoonCount: number;
  /** 抢先体验游戏数 */
  earlyAccessCount: number;
  /** 平均折扣（仅计折扣商品） */
  avgDiscount: number;
  /** 平均价格 */
  avgPrice: number;
  /** 最高折扣 */
  maxDiscount: number;
  /** 已评测游戏数 */
  reviewedCount: number;
  /** 平均好评率 */
  avgReviewPercent: number;
  /** 价格区间分布 */
  priceBuckets: PriceBucket[];
  /** 折扣区间分布 */
  discountBuckets: DiscountBucket[];
  /** 按年份添加数量 */
  addedByYear: AddedByYear[];
  /** 热门标签 Top 10 */
  topTags: TopTag[];
  /** 类型分布 */
  typeDist: TypeDist[];
  /** 评测分布 */
  reviewDist: ReviewDist[];
  /** 优先级分布 */
  priorityDist: Array<{ priority: number; count: number }>;
}
