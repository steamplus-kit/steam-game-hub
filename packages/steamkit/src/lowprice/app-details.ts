/**
 * Steam 商店应用详情元数据模块
 *
 * 调用 `store.steampowered.com/api/appdetails` 获取游戏附加信息并标准化为
 * `AppMetadata`，重点能力：
 * - **创意工坊支持检测**：通过 `filters=categories` 轻量请求，判定 category id=30
 *   (Steam 创意工坊) 是否存在；参考 appid=730 实测响应
 * - **附加信息抽取**：screenshots / categories / platforms / packages /
 *   developers / publishers / genres / release_date / header_image 等
 *
 * 数据源端点：
 * - 轻量分类：`GET /api/appdetails?appids={id}&filters=categories&l=schinese`
 * - 完整详情：`GET /api/appdetails?appids={id}` （默认返回全字段）
 *
 * 工坊浏览页（用于 UI 跳转）：
 *   https://steamcommunity.com/workshop/browse/?appid={appId}
 *
 * @module lowprice/app-details
 */

import {
  InternalWebAPIClient,
  createInternalWebAPIClient,
} from '../client/internal/index.js';
import type { SteamStoreAppDetailsData } from '../types/internal-api.js';
import {
  APP_CATEGORY_WORKSHOP,
  APP_CATEGORY_CARDS,
  APP_CATEGORY_ACHIEVEMENTS,
  APP_CATEGORY_CLOUD,
  APP_CATEGORY_LEADERBOARDS,
  APP_CATEGORY_CONTROLLER,
  getWorkshopBrowseURL,
} from '../constants/steam.js';

// ── 类型定义 ──

/** Steam 商店分类（标准化） */
export interface AppCategory {
  id: number;
  description: string;
}

/** Steam 商店截图（标准化） */
export interface AppScreenshot {
  id: number;
  thumbnail: string;
  full: string;
}

/** Steam 商店宣传片视频（标准化） */
export interface AppMovie {
  id: number;
  name: string;
  thumbnail: string;
  webm: { '480': string; max: string };
  mp4: { '480': string; max: string };
}

/** 支持平台 */
export interface AppPlatforms {
  windows: boolean;
  mac: boolean;
  linux: boolean;
}

/** 价格概览（标准化） */
export interface AppPriceOverview {
  currency: string;
  initial: number;
  final: number;
  discountPercent: number;
  initialFormatted?: string;
  finalFormatted?: string;
}

/** 发行日期 */
export interface AppReleaseDate {
  comingSoon: boolean;
  date: string;
}

/** Metacritic 评分 */
export interface AppMetacritic {
  score: number;
  url: string;
}

/** 系统配置要求（最低/推荐，原始 HTML 字符串） */
export interface AppSystemRequirement {
  minimum?: string;
  recommended?: string;
}

/** 多平台系统配置要求 */
export interface AppSystemRequirements {
  pc?: AppSystemRequirement;
  mac?: AppSystemRequirement;
  linux?: AppSystemRequirement;
}

/** 购买选项子项 */
export interface AppPackageSub {
  packageId: number;
  percentSavings: number;
  optionText: string;
  optionDescription?: string;
  canGetFreeLicense?: boolean;
  isFreeLicense?: boolean;
  priceInCentsWithDiscount?: number;
}

/** 购买选项分组 */
export interface AppPackageGroup {
  name: string;
  title: string;
  description?: string;
  selectionText?: string;
  displayType?: number;
  isRecurringSubscription?: boolean;
  subs: AppPackageSub[];
}

/** 客服联系信息 */
export interface AppSupportInfo {
  url: string;
  email: string;
}

/** 内容描述符（暴力、血腥等警示） */
export interface AppContentDescriptors {
  ids: number[];
  notes?: string | null;
}

/** 年龄评级（按地区/机构） */
export interface AppAgeRating {
  agency: string;
  rating: string;
  descriptors?: string;
}

/** DLC / 资料片的父游戏信息 */
export interface AppFullgameInfo {
  appid: number;
  name: string;
}

/** 试玩版信息 */
export interface AppDemoInfo {
  appId: number;
  description?: string;
}

/**
 * DLC 类型枚举（由名称与 type 推断）
 *
 * - soundtrack: 原声带
 * - artbook: 艺术设定集
 * - demo: 试玩版
 * - season_pass: 季票
 * - cosmetic: 外观/皮肤
 * - character: 角色/英雄包
 * - map: 地图/关卡
 * - bundle: 捆绑包
 * - regular: 常规 DLC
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
 * 应用详情标准化元数据
 *
 * 由 `extractAppMetadata(rawData)` 从原始 appdetails 响应抽取，
 * 供概览页面展示「是否有社区工坊」「分类标签」「支持平台」「捆绑包」「截图」等。
 */
