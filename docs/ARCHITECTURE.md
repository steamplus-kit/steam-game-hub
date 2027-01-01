# 架构说明

## 总览

Steam Game Hub 是一个 Tauri 2 桌面应用（同时可作为纯 Web 应用运行），采用 pnpm workspace 管理前端、核心逻辑包与 Rust 后端。

```mermaid
flowchart TB
    subgraph UI["apps/web (React 19 + Vite)"]
        Pages["页面 pages/*"]
        Components["组件 components/*"]
        Stores["Zustand stores"]
        Services["services/*"]
        DB["Dexie / IndexedDB"]
    end

    subgraph Core["packages/*"]
        DataCore["@steam/data-core"]
        Shared["@steam/shared"]
        SyncCore["@steam/sync-core"]
        CareerCore["@steam/career-core"]
        AchCore["@steam/achievement-core"]
        SteamKit["@steam/steamkit"]
        SteamClient["@steam/steam-client"]
        AuthSvc["@steam/auth-service"]
    end

    subgraph Tauri["apps/web/src-tauri (Rust)"]
        Commands["commands / commands_v2"]
        RustDB["SQLite (db / db_v2)"]
        SteamAPI["steam_api / steam_process / steam_local"]
        Scheduler["scheduler / idle_control"]
        CloudSave["cloud_save / achievement"]
    end

    Pages --> Components --> Stores --> Services
    Services --> DB
    Services --> DataCore
    Services --> SyncCore
    Services --> CareerCore
    Services --> SteamKit
    Services --> SteamClient
    Services -- "Vite proxy (Web)" --> SteamWeb["Steam Web / Store / Community"]
    Services -- "Tauri invoke (Desktop)" --> Commands
    Commands --> RustDB
    Commands --> SteamAPI
    Commands --> Scheduler
    Commands --> CloudSave
    AuthSvc --> SteamClient
    UI -- "HTTP / WS (127.0.0.1:9876)" --> AuthSvc
    SteamClient --> SteamCM["Steam CM Network"]
    SteamKit --> SteamWeb
```

## Workspace 包

| 包 | 路径 | 职责 |
| --- | --- | --- |
| `@steam/web` | `apps/web` | React 前端、Vite 配置、Tauri 后端（`src-tauri`） |
| `@steam/data-core` | `packages/data-core` | 游戏 / 交易 / 时长 / 愿望单的 CSV/JSON 解析、格式检测、匹配引擎、货币识别、旧版数据迁移适配 |
| `@steam/shared` | `packages/shared` | 共享类型、常量（数据库名 / 版本等）、`cn()` 等工具函数 |
| `@steam/sync-core` | `packages/sync-core` | 游戏合并策略、API 数据转换、重试 |
| `@steam/career-core` | `packages/career-core` | 生涯事件的归一化、UID 生成、去重与跨报告合并 |
| `@steam/achievement-core` | `packages/achievement-core` | 成就同步候选构建、增量策略与并发控制 |
| `@steam/steamkit` | `packages/steamkit` | Steam Web API / Internal Web API 客户端、SteamID/GameID 标识符、类型、低价与 AI 模块、策略引擎 |
| `@steam/steam-client` | `packages/steam-client` | 基于 `steam-user` 的 Steam CM 协议客户端：登录、Token 管理、游戏模拟、挂卡队列、PICS 查询、sidecar 脚本 |
| `@steam/auth-service` | `packages/auth-service` | 本地 Express + WebSocket 服务，提供 Steam 登录、TOTP 验证码、Cookie 注入与认证状态推送 |

## 前端分层（apps/web/src）

