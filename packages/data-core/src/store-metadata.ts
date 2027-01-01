/**
 * Steam 商店应用详情元数据转换器（纯函数，零 I/O，零运行时依赖）
 *
 * 将 `store.steampowered.com/api/appdetails` 返回的原始 `data` 字段
 * 转换为标准化的 `StoreMetadata`。
 *
 * 设计要点：
 * - **纯函数**：无网络、无副作用，可被任意 fetcher（steam-kit /
 *   Tampermonkey 脚本）复用，只要传入同形状的原始对象即可。
 * - **工坊检测**：依据 category id=30（已通过 appid=730 实测）
 *   + description 正则双保险。
 * - **容错**：所有原始字段可选，缺失时回退到安全默认值。
 *
 * @module store-metadata
 */

// ============================================================
// 常量：Steam 商店分类 ID
// ============================================================

/**
 * Steam 商店分类 ID：Steam 创意工坊
 *
 * 已通过 appid=730 实测校验：
 *   GET /api/appdetails?appids=730&filters=categories&l=schinese
 *   → categories 含 { id: 30, description: "Steam 创意工坊" }
 */
export const STORE_CATEGORY_WORKSHOP = 30;
/** Steam 商店分类 ID：Steam 集换式卡牌 */
export const STORE_CATEGORY_CARDS = 29;
/** Steam 商店分类 ID：Steam 成就 */
export const STORE_CATEGORY_ACHIEVEMENTS = 22;
/** Steam 商店分类 ID：Steam 云 */
export const STORE_CATEGORY_CLOUD = 23;
/** Steam 商店分类 ID：完全支持控制器 */
export const STORE_CATEGORY_CONTROLLER = 28;
/** Steam 商店分类 ID：排行榜 */
export const STORE_CATEGORY_LEADERBOARDS = 49;

// ============================================================
// 类型定义
// ============================================================

/** 商店分类标签 */
export interface StoreCategory {
  id: number;
  description: string;
}

/** 商店截图 */
export interface StoreScreenshot {
  id: number;
  thumbnail: string;
  full: string;
}

/** 商店宣传片 */
export interface StoreMovie {
  id: number;
  name: string;
  thumbnail: string;
  webm: {
    '480': string;
    max: string;
  };
  mp4: {
    '480': string;
    max: string;
  };
}

/** 支持平台 */
export interface StorePlatforms {
  windows: boolean;
  mac: boolean;
  linux: boolean;
}

/** 价格概览 */
export interface StorePriceOverview {
  currency: string;
  initial: number;
  final: number;
  discountPercent: number;
  initialFormatted?: string;
  finalFormatted?: string;
}

/** 发行日期 */
export interface StoreReleaseDate {
  comingSoon: boolean;
  date: string;
}

/** Metacritic 评分 */
export interface StoreMetacritic {
  score: number;
  url: string;
}

/** 系统配置要求（最低/推荐，原始 HTML 字符串） */
export interface StoreSystemRequirement {
  minimum?: string;
  recommended?: string;
}

/** 多平台系统配置要求 */
export interface StoreSystemRequirements {
  pc?: StoreSystemRequirement;
  mac?: StoreSystemRequirement;
  linux?: StoreSystemRequirement;
}

/** 购买选项子项 */
export interface StorePackageSub {
  packageId: number;
  percentSavings: number;
  optionText: string;
  optionDescription?: string;
  canGetFreeLicense?: boolean;
  isFreeLicense?: boolean;
  priceInCentsWithDiscount?: number;
}

/** 购买选项分组 */
export interface StorePackageGroup {
  name: string;
  title: string;
  description?: string;
  selectionText?: string;
  displayType?: number;
  isRecurringSubscription?: boolean;
  subs: StorePackageSub[];
}

/** 客服联系信息 */
export interface StoreSupportInfo {
  url: string;
  email: string;
}

