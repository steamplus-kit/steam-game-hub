# @steam/steamkit

纯 TypeScript 的 Steam 数据 SDK，为 Steam Game Hub 提供 Steam Web API、Internal Web API、标识符解析、类型定义、低价数据与 AI 模块。

## 模块

| 子路径 | 内容 |
| --- | --- |
| `@steam/steamkit` | 统一出口 |
| `@steam/steamkit/client` | `WebAPIClient`、错误类型、重试与限流 |
| `@steam/steamkit/internal` | `InternalWebAPIClient`（Store / Community 内部接口，带熔断与限流） |
| `@steam/steamkit/identifiers` | `SteamID`、`GameID` 解析与转换 |
| `@steam/steamkit/types` | Steam Web API / Store 响应类型 |
| `@steam/steamkit/constants` | API 端点、常量 |
| `@steam/steamkit/utils` | 徽章 / 卡牌掉落 / CDN / 格式化工具 |
| `@steam/steamkit/lowprice` | 区域价格、历史低价、汇率、DLC、绝版追踪 |
| `@steam/steamkit/community` | 社区游戏列表抓取 |
| `@steam/steamkit/ai` | AI 客户端、Provider（OpenAI / Gemini）、提示词与分析组件 |
| `@steam/steamkit/ai/components` | AI 分析 UI 组件（TSX，需 react） |
| `@steam/steamkit/ai/react` | React Provider 与 hooks（需 react） |
| `@steam/steamkit/policy` | 接口调用策略引擎 |

## 使用

```ts
import { WebAPIClient } from '@steam/steamkit';

const client = new WebAPIClient({ apiKey: process.env.STEAM_API_KEY! });
const owned = await client.getOwnedGames('76561198000000000');
```

> 无运行时依赖；`react` 为可选 peer，仅 `@steam/steamkit/ai/react` 与 `@steam/steamkit/ai/components` 需要。
> 根入口与其余子路径均不静态引用 `react`，未安装 `react` 也能正常导入。

## 离线包

```bash
# 在仓库根目录执行：产出 release/offline/steam-steamkit-1.1.0.tgz + manifest.json + OFFLINE.md
pnpm pack:offline

# 打包并做一次"空 store + --offline"真实安装自测
node scripts/pack-offline.mjs --verify

# 打包带 workspace 依赖闭包的其它包
node scripts/pack-offline.mjs --filter @steam/sync-core --closure --verify
```

离线机器安装：

```bash
pnpm add ./steam-steamkit-1.1.0.tgz
```

## 开发

```bash
pnpm --filter @steam/steamkit build
pnpm --filter @steam/steamkit test
```

## License

MIT
