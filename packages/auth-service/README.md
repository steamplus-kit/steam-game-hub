# @steam/auth-service - Steam 认证服务

本地 HTTP + WebSocket 服务，提供 Steam 认证状态同步，实现桌面端登录 → Web 页面自动同步。

## 功能特性

- ✅ Steam OAuth 登录（支持 2FA）
- ✅ TOTP 验证码生成（Steam Guard）
- ✅ Token 生命周期管理（自动刷新）
- ✅ 本地 HTTP API 服务
- ✅ WebSocket 实时状态推送
- ✅ 安全的本地数据存储（支持加密）

## 架构

```
┌─────────────────────────────────────────────────────────────────┐
│                      用户操作流程                                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐    Token/Session    ┌───────────────────┐    │
│  │  桌面客户端    │  ◄──────────────►  │  steam-game-hub   │    │
│  │ (auth-service)│                    │    Web 前端        │    │
│  └──────┬───────┘                    └────────┬──────────┘    │
│         │                                      │               │
│         │ ① 登录并获取 Token                     │               │
│         ▼                                      │               │
│  ┌──────────────┐                              │               │
│  │  Steam API    │                              │               │
│  │  (OAuth)      │                              │               │
│  └──────┬───────┘                              │               │
│         │                                      │               │
│         │ ② 生成 Web Cookie                      │               │
│         │    steamLoginSecure                    │               │
│         │    sessionid                           │               │
│         ▼                                      ▼               │
│  ┌──────────────────────────────────────────────────────┐      │
│  │              共享认证状态层                              │      │
│  │  (HTTP API + WebSocket)                               │      │
│  └──────────────────────────────────────────────────────┘      │
│         │                                      │               │
│         ▼                                      ▼               │
│  ┌──────────────┐                    ┌───────────────────┐    │
│  │  本地认证数据  │                    │   Web 浏览器       │    │
│  │  (auth.json)  │                    │  (useSteamAuth)   │    │
│  └──────────────┘                    └───────────────────┘    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## 快速开始

### 1. 安装依赖

```bash
cd steam-game-hub
pnpm install
```

### 2. 启动认证服务

```bash
# 从根目录启动
pnpm --filter @steam/auth-service start

# 或者进入包目录启动
cd packages/auth-service
npm start
```

### 3. 在 Web 应用中使用

```tsx
import { useSteamAuth, injectSteamCookies } from '@/hooks/useSteamAuth';

function MyComponent() {
  const { authStatus, isConnected, login, logout, getWebCookies } = useSteamAuth();

  const handleLogin = async () => {
    await login('username', 'password', 'shared_secret');
  };

  const handleInjectCookies = async () => {
    const cookies = await getWebCookies();
    if (cookies) {
      injectSteamCookies(cookies);
    }
  };

  return (
    <div>
      <p>状态: {isConnected ? '已连接' : '未连接'}</p>
      <p>登录: {authStatus?.isLoggedIn ? '是' : '否'}</p>
      {authStatus?.guardCode && <p>验证码: {authStatus.guardCode}</p>}
    </div>
  );
}
```

## API 接口

### HTTP API

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/health` | GET | 健康检查 |
| `/api/auth/status` | GET | 获取认证状态 |
| `/api/auth/login` | POST | 登录 |
| `/api/auth/logout` | POST | 登出 |
| `/api/auth/cookies` | GET | 获取 Web Cookie |
| `/api/auth/guard-code` | GET | 获取当前验证码 |
| `/api/auth/refresh` | POST | 刷新 Token |

### WebSocket 消息

| 类型 | 说明 |
|------|------|
| `auth_state_changed` | 认证状态变更 |
| `token_refreshed` | Token 已刷新 |
| `guard_code_updated` | 验证码更新 |
| `error` | 错误信息 |
| `connected` | 连接确认 |
| `pong` | 心跳响应 |

## 配置

### 环境变量

```bash
AUTH_PORT=9876          # HTTP 服务端口
WS_PORT=9877            # WebSocket 服务端口
AUTH_HOST=127.0.0.1     # 绑定地址
STORAGE_DIR=./steam-auth-data  # 存储目录
```

### 代码配置

```typescript
import { createAuthService } from '@steam/auth-service';

const service = await createAuthService({
  port: 9876,
  wsPort: 9877,
  host: '127.0.0.1',
  storageDir: './my-auth-data',
  enableCors: true,
  allowedOrigins: ['http://localhost:3000'],
  enableLogging: true,
});
```

## 安全注意事项

1. **仅绑定 localhost** - 服务默认只监听 `127.0.0.1`，不对外暴露
2. **CORS 限制** - 只允许配置的 Origin 访问
3. **本地存储** - 认证数据存储在本地文件系统
4. **可选加密** - 支持 AES-256 加密存储认证数据

## 文件结构

```
packages/auth-service/
├── src/
│   ├── server/
│   │   └── index.ts      # HTTP + WebSocket 服务器
│   ├── storage/
│   │   └── index.ts      # 文件存储实现
│   ├── types.ts          # 类型定义
│   └── index.ts          # 主入口
├── package.json
├── tsconfig.json
└── README.md
```

## 开发

```bash
# 开发模式（监听文件变化）
pnpm dev

# 类型检查
pnpm typecheck

# 运行测试
pnpm test
```

## 与现有系统集成

### 在 Tauri 应用中使用

```typescript
// src-tauri/src/commands.rs
#[tauri::command]
async fn start_auth_service() -> Result<String, String> {
    // 启动认证服务
    Ok("Auth service started".to_string())
}
```

### 在现有 Web 页面中集成

```typescript
// 在现有页面组件中
import { useSteamAuth } from '@/hooks/useSteamAuth';

export function ExistingPage() {
  const { authStatus } = useSteamAuth();

  // 使用认证状态
  if (authStatus?.isLoggedIn) {
    // 用户已登录，可以获取 Cookie 并注入
  }
}
```

## 故障排除

### 服务无法启动

1. 检查端口是否被占用
2. 确保 Node.js 版本 >= 18
3. 检查依赖是否安装完整

### WebSocket 连接失败

1. 确保认证服务已启动
2. 检查防火墙设置
3. 确认端口配置正确

### 登录失败

1. 检查用户名和密码是否正确
2. 如果启用了 2FA，确保提供了 SharedSecret
3. 检查网络连接

## License

MIT
