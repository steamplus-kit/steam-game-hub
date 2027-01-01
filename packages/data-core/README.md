# @steam/data-core

Steam 数据抽取解析核心服务，提供统一的数据解析、类型定义、匹配引擎、货币服务。

## 安装

在 monorepo 内通过 workspace 引用：

```json
{
  "dependencies": {
    "@steam/data-core": "workspace:*"
  }
}
```

## 快速开始

```typescript
import {
  parseGameData,
  parseTransactionData,
  parsePlaytimeData,
  parseWishlistData,
  detectDataFormatAndType,
  matchGames,
  detectCurrencyFromText,
} from '@steam/data-core';

// 1. 自动检测并解析游戏库数据
const gameResult = parseGameData(content, 'steam_games.csv');
if (gameResult.success) {
  console.log(`解析了 ${gameResult.data.length} 款游戏`);
}

// 2. 解析消费历史
const historyResult = parseTransactionData(content, 'history.json');

// 3. 匹配游戏到游戏库
const matchResult = matchGames(historyResult.data, gameResult.data);

// 4. 检测货币
const currency = detectCurrencyFromText('¥ 128.00');
console.log(currency); // 'CNY'
```

## 模块说明

### 类型系统 (`types/`)
- `UnifiedGame` - 游戏基础类型
- `UnifiedTransaction` - 交易记录类型
- `UnifiedLicense` - 许可记录类型
- `UnifiedPlaytime` - 游玩时长类型
- `UnifiedWishlist` - 愿望单类型

### 解析器 (`parsers/`)
- `csv.ts` - 统一 CSV 解析
- `json.ts` - JSON 格式检测与解析
- `detector.ts` - 格式自动检测与路由

### 导入器 (`importers/`)
- `game.ts` - 游戏库导入（CSV/JSON/extracted_games.json）
- `transaction.ts` - 消费历史导入（Steam_Report/JSON/CSV）
- `playtime.ts` - 游玩时长导入（JSON/CSV）
- `wishlist.ts` - 愿望单导入（JSON）

### 匹配引擎 (`matchers/`)
- `normalizer.ts` - 名称标准化与相似度计算（Levenshtein + Jaccard 双算法）
- `engine.ts` - AppID/名称匹配与游戏记录合并

### 货币服务 (`currency/`)
- `config.ts` - 40+ 种货币配置
- `detect.ts` - 货币检测与解析

## 测试

```bash
pnpm test
```