/** 内容描述符（暴力、血腥等警示） */
export interface StoreContentDescriptors {
  ids: number[];
  notes?: string | null;
}

/** 年龄评级（按地区/机构） */
export interface StoreAgeRating {
  /** 评级机构代码：esrb / pegi / usk / cero / grn / cb / etc. */
  agency: string;
  /** 评级值（字符串，因不同机构格式不同：'18' / 'M' / '16' 等） */
  rating: string;
  /** 描述文本（可能含多语言，用分号或换行分隔） */
  descriptors?: string;
}

/** DLC / 资料片的父游戏信息 */
export interface StoreFullgameInfo {
  appid: number;
  name: string;
}

/** 试玩版信息 */
export interface StoreDemoInfo {
  appId: number;
  description?: string;
}

/**
 * DLC 类型枚举（由名称与 type 推断）
 *
 * 用于对 `dlc[]` 列表中的 DLC 进行语义分类：
 * - soundtrack: 原声带（名称含 Soundtrack / OST，type 通常为 "music"）
 * - artbook: 艺术设定集（名称含 Artbook / Art Book / Digital Art）
 * - demo: 试玩版（type = "demo"）
 * - season_pass: 季票（名称含 Season Pass）
 * - cosmetic: 外观/皮肤（名称含 Skin / Cosmetic / Outfit / Pack 且非大型内容）
 * - character: 角色/英雄包（名称含 Character / Hero / Fighter / Champion）
 * - map: 地图/关卡（名称含 Map / Level / Campaign）
 * - bundle: 捆绑包（type = "bundle" 或名称含 Bundle）
 * - regular: 常规 DLC（未匹配到上述模式）
 */
export type DLCType =
  | 'soundtrack'
  | 'artbook'
  | 'demo'
  | 'season_pass'
  | 'cosmetic'
  | 'character'
  | 'map'
  | 'bundle'
  | 'regular';

/**
 * 标准化商店元数据
 *
 * 由 `transformAppDetailsToStoreMetadata(rawData)` 从原始 appdetails
 * 响应抽取。设计目标：让概览页面无需直接解析 appdetails 即可展示工坊标记、
 * 分类标签、支持平台、捆绑包、截图等信息。
 */