export interface AppMetadata {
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
   * 来源：appdetails `required_age` 字段。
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
   * 来源：appdetails `fullgame` 字段，形如 `{ appid: "730", name: "Counter-Strike 2" }`。
   * 对普通游戏为 null。
   */
  fullgame: AppFullgameInfo | null;
  /** 试玩版列表 */
  demos: AppDemoInfo[];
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
  /** 类型标签（genres） */
  genres: string[];
  /** 分类标签（categories，含 id 与描述） */
  categories: AppCategory[];
  /** 支持平台 */
  platforms: AppPlatforms;
  /** 系统配置要求（PC / Mac / Linux） */
  systemRequirements: AppSystemRequirements;
  /** 捆绑包 / 包 ID 列表 */
  packages: number[];
  /** 购买选项分组（含价格、是否免费许可证） */
  packageGroups: AppPackageGroup[];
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
  screenshots: AppScreenshot[];
  /** 宣传片列表 */
  movies: AppMovie[];
  /** 价格概览 */
  priceOverview: AppPriceOverview | null;
  /** 发行日期 */
  releaseDate: AppReleaseDate | null;
  /** 支持的语言（原始 HTML 字符串） */
  supportedLanguages?: string;
  /** Metacritic 评分 */
  metacritic?: AppMetacritic;
  /** 成就总数 */
  achievementsTotal?: number;
  /** 推荐总数 */
  recommendationsTotal?: number;
  /** 客服联系信息 */
  supportInfo: AppSupportInfo;
  /** 内容描述符（暴力、血腥等警示） */
  contentDescriptors: AppContentDescriptors | null;
  /** 各地区年龄评级 */
  ratings: AppAgeRating[];