- `router/`：`createBrowserRouter` + 懒加载路由，包含 Steam / PlayStation / Nintendo 三组页面与平台守卫。
- `pages/`：按功能域拆分页面（仪表盘、游戏库、消费、低价、洞察、报告、社交、挂卡、成就、设置、平台等）。
- `components/`：UI 基础组件（`components/ui`）、动画与图表、布局（侧边栏 / 顶栏 / 全局搜索）、业务组件。
- `store/`：Zustand stores（`gameStore`、`settingsStore`、`idleStore`、`userSettingsStore` 等），通过 `persist.ts` 与 Dexie 同步，`hydrateAllStores()` 在布局挂载时统一水合。
- `services/`：与 Steam、第三方数据源、AI、文件解析、同步引擎等交互的业务服务。
- `db/`：Dexie 数据库 `SteamGameHubDB`，包含 `games`、`transactions`、`playtime`、`wishlist`、`prices`、`settings`、`licenses`、`collections`、`badges`、`friends`、`achievements`、`local_games`、`playtime_sessions`、`reviews`、`dlcs`、`family`、`career_cache`、`platform_users`、`platform_accounts`、`user_settings` 等表。
- `lib/`：通用工具（`api-transport`、加密、解析、格式化等）。

### 双形态运行

`services/` 通过 `lib/api-transport.ts` 适配两种运行环境：

- **Web**：`fetch` 走 Vite 开发代理（`/api/steam`、`/api/steamweb` → `api.steampowered.com`，`/api/steamstore` → `store.steampowered.com`，`/api/steamcommunity` → `steamcommunity.com`，`/api/stoauth` → `127.0.0.1:9876`）。
- **Tauri**：通过 `@tauri-apps/api` 的 `invoke` 调用 Rust 命令，由 Rust 端发请求并访问本地 SQLite。

## Rust 后端（apps/web/src-tauri/src）

| 模块 | 说明 |
| --- | --- |
| `commands.rs` / `commands_v2/` | Tauri 命令注册与 API 代理、缓存命令 |
| `db/`、`db_v2/` | SQLite 持久化：schema、模型、操作、生涯事件与迁移 |
| `steam_api.rs` | Steam Web API 转发（含 Key 注入、参数序列化）与 API Key 存储 |
| `steam_process.rs` / `steam_status.rs` / `steam_local.rs` | 检测本地 Steam 进程与本地配置（如登录用户 VDF） |
| `app_status_poller.rs` | 应用运行状态轮询 |
| `steam_cm_client.rs` | 与 `@steam/steam-client` sidecar 通信 |
| `scheduler/`、`idle_control.rs` | 挂卡队列调度与进度事件（`idle:progress` / `idle:completed` / `idle:error`） |
| `achievement.rs` | 成就数据拉取与缓存 |
| `cloud_save/` | 云存档 VDF 解析与备份管理 |

SQLite 数据库位于系统应用数据目录下的 `steam-game-hub/steam_hub.db`。

## 认证服务

`@steam/auth-service` 在本机监听 HTTP `9876` 与 WebSocket `9877`，为前端提供：

- `POST /api/auth/login` / `POST /api/auth/logout` / `GET /api/auth/status`
- `GET /api/auth/cookies`（Web Cookie 注入）、`GET /api/auth/guard-code`（Steam Guard 验证码）、`POST /api/auth/refresh`

凭据数据通过 `FileStorage` 加密保存到 `STORAGE_DIR/auth.json`，密钥来自显式配置、环境或自动生成的本机密钥文件 `auth.key`（`0600`）。

## 安全与隐私设计

- 所有用户数据默认本机存储，不上传任何遥测。
- `user_settings` 中的 API Key、NPSSO Token 等字段使用 Web Crypto AES-GCM 256 加密，密钥由 PBKDF2（SHA-256，310,000 次迭代）派生。
- Rust 端 `AppConfig` 的 Debug 输出对 `steam_api_key` 做脱敏；AI Key 只在调用时从本地设置读取，不落盘到源码或日志。
- 仓库不包含任何真实凭据或个人数据；示例 SteamID 均为占位值。

## 构建顺序

`pnpm build` 先递归构建 `packages/*`（pnpm 按依赖拓扑排序：`data-core → shared → sync-core / steamkit / steam-client → career-core / achievement-core / auth-service`），再构建 `@steam/web`（`tsc -b && vite build`）。前端通过 Vite alias 与 TS paths 直接引用 workspace 源码，保证开发时热更新。