export interface StoreMetadata {
  /** Steam App ID */
  appId: number;
  /** 应用类型（game / dlc / music / demo / software / video / hardware / bundle / mod） */
  type: string;
  /** 应用名称 */
  name: string;
  /** 是否免费 */
  isFree: boolean;
  /**
   * 年龄限制（required_age）
   *
   * 0 = 无限制；18 = 未满 18 岁不得游玩；非负整数。
   */
  requiredAge: number;
  /**
   * 控制器支持等级
   *
   * - 'full'：完全支持控制器（controller_support = "full"）
   * - 'partial'：部分支持（controller_support = "partial"）
   * - null：未声明（需通过 categories id=28/18 进一步判定）
   */
  controllerSupport: 'full' | 'partial' | null;
  /**
   * DLC / 资料片的父游戏信息（仅 type=dlc/music 时存在）
   *
   * 对普通游戏为 null。
   */
  fullgame: StoreFullgameInfo | null;
  /** 试玩版列表 */
  demos: StoreDemoInfo[];
  /** 简短描述 */
  shortDescription?: string;
  /** 关于此游戏 */
  aboutTheGame?: string;
  /** 详细描述 */
  detailedDescription?: string;
  /** 头图 */
  headerImage?: string;
  /** 胶囊图（231x87） */
  capsuleImage?: string;
  /** 胶囊图 v5（184x69） */
  capsuleImageV5?: string;
  /** 商店页背景图 */
  background?: string;
  /** 商店页背景图（原始） */
  backgroundRaw?: string;
  /** 官方网站 */
  website?: string;
  /** 法律声明 */
  legalNotice?: string;
  /** 开发商 */
  developers: string[];
  /** 发行商 */
  publishers: string[];
  /** 类型标签（genres description） */
  genres: string[];
  /** 分类标签（含 id 与描述） */
  categories: StoreCategory[];
  /** 支持平台 */
  platforms: StorePlatforms;
  /** 系统配置要求（PC / Mac / Linux） */
  systemRequirements: StoreSystemRequirements;
  /** 捆绑包 / 包 ID 列表 */
  packages: number[];
  /** 购买选项分组（含价格、是否免费许可证） */
  packageGroups: StorePackageGroup[];
  /** DLC App ID 列表 */
  dlc: number[];
  /**
   * DLC 类型（由 name + type 推断）
   *
   * 当 `type` 为 "dlc"/"music"/"demo" 时由 `detectDLCType` 计算；
   * 普通游戏为 'regular'。
   */
  dlcType: DLCType;
  /** 截图列表 */
  screenshots: StoreScreenshot[];
  /** 宣传片列表 */
  movies: StoreMovie[];
  /** 价格概览 */
  priceOverview: StorePriceOverview | null;
  /** 发行日期 */
  releaseDate: StoreReleaseDate | null;
  /** 支持的语言（原始 HTML 字符串） */
  supportedLanguages?: string;
  /** Metacritic 评分 */
  metacritic?: StoreMetacritic;
  /** 成就总数 */
  achievementsTotal?: number;
  /** 推荐总数 */
  recommendationsTotal?: number;
  /** 客服联系信息 */
  supportInfo: StoreSupportInfo;
  /** 内容描述符（暴力、血腥等警示） */
  contentDescriptors: StoreContentDescriptors | null;
  /**
   * 各地区年龄评级
   *
   * 键为评级机构代码（esrb / pegi / usk / cero / ...），
   * 值为该机构的评级对象。无评级时为空数组。
   */
  ratings: StoreAgeRating[];
  /** 是否支持 Steam 创意工坊 (category id=30) */
  hasWorkshop: boolean;
  /** 是否有 Steam 集换式卡牌 (category id=29) */
  hasCards: boolean;
  /** 是否有 Steam 成就 (category id=22) */
  hasAchievements: boolean;
  /** 是否支持 Steam 云 (category id=23) */
  hasCloud: boolean;
  /** 是否有排行榜 (category id=49) */
  hasLeaderboards: boolean;
  /** 是否完全支持控制器 (category id=28) */
  hasControllerSupport: boolean;
  /** 创意工坊浏览页 URL（仅当 hasWorkshop=true 时有意义） */
  workshopUrl: string;
  /** 数据获取时间戳（毫秒） */
  fetchedAt: number;
}

/**
 * appdetails 响应中 `data` 字段的结构子集（结构性类型）
 *
 * 与 steam-kit `SteamStoreAppDetailsData` 结构兼容——任何同形状对象
 * 均可传入 `transformAppDetailsToStoreMetadata`，无需依赖 steam-kit。
 * 所有字段可选，转换器内部做容错处理。
 */
