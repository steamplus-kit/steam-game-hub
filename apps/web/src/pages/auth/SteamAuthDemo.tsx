/**
 * Steam 认证演示页面
 *
 * 展示如何使用 useSteamAuth hook 进行登录、状态同步、Cookie 注入
 */

import { useState } from 'react';
import { useSteamAuth, injectSteamCookies } from '@/hooks/useSteamAuth';

export function SteamAuthDemo() {
  const {
    authStatus,
    isConnected,
    isLoading,
    error,
    login,
    logout,
    getWebCookies,
    refreshToken,
    connect,
    disconnect,
  } = useSteamAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [sharedSecret, setSharedSecret] = useState('');

  /**
   * 处理登录
   */
  const handleLogin = async () => {
    if (!username || !password) {
      alert('请输入用户名和密码');
      return;
    }

    const success = await login(username, password, sharedSecret || undefined);
    if (success) {
      alert('登录成功！');
    }
  };

  /**
   * 处理登出
   */
  const handleLogout = async () => {
    await logout();
    alert('已登出');
  };

  /**
   * 获取并注入 Cookie
   */
  const handleInjectCookies = async () => {
    const cookies = await getWebCookies();
    if (cookies) {
      injectSteamCookies(cookies);
      alert('Cookie 已注入浏览器！现在可以在 Steam 社区页面使用已登录状态。');
    } else {
      alert('获取 Cookie 失败，请确保已登录');
    }
  };

  /**
   * 格式化时间
   */
  const formatRemaining = (seconds?: number): string => {
    if (!seconds) return '-';
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes}分${secs}秒`;
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold mb-8">Steam 认证演示</h1>

        {/* 连接状态 */}
        <div className="bg-gray-800 rounded-lg p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">连接状态</h2>
          <div className="flex items-center gap-4">
            <span
              className={`inline-block w-3 h-3 rounded-full ${
                isConnected ? 'bg-green-500' : 'bg-red-500'
              }`}
            />
            <span>{isConnected ? '已连接到认证服务' : '未连接'}</span>
            <button
              onClick={isConnected ? disconnect : connect}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded transition-colors"
            >
              {isConnected ? '断开' : '连接'}
            </button>
          </div>
        </div>

        {/* 错误信息 */}
        {error && (
          <div className="bg-red-900/50 border border-red-500 rounded-lg p-4 mb-6">
            <p className="text-red-300">{error}</p>
          </div>
        )}

        {/* 登录表单 */}
        {!authStatus?.isLoggedIn && (
          <div className="bg-gray-800 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">登录</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">用户名</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded focus:outline-none focus:border-blue-500"
                  placeholder="Steam 用户名"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">密码</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded focus:outline-none focus:border-blue-500"
                  placeholder="Steam 密码"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">
                  SharedSecret (可选)
                </label>
                <input
                  type="text"
                  value={sharedSecret}
                  onChange={(e) => setSharedSecret(e.target.value)}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded focus:outline-none focus:border-blue-500"
                  placeholder="Steam Guard SharedSecret"
                />
                <p className="text-xs text-gray-400 mt-1">
                  如果启用了 Steam Guard 双因素认证，请提供 SharedSecret
                </p>
              </div>
              <button
                onClick={handleLogin}
                disabled={isLoading}
                className="w-full px-6 py-3 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 rounded font-semibold transition-colors"
              >
                {isLoading ? '登录中...' : '登录'}
              </button>
            </div>
          </div>
        )}

        {/* 认证状态 */}
        {authStatus && (
          <div className="bg-gray-800 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">认证状态</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-400">登录状态</p>
                <p className="text-lg font-medium">
                  {authStatus.isLoggedIn ? '✅ 已登录' : '❌ 未登录'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-400">Steam ID</p>
                <p className="text-lg font-medium">{authStatus.steamId ?? '-'}</p>
              </div>
              <div>
                <p className="text-sm text-gray-400">账户名</p>
                <p className="text-lg font-medium">{authStatus.accountName ?? '-'}</p>
              </div>
              <div>
                <p className="text-sm text-gray-400">Access Token 有效</p>
                <p className="text-lg font-medium">
                  {authStatus.isAccessTokenValid ? '✅ 有效' : '❌ 已过期'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-400">Access Token 剩余时间</p>
                <p className="text-lg font-medium">
                  {formatRemaining(authStatus.accessTokenRemaining)}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-400">Refresh Token 剩余时间</p>
                <p className="text-lg font-medium">
                  {formatRemaining(authStatus.refreshTokenRemaining)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Steam Guard 验证码 */}
        {authStatus?.guardCode && (
          <div className="bg-gray-800 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">Steam Guard 验证码</h2>
            <div className="text-center">
              <p className="text-5xl font-mono font-bold tracking-widest text-green-400">
                {authStatus.guardCode}
              </p>
              <p className="text-sm text-gray-400 mt-2">
                剩余有效时间: {authStatus.guardCodeRemaining}秒
              </p>
              <div className="mt-4 bg-gray-700 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-green-500 h-full transition-all duration-1000"
                  style={{
                    width: `${((authStatus.guardCodeRemaining ?? 0) / 30) * 100}%`,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* 操作按钮 */}
        {authStatus?.isLoggedIn && (
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4">操作</h2>
            <div className="flex flex-wrap gap-4">
              <button
                onClick={handleInjectCookies}
                className="px-6 py-3 bg-blue-600 hover:bg-blue-700 rounded font-semibold transition-colors"
              >
                注入 Web Cookie
              </button>
              <button
                onClick={refreshToken}
                className="px-6 py-3 bg-yellow-600 hover:bg-yellow-700 rounded font-semibold transition-colors"
              >
                刷新 Token
              </button>
              <button
                onClick={handleLogout}
                className="px-6 py-3 bg-red-600 hover:bg-red-700 rounded font-semibold transition-colors"
              >
                登出
              </button>
            </div>
            <p className="text-sm text-gray-400 mt-4">
              💡 提示: 点击"注入 Web Cookie"后，可以在新标签页访问 Steam
              社区或商店，将自动使用已登录状态。
            </p>
          </div>
        )}

        {/* 使用说明 */}
        <div className="bg-gray-800/50 rounded-lg p-6 mt-8">
          <h2 className="text-xl font-semibold mb-4">使用说明</h2>
          <ol className="list-decimal list-inside space-y-2 text-gray-300">
            <li>
              首先启动 Steam 认证服务: <code className="bg-gray-700 px-2 py-1 rounded">npm run start:auth</code>
            </li>
            <li>输入 Steam 用户名和密码进行登录</li>
            <li>
              如果启用了 Steam Guard，需要提供 <code className="bg-gray-700 px-2 py-1 rounded">SharedSecret</code>
            </li>
            <li>登录成功后，可以查看实时验证码和认证状态</li>
            <li>点击"注入 Web Cookie"可以在浏览器中同步登录状态</li>
            <li>WebSocket 会自动推送认证状态变更和验证码更新</li>
          </ol>
        </div>
      </div>
    </div>
  );
}

export default SteamAuthDemo;
