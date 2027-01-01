# @steam/steam-client

基于 [node-steam-user](https://github.com/DoctorMcKay/node-steam-user) 封装的 Steam CM Protocol 客户端，为 steam-game-hub 提供游戏模拟、挂卡、PICS/Depot 访问能力。

## 功能

- **Steam CM Protocol 登录**：支持账号密码或 Refresh Token 登录
- **游戏模拟运行**：让 Steam 服务器认为游戏正在运行，用于挂时长和挂卡
- **挂卡农场**：队列管理、自动轮换、并发控制
- **PICS 访问**：获取应用/包信息、Depot 列表

## 安装

```bash
pnpm --filter @steam/steam-client build
```

> 注意：`steam-user` 依赖包含原生模块（如 lzma），首次安装可能需要编译环境。

## 使用示例

### 基本登录和游戏模拟

```typescript
import { SteamClient } from '@steam/steam-client';

const client = new SteamClient({
  credentials: {
    // 推荐：使用 refresh token
    refreshToken: 'your-refresh-token',
    // 或账号密码
    // accountName: 'your-username',
    // password: 'your-password',
  },
});

client.on('loggedOn', ({ steamId }) => {
  console.log('Logged in:', steamId);

  // 模拟运行 CS2
  client.simulateGame(730, 'Counter-Strike 2');
});

client.on('error', ({ error }) => {
  console.error('Steam client error:', error);
});

await client.login();
```

### 挂卡农场

```typescript
import type { FarmableGame } from '@steam/steam-client';

const queue: FarmableGame[] = [
  { appid: 730, name: 'CS2', cardsRemaining: 3, cardsTotal: 8, estimatedTimeRemaining: 120 },
  { appid: 440, name: 'TF2', cardsRemaining: 2, cardsTotal: 5, estimatedTimeRemaining: 90 },
];

client.configureFarmer(
  {
    maxConcurrent: 1,
    maxTimePerGame: 180,
    autoRotate: true,
    switchInterval: 3600,
  },
  {
    onGameSwitch: (game) => console.log('Switching to:', game.name),
    onCardDrop: (status) => console.log('Card dropped:', status),
    onLog: (msg) => console.log(msg),
  }
);

client.addToFarmQueue(queue);
await client.startFarming();
```

### PICS / Depot 查询

```typescript
const pics = client.getPICSClient();
const appInfo = await pics.getAppInfo(730);
console.log(appInfo?.appinfo);

const depots = await pics.getDepots(730);
console.log(depots);
```

## 架构位置

```
steam-game-hub (Tauri)
├── apps/web (前端 React)
├── packages/steam-client           ← 本包（CM Protocol 层）
├── packages/steamkit (Web API 层)
└── packages/* (业务核心)
```

在 Tauri 应用中，`@steam/steam-client` 通常通过以下方式运行：

1. **Tauri Sidecar**：打包为独立 Node.js 进程，通过 IPC 与 Rust 后端通信
2. **Electron 主进程**：如果未来迁移到 Electron
3. **独立 Node.js 服务**：本地启动服务，通过 HTTP/WebSocket 与前端通信

## 注意事项

- 本包依赖 Node.js 运行时，**不能在浏览器中直接运行**
- 模拟游戏运行可能违反 Steam 服务条款，请仅用于个人账号
- 建议控制并发游戏数量（1-3 个），避免触发 Steam 风控

## License

MIT