export interface RawAppDetailsData {
  type?: string;
  name?: string;
  steam_appid?: number;
  /** 年龄限制：0=无限制，18=成人 */
  required_age?: number;
  is_free?: boolean;
  /** 控制器支持："full" | "partial" */
  controller_support?: string;
  /** DLC App ID 列表 */
  dlc?: number[];
  /** DLC 的父游戏信息（仅 type=dlc/music 时存在） */
  fullgame?: {
    appid?: string | number;
    name?: string;
  };
  /** 试玩版列表 */
  demos?: {
    appid?: number;
    description?: string;
  }[];
  detailed_description?: string;
  about_the_game?: string;
  short_description?: string;
  supported_languages?: string;
  header_image?: string;
  capsule_image?: string;
  capsule_imagev5?: string;
  background?: string;
  background_raw?: string;
  website?: string;
  legal_notice?: string;
  developers?: string[];
  publishers?: string[];
  price_overview?: {
    currency?: string;
    initial?: number;
    final?: number;
    discount_percent?: number;
    initial_formatted?: string;
    final_formatted?: string;
  };
  packages?: number[];
  package_groups?: {
    name?: string;
    title?: string;
    description?: string;
    selection_text?: string;
    display_type?: number;
    is_recurring_subscription?: string | boolean;
    subs?: {
      packageid?: number;
      percent_savings_text?: string;
      percent_savings?: number;
      option_text?: string;
      option_description?: string;
      can_get_free_license?: string | number | boolean;
      is_free_license?: boolean;
      price_in_cents_with_discount?: number;
    }[];
  }[];
  platforms?: {
    windows?: boolean;
    mac?: boolean;
    linux?: boolean;
  };
  pc_requirements?: {
    minimum?: string;
    recommended?: string;
  } | [];
  mac_requirements?: {
    minimum?: string;
    recommended?: string;
  } | [];
  linux_requirements?: {
    minimum?: string;
    recommended?: string;
  } | [];
  categories?: {
    id: number;
    description?: string;
  }[];
  genres?: {
    id: string;
    description?: string;
  }[];
  release_date?: {
    coming_soon?: boolean;
    date?: string;
  };
  screenshots?: {
    id: number;
    path_thumbnail?: string;
    path_full?: string;
  }[];
  movies?: {
    id: number;
    name?: string;
    thumbnail?: string;
    webm?: {
      '480'?: string;
      max?: string;
    };
    mp4?: {
      '480'?: string;
      max?: string;
    };
    highlight?: boolean;
    /** 较新的流式格式（dash_av1 / dash_h264 / hls_h264） */
    [key: string]: unknown;
  }[];
  metacritic?: {
    score: number;
    url: string;
  };
  achievements?: {
    total?: number;
    highlighted?: {
      name: string;
      path: string;
    }[];
  };
  recommendations?: {
    total?: number;
  };
  support_info?: {
    url?: string;
    email?: string;
  };
  content_descriptors?: {
    ids?: number[];
    notes?: string | null;
  };
  /**
   * 各地区年龄评级（键为机构代码）
   *
   * 形如 `{ usk: { rating: "16", descriptors: "Gewalt" }, pegi: { rating: "16" }, ... }`
   * 部分游戏可能为 null。
   */
  ratings?: Record<
    string,
    {
      rating?: string;
      descriptors?: string;
      use_age_gate?: boolean;
    }
  > | null;
}

/**
 * appdetails 顶层响应结构
 * 形如 `{ success: true, data: RawAppDetailsData }`
 */
export interface RawAppDetailsResponse {
  success?: boolean;
  data?: RawAppDetailsData;
}

// ============================================================
// 内部常量
// ============================================================

/** 工坊浏览页基础地址 */
const STEAM_WORKSHOP_BROWSE_BASE = 'https://steamcommunity.com/workshop/browse';

// ============================================================
// 纯函数：URL 构造
// ============================================================

/**
 * 构造创意工坊浏览页 URL
 * @param appId Steam App ID
 * @returns 形如 https://steamcommunity.com/workshop/browse/?appid=730
 */
export function buildWorkshopBrowseURL(appId: number): string {
  return `${STEAM_WORKSHOP_BROWSE_BASE}/?appid=${appId}`;
}

// ============================================================
// 纯函数：分类检测
// ============================================================

/**
 * 从 categories 列表检测是否支持 Steam 创意工坊
 *
 * 判定规则（任一命中即视为支持）：
 * 1. category id === 30 (STORE_CATEGORY_WORKSHOP，已通过 appid=730 实测)
 * 2. description 命中 /steam workshop|steam 创意工坊|创意工坊/i
 *    （兼容语言/地区差异，提升鲁棒性）
 *
 * @param categories appdetails 返回的 categories 数组
 * @returns 是否支持创意工坊
 */
