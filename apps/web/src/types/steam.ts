/**
 * Steam 相关类型定义（与 Rust 端对应）
 */

/** Steam 客户端运行状态 */
export interface SteamStatus {
  /** Steam 是否正在运行 */
  isRunning: boolean;
  /** Steam 主进程 PID */
  pid?: number;
  /** Steam 安装路径 */
  steamPath?: string;
  /** steam.exe 完整路径 */
  steamExePath?: string;
  /** 当前登录用户 SteamID64 */
  activeUser?: string;
  /** 当前运行的游戏 AppID */
  runningAppId?: number;
  /** Steam 库文件夹列表 */
  libraryFolders: string[];
  /** 最后检测时间（Unix 毫秒） */
  lastChecked: number;
}

/** 本地游戏记录（ACF 解析结果） */
export interface LocalGame {
  /** Steam App ID */
  appId: number;
  /** 游戏名称 */
  name: string;
  /** 安装目录名 */
  installDir: string;
  /** 完整安装路径 */
  installPath: string;
  /** 所属库文件夹路径 */
  libraryPath: string;
  /** 磁盘占用（字节） */
  sizeOnDisk: number;
  /** 最后更新时间（Unix 秒） */
  lastUpdated: number;
  /** 安装状态标志 */
  stateFlags: number;
  /** 是否已安装 */
  isInstalled: boolean;
  /** 扫描时间（Unix 毫秒） */
  scannedAt: number;
}
