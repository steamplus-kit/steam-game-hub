import type { DLCRecord, DLCRecordType } from '../db/types';
import type { SteamClient } from './steam-client';
import type { SteamStoreAppDetailsData } from '@steam/steamkit';
import {
  detectDLCType as detectDLCTypeCore,
  transformAppDetailsToStoreMetadata,
  isDLC as isDLCCore,
  type DLCType as CoreDLCType,
  type RawAppDetailsData,
} from '@steam/data-core';
import { fetchDlcInfo } from './augmented-steam-metadata';

/**
 * DLC 服务类型别名（与 DLCRecordType 对齐）
 *
 * 兼容历史导出 `DLCType`，内部统一使用 steam-data-core 的 detectDLCType。
 */
export type DLCType = DLCRecordType;

/**
 * 将 steam-data-core 的 DLCType（9 种）映射为 DLCRecordType
 *
 * steam-data-core 的 detectDLCType 返回：
 *   soundtrack / artbook / demo / season_pass / cosmetic / character / map / bundle / regular
 *
 * DLCRecord.type 需要映射：
 *   - regular → 'dlc'
 *   - 其余一一对应
 */
function mapDLCType(coreType: CoreDLCType): DLCRecordType {
  if (coreType === 'regular') return 'dlc';
  // steam-data-core 不产出 'expansion'，但历史数据可能有；新数据统一归入 'dlc'
  return coreType as DLCRecordType;
}

/**
 * 根据 appdetails 数据推断 DLC 类型（使用 steam-data-core 的 detectDLCType）
 *
 * 优先使用 type + name 双信号判定，覆盖 9 种 DLC 语义类型。
 */
export function determineDLCType(data: SteamStoreAppDetailsData): DLCRecordType {
  // type=music 或 type=dlc 或 type=demo 才走 DLC 类型推断
  if (!isDLCCore({ type: data.type })) {
    // 非 DLC 应用（如 game/software），返回 'dlc' 作为兜底
    return 'dlc';
  }
  return mapDLCType(detectDLCTypeCore(data.name, data.type));
}

/**
 * 根据 DLC 名称推断类型（AugmentedSteam 无 type 信号时的降级方案）
 *
 * 复用 steam-data-core 的 detectDLCType，仅凭 name 推断。
 */
export function inferDLCTypeFromName(name: string): DLCRecordType {
  return mapDLCType(detectDLCTypeCore(name, 'dlc'));
}

/**
 * 从原始 appdetails.data 抽取增强字段，填充到 DLCRecord 的元数据扩展字段
 *
 * 使用 steam-data-core 的 transformAppDetailsToStoreMetadata 完成标准化，
 * 再提取 DLCRecord 所需的子集字段。这样保证与数据核心层的一致性，
 * 避免在服务层重复实现字段抽取逻辑。
 */
function enrichRecordFromAppDetails(
  record: DLCRecord,
  data: SteamStoreAppDetailsData,
): DLCRecord {
  // SteamStoreAppDetailsData 与 RawAppDetailsData 结构兼容，可直接转换
  const metadata = transformAppDetailsToStoreMetadata(
    record.appId,
    data as unknown as RawAppDetailsData,
  );

  return {
    ...record,
    // 增强字段
    requiredAge: metadata.requiredAge,
    appType: metadata.type,
    developers: metadata.developers.length > 0 ? metadata.developers : undefined,
    publishers: metadata.publishers.length > 0 ? metadata.publishers : undefined,
    genres: metadata.genres.length > 0 ? metadata.genres : undefined,
    shortDescription: metadata.shortDescription,
    website: metadata.website,
    capsuleImageV5: metadata.capsuleImageV5,
    background: metadata.background,
    contentDescriptorIds: metadata.contentDescriptors?.ids.length
      ? metadata.contentDescriptors.ids
      : undefined,
    contentDescriptorNotes: metadata.contentDescriptors?.notes ?? undefined,
    ageRatings: metadata.ratings.length > 0 ? metadata.ratings : undefined,
    systemRequirements: {
      pc: metadata.systemRequirements.pc?.minimum,
      mac: metadata.systemRequirements.mac?.minimum,
      linux: metadata.systemRequirements.linux?.minimum,
    },
    fullgame: metadata.fullgame ?? undefined,
    controllerSupport: metadata.controllerSupport,
    platforms: metadata.platforms,
    // 使用增强后的 type（更精确的 DLCType）
    type: determineDLCType(data),
  };
}

export interface DLCService {
  syncDLCsForGames: (
    client: SteamClient,
    baseGameAppIds: number[],
    options?: { onProgress?: (done: number, total: number) => void },
  ) => Promise<DLCRecord[]>;