export function detectWorkshopFromCategories(
  categories: StoreCategory[] | undefined,
): boolean {
  if (!categories || categories.length === 0) return false;
  return categories.some(
    (c) =>
      c.id === STORE_CATEGORY_WORKSHOP ||
      /steam\s*workshop|steam\s*创意工坊|创意工坊/i.test(c.description || ''),
  );
}

/**
 * 检测 categories 是否包含指定分类 ID
 */
export function hasStoreCategory(
  categories: StoreCategory[] | undefined,
  categoryId: number,
): boolean {
  if (!categories) return false;
  return categories.some((c) => c.id === categoryId);
}

// ============================================================
// DLC 类型检测（纯函数）
// ============================================================

/**
 * 根据 name 与 type 推断 DLC 语义类型
 *
 * 判定规则（按优先级）：
 * 1. type="demo" → 'demo'
 * 2. type="bundle" 或 name 含 Bundle → 'bundle'
 * 3. name 含 Soundtrack / OST / 原声 / type="music" → 'soundtrack'
 * 4. name 含 Artbook / Art Book / Digital Art / 设定集 → 'artbook'
 * 5. name 含 Season Pass / 季票 → 'season_pass'
 * 6. name 含 Skin / Cosmetic / Outfit / 皮肤 / 外观 → 'cosmetic'
 * 7. name 含 Character / Hero / Fighter / Champion / 角色 → 'character'
 * 8. name 含 Map / Level / Campaign / 地图 / 关卡 → 'map'
 * 9. 其余 → 'regular'
 *
 * @param name DLC 名称
 * @param type appdetails 返回的 type 字段（dlc / music / demo / bundle / game 等）
 * @returns DLCType 枚举
 */
export function detectDLCType(
  name: string | undefined,
  type: string | undefined,
): DLCType {
  const n = (name || '').toLowerCase();
  const t = (type || '').toLowerCase();
  if (t === 'demo') return 'demo';
  if (t === 'bundle' || /\bbundle\b|捆绑/.test(n)) return 'bundle';
  if (t === 'music' || /soundtrack|\bost\b|原声/.test(n)) return 'soundtrack';
  if (/art\s*book|artbook|digital art|设定集|画集/.test(n)) return 'artbook';
  if (/season\s*pass|季票/.test(n)) return 'season_pass';
  // cosmetic 优先于 character：'英雄皮肤' / '角色皮肤' 应归为外观包
  if (/skin|cosmetic|outfit|皮肤|外观/.test(n)) return 'cosmetic';
  if (/character|\bhero\b|\bfighter\b|champion|角色|英雄/.test(n)) return 'character';
  if (/\bmap\b|\blevel\b|campaign|地图|关卡/.test(n)) return 'map';
  return 'regular';
}

/**
 * 判断某 appdetails 数据是否为 DLC / 资料片（含 music 类型）
 */
export function isDLC(raw: { type?: string } | undefined | null): boolean {
  if (!raw?.type) return false;
  const t = raw.type.toLowerCase();
  return t === 'dlc' || t === 'music' || t === 'demo';
}

// ============================================================
// 辅助：安全转换辅助
// ============================================================

/**
 * 将 requirements 原始字段（可能是空数组 `[]` 或对象）转为 StoreSystemRequirement | undefined
 *
 * Steam appdetails 对无要求的平台返回空数组 `[]`，需容错。
 */
function normalizeRequirement(raw: unknown): StoreSystemRequirement | undefined {
  if (!raw || Array.isArray(raw) || typeof raw !== 'object') return undefined;
  const r = raw as { minimum?: string; recommended?: string };
  if (!r.minimum && !r.recommended) return undefined;
  return { minimum: r.minimum, recommended: r.recommended };
}

// ============================================================
// 核心转换器
// ============================================================

/**
 * 将原始 appdetails.data 转换为标准化 StoreMetadata（纯函数）
 *
 * @param appId Steam App ID（原始数据中 steam_appid 可能缺失，故显式传入）
 * @param raw appdetails 响应中的 `data` 字段（RawAppDetailsData）
 * @returns 标准化 StoreMetadata
 */
