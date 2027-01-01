/**
 * Steam 本地应用状态类型
 *
 * 与 Tauri Rust 端 `steam_status.rs` 通过 camelCase 字段同步。
 */

/** 运行中的应用信息 */
export interface RunningApp {
  /** Steam App ID */
  appId: number;
  /** 应用名称（从注册表或 ACF 获取） */
  name: string;
  /** 进程 ID（若可获取） */
  pid?: number;
}

/** Steam 本地状态汇总（完整版） */
export interface SteamLocalStatus {
  /** Steam 客户端是否正在运行 */
  isRunning: boolean;
  /** Steam 主进程 PID */
  pid?: number;
  /** Steam 安装路径（如 C:\Program Files (x86)\Steam） */
  steamPath?: string;
  /** steam.exe 完整路径 */
  steamExePath?: string;
  /** 当前登录用户 SteamID64 */
  activeUser?: string;
  /** 当前运行的游戏 AppID（兼容旧字段，取 runningApps 第一个） */
  runningAppId?: number;
  /** 当前运行的应用列表 */
  runningApps: RunningApp[];
  /** Steam 库文件夹列表 */
  libraryFolders: string[];
  /** SteamClient DLL（32 位）路径 */
  steamClientDllPath?: string;
  /** SteamClient DLL（64 位）路径 */
  steamClientDll64Path?: string;
  /** 已安装应用数量 */
  installedCount: number;
  /** 总应用数量（包含未安装） */
  totalApps: number;
  /** 已安装应用总占用磁盘空间（字节） */
  totalSizeOnDisk: number;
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
  /** 最后游玩时间（Unix 秒） */
  lastPlayed: number;
  /** 安装状态标志 */
  stateFlags: number;
  /** 是否已安装 */
  isInstalled: boolean;
  /** 扫描时间（Unix 毫秒） */
  scannedAt: number;
}

/** 本地应用扫描结果汇总 */
export interface LocalAppsSummary {
  /** 本地游戏列表 */
  games: LocalGame[];
  /** 已安装数量 */
  installedCount: number;
  /** 总应用数量 */
  totalApps: number;
  /** 总占用磁盘空间（字节） */
  totalSizeOnDisk: number;
  /** 扫描时间（Unix 毫秒） */
  scannedAt: number;
}
