# Steam Game Hub

本地优先的 Steam 游戏库与游玩数据分析桌面应用。基于 **Tauri 2 + React 19 + TypeScript**，把游戏库管理、消费分析、价格追踪、生涯报告、社交对比、卡牌挂卡、成就与云存档等能力收进一个应用里；所有个人数据默认保存在本机。

> 非官方项目，与 Valve / Steam 无关联。请勿用于违反 Steam 服务条款的用途，详见[免责声明](#免责声明)。

[![CI](https://github.com/steamplus-kit/steam-game-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/steamplus-kit/steam-game-hub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

## 功能特性

| 模块 | 能力 |
| --- | --- |
| **游戏库** | 游戏列表 / 筛选 / 收藏分组、导入导出、全局搜索、游戏详情、别名与自定义分类 |
| **仪表盘与洞察** | 库概览、游玩时长分布、成就统计、愿望单看板、评论分析、硬件分析 |
| **消费与低价** | 消费记录解析与统计、区域价格对比、史低追踪、价格提醒、价格预测、发行商分析 |
| **报告** | 消费报告、入库报告、生涯报告（事件时间线、年度回顾、跨报告去重合并） |
| **挂卡与工具** | 卡牌挂卡队列与进度、徽章价值分析、成就中心、成就对比、CDKey 批量激活、云存档管理 |
| **社交与家庭** | 好友对比、好友动态时间线、家庭组共享检测与价值分析 |
| **AI 分析** | 游戏库深度分析、游戏人格画像、AI 价格预测；支持 OpenAI / Gemini 及兼容端点（DeepSeek、Moonshot、通义、智谱、SiliconFlow 等） |
| **多平台** | PlayStation 游戏库 / 奖杯 / 好友 / 消费；Nintendo Switch 在线状态（可选外部 sidecar） |
| **数据源** | Steam Web API、Steam Store / Community 接口、AugmentedSteam、ITAD、CheapShark、Epic 免费游戏、绝版游戏、年度大作等 |
| **本地优先** | IndexedDB（Dexie）+ 本地 SQLite 双存储，API Key 本地加密保存，无遥测 |

## 技术栈

- **前端**：React 19、TypeScript、Vite、Tailwind CSS v4、Radix UI、Zustand、React Router、Motion、ECharts
- **桌面端**：Tauri 2（Rust）、SQLite（rusqlite / sqlx）、reqwest、sysinfo
- **本地服务**：`@steam/auth-service`（Express + WebSocket，Steam 认证与 Cookie 同步）、`@steam/steam-client`（ Steam CM 协议客户端，基于 `steam-user`）
- **数据层**：Dexie（IndexedDB）、`@steam/data-core`（CSV/JSON 解析、匹配、货币）、`@steam/sync-core`、`@steam/career-core`、`@steam/achievement-core`
- **SDK**：`@steam/steamkit`（Steam Web API / Internal API 客户端、类型、标识符、AI 模块）

## 项目结构

```
steam-game-hub/
├── apps/
│   └── web/                     # React 前端 + Tauri 桌面端
│       ├── src/                 # 页面、组件、hooks、store、services、db
│       └── src-tauri/           # Rust 后端（commands / db / steam / scheduler / cloud_save）
├── packages/
│   ├── data-core/               # 数据解析、匹配引擎、货币服务、迁移适配
│   ├── shared/                  # 共享类型、常量、工具函数
│   ├── sync-core/               # 同步合并策略与重试
│   ├── career-core/             # 生涯报告归一化、UID、去重
│   ├── achievement-core/        # 成就同步策略
│   ├── auth-service/            # 本地 HTTP + WebSocket 认证服务
│   ├── steamkit/                # Steam Web API / Internal API SDK（@steam/steamkit）
│   └── steam-client/            # Steam CM 协议客户端（@steam/steam-client）
├── docs/                        # 架构与开发文档
└── scripts/                     # 辅助脚本
```

更详细的分层说明见 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)，开发与调试说明见 [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md)。

## 快速开始

前置要求：Node.js ≥ 20、pnpm 10（建议用 `corepack enable`）。桌面端构建还需要 Rust 工具链与 Tauri 平台依赖。

```bash
corepack enable
pnpm install

# 以纯 Web 方式启动开发服务器（Vite 代理 Steam 接口）
pnpm dev

# 以 Tauri 桌面应用方式启动
pnpm tauri:dev
```

生产构建：

```bash
pnpm build        # 构建所有 workspace 包 + 前端静态资源
pnpm tauri:build  # 打包桌面安装包（需要 Rust 工具链）
```

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动 `apps/web` 开发服务器（默认 `http://localhost:5173`） |
| `pnpm build` | 依次构建 `packages/*` 与 `apps/web` |
| `pnpm typecheck` | 所有包与前端类型检查 |
| `pnpm test` | 运行各包与前端单元测试（Vitest） |
| `pnpm lint` / `pnpm format` | ESLint 检查 / Prettier 格式化 |
| `pnpm tauri:dev` / `pnpm tauri:build` | Tauri 桌面端开发 / 打包 |
| `pnpm --filter @steam/auth-service start` | 启动本地认证服务（需先构建） |

## 配置

应用内的 Steam Web API Key、Steam ID、AI API Key 等在 **设置** 页面配置，保存在本机（`user_settings` 敏感字段使用 AES-GCM 加密），不会写入仓库。可选环境变量见 [`.env.example`](./.env.example)：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_GOTY_DATA_BASE` | `/data/goty/` | 年度大作数据根目录，按 `<year>.json` 读取；仓库内置 `2026.json` |
| `VITE_NINTENDO_KIT_URL` | `http://127.0.0.1:4871` | 可选 Nintendo presence sidecar 地址 |
| `AUTH_PORT` / `WS_PORT` | `9876` / `9877` | auth-service HTTP / WebSocket 端口 |
| `AUTH_HOST` | `127.0.0.1` | auth-service 监听地址 |
| `STORAGE_DIR` | `./steam-auth-data` | auth-service 本地数据目录 |

> 可选外部服务：Nintendo Switch 在线状态依赖额外的 `nintendo-kit` sidecar（不在本仓库内），卡牌挂卡与认证增强依赖 `@steam/steam-client`。未启用时其余功能不受影响。

## 数据与隐私

- 游戏库、交易、愿望单、设置等数据保存在浏览器 / WebView 的 IndexedDB（`SteamGameHubDB`）；Tauri 环境下另使用应用数据目录下的 SQLite 数据库。
- 认证服务把凭据加密保存在 `STORAGE_DIR`（默认 `steam-auth-data/`，未配置密钥时自动生成本机密钥文件，权限 `0600`）。
- 仓库不包含任何真实凭据、个人 Steam ID 或生产配置；提交前请确保 `.env`、数据库文件与 `steam-auth-data/` 未被跟踪。

## 免责声明

- 本项目为个人学习与研究用途的开源工具，与 Valve Corporation、Sony Interactive Entertainment、Nintendo 均无关联。
- 卡牌挂卡、游戏模拟、批量激活 CDKey 等功能依赖 Steam 的非公开 / 模拟接口，可能违反 Steam 服务条款并带来账号风险；请自行评估并仅用于个人账号。
- 价格、评测、绝版、会免等数据来自第三方公开接口，可能存在延迟或错误，不构成任何交易建议。
- 本项目按 "AS IS" 提供，不附带任何明示或暗示的担保。

## 许可证

[MIT](./LICENSE) © 2026 steamplus-kit
