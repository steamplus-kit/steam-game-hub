# 开发指南

## 环境要求

- Node.js ≥ 20（推荐 22）
- pnpm 10（`corepack enable` 后会使用 `package.json` 中的 `packageManager` 版本）
- 桌面端：Rust stable + [Tauri 2 平台依赖](https://v2.tauri.app/start/prerequisites/)（macOS 需 Xcode Command Line Tools，Linux 需 webkit2gtk 等，Windows 需 WebView2）

## 安装与启动

```bash
pnpm install
pnpm dev            # Web 开发服务器 http://localhost:5173
pnpm tauri:dev      # Tauri 桌面端
```

首次安装 `@steam/steam-client` 依赖的 `steam-user` 可能需要本机编译环境（node-gyp / python / C++ 工具链）。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm build` | 构建全部 workspace 包与前端 |
| `pnpm build:packages` | 只构建 `packages/*` |
| `pnpm typecheck` | 全部 TypeScript 类型检查 |
| `pnpm test` | 运行全部 Vitest 测试 |
| `pnpm lint` | ESLint |
| `pnpm format` / `pnpm format:check` | Prettier 格式化 / 校验 |
| `pnpm tauri:build` | 打包 Tauri 桌面安装包 |

## 认证服务

```bash
pnpm build
pnpm --filter @steam/auth-service start
```

默认监听 `127.0.0.1:9876`（HTTP）与 `9877`（WebSocket），可通过 `AUTH_PORT`、`WS_PORT`、`AUTH_HOST`、`STORAGE_DIR` 覆盖。详细接口见 [`packages/auth-service/README.md`](../packages/auth-service/README.md)。

## 数据源与环境变量

复制 `.env.example` 为 `.env` 按需修改（`.env` 已被忽略）：

- `VITE_GOTY_DATA_BASE`：年度大作 JSON 根目录，默认使用 `apps/web/public/data/goty/`。
- `VITE_NINTENDO_KIT_URL`：可选 Nintendo presence sidecar 地址。
- `AUTH_*` / `STORAGE_DIR`：auth-service 配置。

Steam Web API Key、Steam ID、AI 供应商配置均在应用「设置」页填写，保存到本地 IndexedDB。

## 本地数据位置

- 前端 IndexedDB：数据库名 `SteamGameHubDB`（Dexie）。
- Tauri SQLite：应用数据目录下的 `steam-game-hub/steam_hub.db`
  - macOS：`~/Library/Application Support/<bundle-id>/steam-game-hub/steam_hub.db` 所在应用数据目录
  - Windows：`%APPDATA%\<bundle-id>\steam-game-hub\steam_hub.db`
  - Linux：`~/.local/share/<bundle-id>/steam-game-hub/steam_hub.db`
- auth-service：`STORAGE_DIR`（默认 `./steam-auth-data/`）。

这些目录与文件已被 `.gitignore` 忽略，请勿提交。

## 代码约定

- TypeScript strict；避免 `any`（ESLint 仅告警）。
- 新页面在 `apps/web/src/router/index.tsx` 懒加载注册，并在 `components/layout/Sidebar.tsx` 加入导航。
- 跨模块共享逻辑优先下沉到 `packages/*`，前端只保留框架耦合代码。
- 提交前运行 `pnpm typecheck && pnpm test && pnpm build`。
- 不要把真实 API Key、Cookie、Steam 凭据、个人 SteamID 写入源码、测试或文档。

## 常见问题

- **Steam 请求 403 / CORS**：Web 形态依赖 Vite 代理，请通过 `pnpm dev` 访问，不要直接打开构建产物。
- **`steam-auth-data` 出现明文**：仅在显式设置 `allowPlaintext` 时才会明文落盘；默认自动生成本机密钥加密。
- **Tauri 构建失败**：先确认 Rust 工具链与系统依赖齐全；`apps/web/src-tauri/gen/` 会在构建时自动生成。
- **端口冲突**：auth-service 端口可通过环境变量修改，同时需同步 `apps/web/vite.config.ts` 中 `/api/stoauth` 等代理目标。