  /**
   * 使用 AugmentedSteam API 获取 DLC 信息（快速，但无价格数据）
   * 适用于快速获取 DLC 列表，价格数据需后续通过 Steam API 补充
   */
  fetchDLCsFromAugSteam: (
    baseGameAppIds: number[],
    options?: { onProgress?: (done: number, total: number) => void },
  ) => Promise<DLCRecord[]>;
}

export const dlcService: DLCService = {
  async syncDLCsForGames(client, baseGameAppIds, options) {
    const allRecords: DLCRecord[] = [];
    let processed = 0;

    for (const baseGameAppId of baseGameAppIds) {
      try {
        // 1. 优先使用 getDLCs 获取 DLC ID 列表
        let dlcIds = await client.getDLCs(baseGameAppId);

        // 2. 降级：从 appdetails 的 data.dlc 字段获取
        //    getDLCs 依赖 /api/dlcforapp 端点，可能不稳定；
        //    appdetails 的 data.dlc 字段是一个数字数组，包含该游戏的所有 DLC App ID
        if (dlcIds.length === 0) {
          try {
            const baseDetails = await client.getAppDetails(
              [baseGameAppId],
              'basic',
              'cn',
              'schinese',
            );
            const baseDetail = baseDetails[baseGameAppId] || baseDetails[String(baseGameAppId)];
            if (baseDetail?.success && baseDetail?.data?.dlc && baseDetail.data.dlc.length > 0) {
              dlcIds = baseDetail.data.dlc;
              console.log(
                `[DLCService] 主游戏 ${baseGameAppId} 从 appdetails 降级获取到 ${dlcIds.length} 个 DLC`,
              );
            }
          } catch (fallbackErr) {
            console.warn(
              `[DLCService] 主游戏 ${baseGameAppId} appdetails 降级也失败`,
              fallbackErr,
            );
          }
        }

        if (dlcIds.length === 0) {
          processed += 1;
          options?.onProgress?.(processed, baseGameAppIds.length);
          continue;
        }

        // 3. 获取 DLC 详情（filters 用 'price_overview,basic' 而非默认值，因为 DLC 无子 DLC，不需要 dlc filter）
        const details = await client.getAppDetails(
          dlcIds,
          'price_overview,basic',
          'cn',
          'schinese',
        );
        const now = Date.now();

        for (const appId of dlcIds) {
          const detail = details[appId] || details[String(appId)];
          // 检查 success 字段，只处理成功的响应
          if (!detail?.success) continue;
          const data = detail?.data;
          if (!data) continue;
          const po = data.price_overview;
          const record: DLCRecord = {
            appId,
            baseGameAppId,
            name: data.name || `App ${appId}`,
            type: determineDLCType(data),
            currentPrice: po ? po.final / 100 : null,
            originalPrice: po ? po.initial / 100 : null,
            discountPercent: po ? po.discount_percent : 0,
            currency: po ? po.currency : 'CNY',
            isOwned: false,
            isInstalled: false,
            releaseDate: data.release_date?.date,
            headerImage: data.header_image,
            updatedAt: now,
            source: 'internal-api',
          };
          // 使用 steam-data-core 增强字段
          allRecords.push(enrichRecordFromAppDetails(record, data));
        }
      } catch (err) {
        console.warn(`[DLCService] 同步主游戏 ${baseGameAppId} 的 DLC 失败，降级跳过`, err);
      }
      processed += 1;
      options?.onProgress?.(processed, baseGameAppIds.length);
    }

    return allRecords;
  },

  async fetchDLCsFromAugSteam(baseGameAppIds, options) {
    const allRecords: DLCRecord[] = [];
    let processed = 0;

    for (const baseGameAppId of baseGameAppIds) {
      try {
        const dlcInfo = await fetchDlcInfo(baseGameAppId);
        // 显式处理空数据：null/undefined/空数组都跳过内层处理
        if (dlcInfo && dlcInfo.length > 0) {
          const now = Date.now();
          for (const dlc of dlcInfo) {
            // 检查 appId 必须存在
            if (!dlc.appId) continue;
            // 统一 name 处理：避免 undefined/空字符串传入 inferDLCTypeFromName
            const name = dlc.name || `App ${dlc.appId}`;
            const record: DLCRecord = {
              appId: dlc.appId,
              baseGameAppId,
              name,
              type: inferDLCTypeFromName(name),
              currentPrice: null, // AugmentedSteam 不返回价格
              originalPrice: null,
              discountPercent: 0,
              currency: 'CNY',
              isOwned: false,
              isInstalled: false,
              headerImage: dlc.icon || undefined,
              updatedAt: now,
              source: 'augmented-steam',
            };
            allRecords.push(record);
          }
        }
      } catch (err) {
        console.warn(`[DLCService] AugmentedSteam 获取 ${baseGameAppId} 的 DLC 失败`, err);
      }
      processed += 1;
      options?.onProgress?.(processed, baseGameAppIds.length);
    }

    return allRecords;
  },
};
