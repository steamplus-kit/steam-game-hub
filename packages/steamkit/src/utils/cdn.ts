/**
 * Steam CDN URL 工具函数
 * 
 * 提供生成 Steam CDN 资源链接的统一方法
 * 包括头像、应用图标、头图、胶囊图、截图等
 */

/** Steam CDN 基础地址 */
const CDN_AKAMAI = 'https://cdn.akamai.steamstatic.com';
const CDN_MEDIA = 'https://media.steampowered.com';
const CDN_AVATARS = 'https://avatars.steamstatic.com';
const CDN_SHARED = 'https://shared.akamai.steamstatic.com';

/**
 * 获取 Steam 头像 URL
 * @param avatarHash 头像哈希值
 * @param size 大小：small/medium/full
 */
export function getAvatarURL(avatarHash: string, size: 'small' | 'medium' | 'full' = 'medium'): string {
  if (!avatarHash) return '';
  const sizeSuffix = size === 'small' ? '' : size === 'medium' ? '_medium' : '_full';
  return `${CDN_AVATARS}/${avatarHash}${sizeSuffix}.jpg`;
}

/**
 * 获取 Steam 默认头像 URL
 */
export function getDefaultAvatarURL(): string {
  return `${CDN_AVATARS}/fe7e3aa0dab8a8e1b71e85d4f2b8e6b6e5e8c7c1.jpg`;
}

/**
 * 获取 Steam 应用图标 URL
 * @param appId 应用 ID
 * @param iconHash 图标哈希值
 */
export function getAppIconURL(appId: number, iconHash: string): string {
  return `${CDN_MEDIA}/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`;
}

/**
 * 获取 Steam 应用头图 URL（新版 Store 路径）
 * @param appId 应用 ID
 */
export function getAppHeaderURL(appId: number): string {
  return `${CDN_SHARED}/store_item_assets/steam/apps/${appId}/header.jpg`;
}

/**
 * 获取 Steam 应用旧版头图 URL
 * @param appId 应用 ID
 */
export function getLegacyHeaderURL(appId: number): string {
  return `${CDN_AKAMAI}/steam/apps/${appId}/header.jpg`;
}

/**
 * 获取 Steam 应用胶囊图 URL
 * @param appId 应用 ID
 * @param size 尺寸：120/184/231/467
 */
export function getCapsuleURL(appId: number, size: '120' | '184' | '231' | '467' = '184'): string {
  return `${CDN_AKAMAI}/steam/apps/${appId}/capsule_${size}.jpg`;
}

/**
 * 获取 Steam 应用截图 URL
 * @param appId 应用 ID
 * @param filename 截图文件名
 */
export function getScreenshotURL(appId: number, filename: string): string {
  return `${CDN_AKAMAI}/steam/apps/${appId}/${filename}`;
}

/**
 * 获取 Steam 应用视频预览图 URL
 * @param appId 应用 ID
 * @param movieId 视频 ID
 */
export function getMovieURL(appId: number, movieId: string): string {
  return `${CDN_AKAMAI}/steam/apps/${appId}/${movieId}/movie_max.jpg`;
}

/**
 * 获取 GameID 图标 URL（兼容旧版 CDN 路径）
 * @param appId 应用 ID
 * @param hash 图标哈希
 */
export function getGameIconURL(appId: number, hash: string): string {
  return `${CDN_MEDIA}/steamcommunity/public/images/apps/${appId}/${hash}.jpg`;
}

/**
 * 获取 Steam 商店 URL
 * @param appId 应用 ID
 */
export function getStoreURL(appId: number): string {
  return `https://store.steampowered.com/app/${appId}/`;
}

/**
 * 获取 Steam 社区 URL
 * @param steamId 玩家 SteamID64
 */
export function getCommunityURL(steamId: string): string {
  return `https://steamcommunity.com/profiles/${steamId}`;
}

/**
 * 获取 Steam 应用社区 URL
 * @param appId 应用 ID
 */
export function getAppCommunityURL(appId: number): string {
  return `https://steamcommunity.com/app/${appId}/`;
}
