/**
 * SteamClient 使用示例
 *
 * 此脚本演示如何：
 * 1. 使用 Refresh Token 登录 Steam
 * 2. 模拟运行游戏
 * 3. 使用挂卡农场
 * 4. 查询 PICS/Depot 信息
 *
 * 运行方式：
 *   npx tsx scripts/example.ts
 */

import { SteamClient } from '../src/index.js';
import type { FarmableGame } from '../src/index.js';

const REFRESH_TOKEN = process.env.STEAM_REFRESH_TOKEN || '';

async function main() {
  if (!REFRESH_TOKEN) {
    console.error('请设置 STEAM_REFRESH_TOKEN 环境变量');
    process.exit(1);
  }

  const client = new SteamClient({
    credentials: {
      refreshToken: REFRESH_TOKEN,
    },
    options: {
      autoRelogin: true,
      dataDirectory: './steam-data',
    },
  });

  client.on('statusChanged', ({ status, error }) => {
    console.log(`[状态] ${status}${error ? ` - ${error}` : ''}`);
  });

  client.on('loggedOn', ({ steamId, accountName }) => {
    console.log(`[登录] ${accountName || steamId}`);
  });

  client.on('gameStarted', ({ appid }) => {
    console.log(`[游戏开始] AppID ${appid}`);
  });

  client.on('gameStopped', ({ appid }) => {
    console.log(`[游戏停止] AppID ${appid}`);
  });

  const loginResult = await client.login();
  if (!loginResult.success) {
    console.error('登录失败:', loginResult.error);
    process.exit(1);
  }

  // 示例 1: 模拟运行单个游戏 5 分钟
  console.log('开始模拟运行 CS2 (730) 5 分钟...');
  client.simulateGame(730, 'Counter-Strike 2');
  await sleep(5 * 60 * 1000);
  client.stopGame(730);

  // 示例 2: 挂卡农场（示例队列）
  const queue: FarmableGame[] = [
    { appid: 730, name: 'Counter-Strike 2', cardsRemaining: 3, cardsTotal: 8, estimatedTimeRemaining: 120 },
  ];

  client.configureFarmer(
    {
      maxConcurrent: 1,
      maxTimePerGame: 10,
      autoRotate: false,
    },
    {
      onLog: (msg) => console.log(msg),
      onGameSwitch: (game) => console.log(`切换到: ${game.name}`),
    }
  );

  client.addToFarmQueue(queue);
  await client.startFarming();

  await sleep(60 * 1000);
  client.stopFarming();

  // 示例 3: PICS 查询
  console.log('查询 CS2 PICS 信息...');
  const pics = client.getPICSClient();
  const depots = await pics.getDepots(730);
  console.log('Depots:', Object.keys(depots));

  client.logout();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch(console.error);