export function transformAppDetailsToStoreMetadata(
  appId: number,
  raw: RawAppDetailsData,
): StoreMetadata {
  // ── 分类标准化 ──
  const categories: StoreCategory[] = (raw.categories ?? []).map((c) => ({
    id: c.id,
    description: c.description ?? '',
  }));
  // ── 平台 ──
  const platforms: StorePlatforms = {
    windows: raw.platforms?.windows ?? false,
    mac: raw.platforms?.mac ?? false,
    linux: raw.platforms?.linux ?? false,
  };
  // ── 截图 ──
  const screenshots: StoreScreenshot[] = (raw.screenshots ?? []).map((s) => ({
    id: s.id,
    thumbnail: s.path_thumbnail ?? '',
    full: s.path_full ?? '',
  }));
  // ── 宣传片 ──
  const movies: StoreMovie[] = (raw.movies ?? []).map((m) => ({
    id: m.id,
    name: m.name ?? '',
    thumbnail: m.thumbnail ?? '',
    webm: { '480': m.webm?.['480'] ?? '', max: m.webm?.max ?? '' },
    mp4: { '480': m.mp4?.['480'] ?? '', max: m.mp4?.max ?? '' },
  }));
  // ── 价格概览 ──
  const priceOverview: StorePriceOverview | null = raw.price_overview
    ? {
        currency: raw.price_overview.currency ?? '',
        initial: raw.price_overview.initial ?? 0,
        final: raw.price_overview.final ?? 0,
        discountPercent: raw.price_overview.discount_percent ?? 0,
        initialFormatted: raw.price_overview.initial_formatted,
        finalFormatted: raw.price_overview.final_formatted,
      }
    : null;
  // ── 发行日期 ──
  const releaseDate: StoreReleaseDate | null = raw.release_date
    ? {
        comingSoon: raw.release_date.coming_soon ?? false,
        date: raw.release_date.date ?? '',
      }
    : null;
  // ── 派生能力标记 ──
  const hasWorkshop = detectWorkshopFromCategories(categories);
  // ── Metacritic ──
  const metacritic: StoreMetacritic | undefined = raw.metacritic
    ? { score: raw.metacritic.score, url: raw.metacritic.url }
    : undefined;
  // ── 系统配置要求（容错空数组） ──
  const systemRequirements: StoreSystemRequirements = {
    pc: normalizeRequirement(raw.pc_requirements),
    mac: normalizeRequirement(raw.mac_requirements),
    linux: normalizeRequirement(raw.linux_requirements),
  };
  // ── 购买选项分组 ──
  const packageGroups: StorePackageGroup[] = (raw.package_groups ?? []).map((g) => {
    const subs: StorePackageSub[] = (g.subs ?? []).map((s) => ({
      packageId: s.packageid ?? 0,
      percentSavings: s.percent_savings ?? 0,
      optionText: s.option_text ?? '',
      optionDescription: s.option_description,
      canGetFreeLicense: Boolean(s.can_get_free_license),
      isFreeLicense: Boolean(s.is_free_license),
      priceInCentsWithDiscount: s.price_in_cents_with_discount,
    }));
    return {
      name: g.name ?? '',
      title: g.title ?? '',
      description: g.description,
      selectionText: g.selection_text,
      displayType: g.display_type,
      isRecurringSubscription: Boolean(g.is_recurring_subscription),
      subs,
    };
  });
  // ── 客服联系信息 ──
  const supportInfo: StoreSupportInfo = {
    url: raw.support_info?.url ?? '',
    email: raw.support_info?.email ?? '',
  };
  // ── 内容描述符 ──
  const contentDescriptors: StoreContentDescriptors | null = raw.content_descriptors
    ? {
        ids: raw.content_descriptors.ids ?? [],
        notes: raw.content_descriptors.notes ?? null,
      }
    : null;
  // ── 各地区年龄评级 ──
  const ratings: StoreAgeRating[] = [];
  if (raw.ratings && typeof raw.ratings === 'object') {
    for (const [agency, val] of Object.entries(raw.ratings)) {
      if (val && typeof val === 'object') {
        ratings.push({
          agency,
          rating: val.rating ?? '',
          descriptors: val.descriptors,
        });
      }
    }
  }
  // ── 父游戏信息（DLC/music） ──
  const fullgame: StoreFullgameInfo | null = raw.fullgame
    ? {
        appid: Number(raw.fullgame.appid ?? 0),
        name: raw.fullgame.name ?? '',
      }
    : null;
  // ── 试玩版列表 ──
  const demos: StoreDemoInfo[] = (raw.demos ?? []).map((d) => ({
    appId: d.appid ?? 0,
    description: d.description,
  }));
  // ── 控制器支持 ──
  const cs = (raw.controller_support ?? '').toLowerCase();
  const controllerSupport: 'full' | 'partial' | null =
    cs === 'full' ? 'full' : cs === 'partial' ? 'partial' : null;
  // ── DLC 类型推断 ──
  const dlcType: DLCType = isDLC(raw) ? detectDLCType(raw.name, raw.type) : 'regular';
  return {
    appId,
    type: raw.type ?? 'game',
    name: raw.name ?? `App ${appId}`,
    isFree: raw.is_free ?? false,
    requiredAge: typeof raw.required_age === 'number' ? raw.required_age : 0,
    controllerSupport,
    fullgame,
    demos,
    shortDescription: raw.short_description,
    aboutTheGame: raw.about_the_game,
    detailedDescription: raw.detailed_description,
    headerImage: raw.header_image,
    capsuleImage: raw.capsule_image,
    capsuleImageV5: raw.capsule_imagev5,
    background: raw.background,
    backgroundRaw: raw.background_raw,
    website: raw.website ?? undefined,
    legalNotice: raw.legal_notice,
    developers: raw.developers ?? [],
    publishers: raw.publishers ?? [],
    genres: (raw.genres ?? []).map((g) => g.description ?? '').filter(Boolean),
    categories,
    platforms,
    systemRequirements,
    packages: raw.packages ?? [],
    packageGroups,
    dlc: raw.dlc ?? [],
    dlcType,
    screenshots,
    movies,
    priceOverview,
    releaseDate,
    supportedLanguages: raw.supported_languages,
    metacritic,
    achievementsTotal: raw.achievements?.total,
    recommendationsTotal: raw.recommendations?.total,
    supportInfo,
    contentDescriptors,
    ratings,
    // 派生能力标记
    hasWorkshop,
    hasCards: hasStoreCategory(categories, STORE_CATEGORY_CARDS),
    hasAchievements: hasStoreCategory(categories, STORE_CATEGORY_ACHIEVEMENTS),
    hasCloud: hasStoreCategory(categories, STORE_CATEGORY_CLOUD),
    hasLeaderboards: hasStoreCategory(categories, STORE_CATEGORY_LEADERBOARDS),
    hasControllerSupport: hasStoreCategory(categories, STORE_CATEGORY_CONTROLLER),
    workshopUrl: hasWorkshop ? buildWorkshopBrowseURL(appId) : '',
    fetchedAt: Date.now(),
  };
}

/**
 * 解析完整 appdetails 响应并返回 StoreMetadata（便捷封装）
 *
 * @param appId Steam App ID
 * @param response appdetails 顶层响应 `{ success, data }`
 * @returns 成功返回 StoreMetadata，失败（success≠true 或无 data）返回 null
 */
export function parseAppDetailsResponse(
  appId: number,
  response: RawAppDetailsResponse,
): StoreMetadata | null {
  if (!response?.success || !response.data) {
    return null;
  }
  return transformAppDetailsToStoreMetadata(appId, response.data);
}
