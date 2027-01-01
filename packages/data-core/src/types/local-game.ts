/**
 * 统一本地游戏类型定义（ACF 解析结果）
 */

/** 统一本地游戏记录（ACF 解析结果） */
export interface UnifiedLocalGame {
  /** Steam App ID */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 安装目录名（ACF 中的 installdir） */
  installDir: string;
  /** 完整安装路径 */
  installPath: string;
  /** 所属库文件夹路径 */
  libraryPath: string;
  /** 磁盘占用（字节） */
  sizeOnDisk: number;
  /** 最后更新时间（Unix 秒） */
  lastUpdated: number;
  /** 安装状态标志（StateFlags） */
  stateFlags: number;
  /** 是否已安装（StateFlags bit 4） */
  isInstalled: boolean;
  /** 扫描时间（Unix 毫秒） */
  scannedAt: number;
}