  // ── 派生能力标记（由 categories 推断，便于 UI 直接消费） ──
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

/** 轻量分类查询结果（仅 filters=categories） */
export interface AppCategoryInfo {
  appId: number;
  categories: AppCategory[];
  /** 是否支持创意工坊 */
  hasWorkshop: boolean;
  /** 工坊浏览页 URL */
  workshopUrl: string;
  /** 数据获取时间戳（毫秒） */
  fetchedAt: number;
}

// ── 缓存 ──

/** 完整元数据缓存：appId → { data, timestamp } */
const metadataCache = new Map<number, { data: AppMetadata; timestamp: number }>();
/** 轻量分类缓存：appId → { data, timestamp } */
const categoryCache = new Map<number, { data: AppCategoryInfo; timestamp: number }>();

/** 完整元数据 TTL：6 小时（商店详情变更不频繁） */
const METADATA_TTL = 6 * 3600_000;
/** 轻量分类 TTL：24 小时（分类几乎不变） */
const CATEGORY_TTL = 24 * 3600_000;
/** 批量请求默认间隔（与 InternalWebAPIClient 限流对齐） */
const DEFAULT_BATCH_DELAY_MS = 250;

// ── 默认客户端（懒加载单例） ──

let defaultClient: InternalWebAPIClient | null = null;

/**
 * 获取默认 InternalWebAPIClient 单例
 * 供未显式注入客户端的调用方使用
 */
function getDefaultClient(): InternalWebAPIClient {
  if (!defaultClient) {
    defaultClient = createInternalWebAPIClient();
  }
  return defaultClient;
}

// ============================================================
// 纯函数：分类检测与元数据抽取
// ============================================================

/**
 * 从 categories 列表检测是否支持 Steam 创意工坊
 *
 * 判定规则（任一命中即视为支持）：
 * 1. category id === 30 (APP_CATEGORY_WORKSHOP，已通过 appid=730 实测)
 * 2. description 命中 /steam workshop|steam 创意工坊|创意工坊/i
 *    （兼容历史/地区/语言差异，提升鲁棒性）
 *
 * @param categories appdetails 返回的 categories 数组
 * @returns 是否支持创意工坊
 */
export function detectWorkshopSupport(
  categories: { id: number; description?: string }[] | undefined | null,
): boolean {
  if (!categories || categories.length === 0) return false;
  return categories.some(
    (c) =>
      c.id === APP_CATEGORY_WORKSHOP ||
      /steam\s*workshop|steam\s*创意工坊|创意工坊/i.test(c.description || ''),
  );
}

/**
 * 从 categories 列表检测是否包含指定分类 ID
 */
export function hasCategory(
  categories: { id: number; description?: string }[] | undefined | null,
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
 * 6. name 含 Character / Hero / Fighter / Champion / 角色 → 'character'
 * 7. name 含 Map / Level / Campaign / 地图 / 关卡 → 'map'
 * 8. name 含 Skin / Cosmetic / Outfit / 皮肤 / 外观 → 'cosmetic'
 * 9. 其余 → 'regular'
 *
 * @param name DLC 名称
 * @param type appdetails 返回的 type 字段（dlc / music / demo / bundle / game 等）
 * @returns DLCType 枚举
 */
export function detectDLCType(name: string | undefined | null, type?: string): DLCType {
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
export function isDLC(raw: { type?: string } | null | undefined): boolean {
  if (!raw?.type) return false;
  const t = raw.type.toLowerCase();
  return t === 'dlc' || t === 'music' || t === 'demo';
}

// ============================================================
// 辅助：安全转换系统配置要求
// ============================================================

/**
 * 将 requirements 原始字段（可能是空数组 `[]` 或对象）转为 AppSystemRequirement | undefined
 *
 * Steam appdetails 对无要求的平台返回空数组 `[]`，需容错。
 */
function normalizeRequirement(
  raw: { minimum?: string; recommended?: string } | [] | undefined | null,
): AppSystemRequirement | undefined {
  if (!raw || Array.isArray(raw) || typeof raw !== 'object') return undefined;
  const r = raw as { minimum?: string; recommended?: string };
  if (!r.minimum && !r.recommended) return undefined;
  return { minimum: r.minimum, recommended: r.recommended };
}

/**
 * 从原始 appdetails.data 抽取标准化元数据（纯函数，不发网络请求）
 *
 * @param appId Steam App ID
 * @param raw appdetails 响应中的 `data` 字段（SteamStoreAppDetailsData）
 * @returns 标准化 AppMetadata
 */
export function extractAppMetadata(
  appId: number,
  raw: SteamStoreAppDetailsData,
): AppMetadata {
  // ── 分类标准化 ──
  const categories: AppCategory[] = (raw.categories ?? []).map((c) => ({
    id: c.id,
    description: c.description ?? '',
  }));

  // ── 平台 ──
  const platforms: AppPlatforms = {
    windows: raw.platforms?.windows ?? false,
    mac: raw.platforms?.mac ?? false,
    linux: raw.platforms?.linux ?? false,
  };

  // ── 截图 ──
  const screenshots: AppScreenshot[] = (raw.screenshots ?? []).map((s) => ({
    id: s.id,
    thumbnail: s.path_thumbnail ?? '',
    full: s.path_full ?? '',
  }));

  // ── 宣传片 ──
  const movies: AppMovie[] = (raw.movies ?? []).map((m) => ({
    id: m.id,
    name: m.name ?? '',
    thumbnail: m.thumbnail ?? '',
    webm: { '480': m.webm?.['480'] ?? '', max: m.webm?.max ?? '' },
    mp4: { '480': m.mp4?.['480'] ?? '', max: m.mp4?.max ?? '' },
  }));

  // ── 价格概览 ──
  const priceOverview: AppPriceOverview | null = raw.price_overview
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
  const releaseDate: AppReleaseDate | null = raw.release_date
    ? {
        comingSoon: raw.release_date.coming_soon ?? false,
        date: raw.release_date.date ?? '',
      }
    : null;

  const hasWorkshop = detectWorkshopSupport(categories);

  // ── Metacritic ──
  const metacritic: AppMetacritic | undefined = raw.metacritic
    ? { score: raw.metacritic.score, url: raw.metacritic.url }
    : undefined;

  // ── 系统配置要求（容错空数组） ──
  const systemRequirements: AppSystemRequirements = {
    pc: normalizeRequirement(raw.pc_requirements),
    mac: normalizeRequirement(raw.mac_requirements),
    linux: normalizeRequirement(raw.linux_requirements),
  };

  // ── 购买选项分组 ──
  const packageGroups: AppPackageGroup[] = (raw.package_groups ?? []).map((g) => {
    const subs: AppPackageSub[] = (g.subs ?? []).map((s) => ({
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
  const supportInfo: AppSupportInfo = {
    url: raw.support_info?.url ?? '',
    email: raw.support_info?.email ?? '',
  };

  // ── 内容描述符 ──
  const contentDescriptors: AppContentDescriptors | null = raw.content_descriptors
    ? {
        ids: raw.content_descriptors.ids ?? [],
        notes: raw.content_descriptors.notes ?? null,
      }
    : null;

  // ── 各地区年龄评级 ──
  const ratings: AppAgeRating[] = [];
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
  const fullgame: AppFullgameInfo | null = raw.fullgame
    ? {
        appid: Number(raw.fullgame.appid ?? 0),
        name: raw.fullgame.name ?? '',
      }
    : null;

  // ── 试玩版列表 ──
  const demos: AppDemoInfo[] = (raw.demos ?? []).map((d) => ({
    appId: d.appid ?? 0,
    description: d.description,
  }));

  // ── 控制器支持 ──
  const cs = (raw.controller_support ?? '').toLowerCase();
  const controllerSupport: 'full' | 'partial' | null =
    cs === 'full' ? 'full' : cs === 'partial' ? 'partial' : null;

  // ── DLC 类型推断 ──
  const dlcType: DLCType = isDLC(raw) ? detectDLCType(raw.name, raw.type) : 'regular';

  // ── required_age：可能是字符串（如 "16"）或数字 ──
  const requiredAge =
    typeof raw.required_age === 'number'
      ? raw.required_age
      : typeof raw.required_age === 'string'
        ? Number(raw.required_age) || 0
        : 0;

  return {
    appId,
    type: raw.type ?? 'game',
    name: raw.name ?? `App ${appId}`,
    isFree: raw.is_free ?? false,
    requiredAge,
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
    hasCards: hasCategory(categories, APP_CATEGORY_CARDS),
    hasAchievements: hasCategory(categories, APP_CATEGORY_ACHIEVEMENTS),
    hasCloud: hasCategory(categories, APP_CATEGORY_CLOUD),
    hasLeaderboards: hasCategory(categories, APP_CATEGORY_LEADERBOARDS),
    hasControllerSupport: hasCategory(categories, APP_CATEGORY_CONTROLLER),
    workshopUrl: hasWorkshop ? getWorkshopBrowseURL(appId) : '',
    fetchedAt: Date.now(),
  };
}

// ============================================================
// 网络请求：完整元数据
// ============================================================

/**
 * 获取单个游戏的完整应用详情元数据
 *
 * 调用 `GET /api/appdetails?appids={appId}` 获取全字段后标准化为 AppMetadata。
 * 内置 6h TTL 缓存；失败返回 null（不抛出，遵循 SteamKit 降级约定）。
 *
 * @param appId Steam App ID
 * @param options 可选配置
 * @returns 标准化元数据，失败返回 null
 */
export async function fetchAppMetadata(
  appId: number,
  options?: {
    /** 跳过缓存，强制刷新 */
    forceRefresh?: boolean;
    /** 国家/地区代码（影响价格币种） */
    cc?: string;
    /** 语言代码（影响 categories/genres 等描述文本） */
    l?: string;
    /** 字段过滤器（默认不传，返回全字段） */
    filters?: string;
    /** 注入 InternalWebAPIClient 实例（默认使用懒加载单例） */
    client?: InternalWebAPIClient;
  },
): Promise<AppMetadata | null> {
  const {
    forceRefresh = false,
    cc,
    l = 'schinese',
    filters,
    client = getDefaultClient(),
  } = options ?? {};

  // 1. 缓存命中
  if (!forceRefresh) {
    const cached = metadataCache.get(appId);
    if (cached && Date.now() - cached.timestamp < METADATA_TTL) {
      return cached.data;
    }
  }

  // 2. 请求（InternalWebAPIClient 内部已具备熔断、限流、重试、降级）
  try {
    const result = await client.getAppDetailsSingle(appId, filters, cc, l);
    if (!result?.success || !result.data) {
      return null;
    }
    const metadata = extractAppMetadata(appId, result.data);
    metadataCache.set(appId, { data: metadata, timestamp: Date.now() });
    return metadata;
  } catch (err) {
    console.warn(`[SteamKit] fetchAppMetadata 请求失败 (app=${appId}):`, err);
    return null;
  }
}

/**
 * 批量获取多个游戏的应用详情元数据
 *
 * @param appIds Steam App ID 列表
 * @param options 可选配置
 * @returns appId → AppMetadata 映射（失败的 appId 不会出现在结果中）
 */
export async function fetchBatchAppMetadata(
  appIds: number[],
  options?: {
    forceRefresh?: boolean;
    cc?: string;
    l?: string;
    filters?: string;
    client?: InternalWebAPIClient;
    /** 批次间延迟（ms） */
    delayMs?: number;
    /** 进度回调 */
    onProgress?: (current: number, total: number) => void;
  },
): Promise<Map<number, AppMetadata>> {
  const result = new Map<number, AppMetadata>();
  const delay = options?.delayMs ?? DEFAULT_BATCH_DELAY_MS;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const data = await fetchAppMetadata(appIds[i], options);
    if (data) {
      result.set(appIds[i], data);
    }
    options?.onProgress?.(i + 1, total);
    if (i < appIds.length - 1 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return result;
}

// ============================================================
// 网络请求：轻量分类查询（仅工坊判定场景）
// ============================================================

/**
 * 获取单个游戏的分类信息（轻量请求，filters=categories）
 *
 * 适用于「仅判定是否支持创意工坊」的场景，请求体最小、速度最快。
 * 内置 24h TTL 缓存。
 *
 * @param appId Steam App ID
 * @param options 可选配置
 * @returns 分类信息，失败返回 null
 */
export async function fetchAppCategories(
  appId: number,
  options?: {
    forceRefresh?: boolean;
    cc?: string;
    /** 语言，默认 schinese（与需求示例一致，返回 "Steam 创意工坊"） */
    l?: string;
    client?: InternalWebAPIClient;
  },
): Promise<AppCategoryInfo | null> {
  const {
    forceRefresh = false,
    cc,
    l = 'schinese',
    client = getDefaultClient(),
  } = options ?? {};

  // 1. 缓存命中
  if (!forceRefresh) {
    const cached = categoryCache.get(appId);
    if (cached && Date.now() - cached.timestamp < CATEGORY_TTL) {
      return cached.data;
    }
  }

  // 2. 轻量请求：filters=categories
  try {
    const result = await client.getAppDetailsSingle(appId, 'categories', cc, l);
    if (!result?.success || !result.data) {
      return null;
    }
    const categories: AppCategory[] = (result.data.categories ?? []).map((c) => ({
      id: c.id,
      description: c.description ?? '',
    }));
    const hasWorkshop = detectWorkshopSupport(categories);
    const info: AppCategoryInfo = {
      appId,
      categories,
      hasWorkshop,
      workshopUrl: hasWorkshop ? getWorkshopBrowseURL(appId) : '',
      fetchedAt: Date.now(),
    };
    categoryCache.set(appId, { data: info, timestamp: Date.now() });
    return info;
  } catch (err) {
    console.warn(`[SteamKit] fetchAppCategories 请求失败 (app=${appId}):`, err);
    return null;
  }
}

/**
 * 批量检测多个游戏是否支持创意工坊（轻量分类请求）
 *
 * @param appIds Steam App ID 列表
 * @param options 可选配置
 * @returns appId → boolean（是否支持工坊）；查询失败的 appId 不在结果中
 */
export async function fetchBatchWorkshopSupport(
  appIds: number[],
  options?: {
    forceRefresh?: boolean;
    cc?: string;
    l?: string;
    client?: InternalWebAPIClient;
    delayMs?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<Map<number, boolean>> {
  const result = new Map<number, boolean>();
  const delay = options?.delayMs ?? DEFAULT_BATCH_DELAY_MS;
  const total = appIds.length;

  for (let i = 0; i < appIds.length; i++) {
    const info = await fetchAppCategories(appIds[i], options);
    if (info) {
      result.set(appIds[i], info.hasWorkshop);
    }
    options?.onProgress?.(i + 1, total);
    if (i < appIds.length - 1 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return result;
}

// ============================================================
// 便捷查询
// ============================================================

/**
 * 判断某游戏是否支持创意工坊（便捷封装，带缓存）
 *
 * 优先走轻量分类查询；如需更多元数据请使用 `fetchAppMetadata`。
 *
 * @param appId Steam App ID
 * @param options 可选配置
 * @returns true=支持工坊 / false=不支持或查询失败
 */
export async function hasWorkshopSupport(
  appId: number,
  options?: {
    forceRefresh?: boolean;
    cc?: string;
    l?: string;
    client?: InternalWebAPIClient;
  },
): Promise<boolean> {
  const info = await fetchAppCategories(appId, options);
  return info?.hasWorkshop ?? false;
}

/**
 * 获取创意工坊浏览页 URL
 *
 * 注意：此函数仅做 URL 拼接，不验证游戏是否真的支持工坊。
 * 如需先验证再返回，请使用 `fetchAppCategories` 拿到 `workshopUrl` 字段。
 */
export function getWorkshopUrl(appId: number): string {
  return getWorkshopBrowseURL(appId);
}

// ============================================================
// 缓存管理
// ============================================================

/** 清除完整元数据缓存 */
export function clearAppMetadataCache(): void {
  metadataCache.clear();
}

/** 清除轻量分类缓存 */
export function clearAppCategoryCache(): void {
  categoryCache.clear();
}

/** 清除全部缓存（元数据 + 分类） */
export function clearAppDetailsCache(): void {
  metadataCache.clear();
  categoryCache.clear();
}
