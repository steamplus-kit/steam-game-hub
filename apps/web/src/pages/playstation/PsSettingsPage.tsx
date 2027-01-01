/**
 * PlayStation 设置页面
 * PSN 账户配置、NPSSO Token 管理、同步设置、显示偏好、数据管理
 */

import { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Settings, User, Unlink, Eye, EyeOff, Shield, Key,
  RefreshCw, Download, Upload, Trash2, Database, Monitor,
  Clock, Palette, CheckCircle2, XCircle, AlertTriangle,
  ChevronDown, LoaderCircle, HardDrive,
  Info, Bug, Zap, Save,
  ExternalLink, HelpCircle, Gamepad2, Trophy,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { usePlatformStore } from '../../store/platformStore';
import { PS_COLORS, PS_BUTTONS } from './constants';

// ─── 类型定义 ───

/** 同步频率选项 */
type SyncFrequency = 'hourly' | '6hours' | 'daily' | 'manual';

/** 视图模式 */
type ViewMode = 'grid' | 'list';

/** 语言偏好 */
type Language = 'zh-CN' | 'en-US' | 'ja-JP';

/** 主题偏好 */
type Theme = 'dark' | 'light' | 'system';

/** 奖杯稀有度显示模式 */
type TrophyRarityDisplay = 'percentage' | 'label' | 'both';

/** PSN 连接状态 */
type ConnectionStatus = 'connected' | 'disconnected' | 'testing';

/** 同步设置 */
interface SyncSettings {
  autoSyncGames: boolean;
  autoSyncTrophies: boolean;
  autoSyncFriends: boolean;
  frequency: SyncFrequency;
  lastSyncTime: number | null;
}

/** 显示偏好 */
interface DisplayPreferences {
  defaultViewMode: ViewMode;
  trophyRarityDisplay: TrophyRarityDisplay;
  language: Language;
  theme: Theme;
}

/** 数据存储信息 */
interface StorageInfo {
  gamesCount: number;
  trophiesCount: number;
  cacheSize: string;
  totalSize: string;
}

/** NPSSO 获取步骤 */
interface NpssoGuideStep {
  step: number;
  title: string;
  description: string;
}

// ─── 模拟数据 ───

const MOCK_PSN_ACCOUNT = {
  onlineId: 'Healer007_PS',
  accountId: '1089462371',
  avatarUrl: '',
  trophyLevel: 12,
  trophyPoints: 5680,
  isPlus: true,
  region: 'HK',
  memberSince: '2015-03-20',
};

const MOCK_NPSSO_GUIDE_STEPS: NpssoGuideStep[] = [
  {
    step: 1,
    title: '打开 PlayStation 官网',
    description: '在浏览器中访问 https://my.playstation.com 并登录你的 PSN 账号。',
  },
  {
    step: 2,
    title: '登录 PSN 账号',
    description: '使用你的 PSN 电子邮箱和密码完成登录。如果开启了两步验证，请完成验证。',
  },
  {
    step: 3,
    title: '获取 NPSSO Token',
    description: '登录成功后，在浏览器地址栏输入 https://ca.account.sony.com/api/v1/ssocookie 并回车。页面将显示你的 NPSSO Token。',
  },
  {
    step: 4,
    title: '复制并粘贴 Token',
    description: '复制返回的 NPSSO 值（不含引号），粘贴到下方输入框中。Token 有效期约为 60 天。',
  },
];

const FREQUENCY_OPTIONS: { value: SyncFrequency; label: string }[] = [
  { value: 'hourly', label: '每小时' },
  { value: '6hours', label: '每 6 小时' },
  { value: 'daily', label: '每天' },
  { value: 'manual', label: '手动' },
];

const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' },
  { value: 'ja-JP', label: '日本語' },
];

const THEME_OPTIONS: { value: Theme; label: string; icon: typeof Monitor }[] = [
  { value: 'dark', label: '深色', icon: Monitor },
  { value: 'light', label: '浅色', icon: Monitor },
  { value: 'system', label: '跟随系统', icon: Monitor },
];

const MOCK_STORAGE_INFO: StorageInfo = {
  gamesCount: 127,
  trophiesCount: 2843,
  cacheSize: '12.4 MB',
  totalSize: '28.7 MB',
};

const PLAYSTATION_KIT_VERSION = '0.3.2';

// ─── 工具函数 ───

/** 验证 NPSSO Token 格式（64 位十六进制字符串） */
function validateNpssoToken(token: string): boolean {
  return /^[a-f0-9]{64}$/i.test(token);
}

/** 格式化时间戳 */
function formatTimestamp(ts: number | null): string {
  if (!ts) return '从未同步';
  const date = new Date(ts);
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 格式化 Account ID（脱敏） */
function maskAccountId(id: string): string {
  if (id.length <= 4) return '****';
  return id.slice(0, 2) + '*'.repeat(id.length - 4) + id.slice(-2);
}

// ─── 子组件：设置卡片容器 ───

function SettingsCard({
  title,
  icon: Icon,
  iconColor,
  children,
  className,
}: {
  title: string;
  icon: typeof Settings;
  iconColor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className={cn('rounded-xl border border-border bg-card', className)}
    >
      <div className="flex items-center gap-3 border-b border-border px-5 py-4">
        <div
          className="flex h-8 w-8 items-center justify-center rounded-lg"
          style={{ backgroundColor: `${iconColor ?? PS_COLORS.primary}15` }}
        >
          <Icon className="h-4 w-4" style={{ color: iconColor ?? PS_COLORS.primary }} />
        </div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </motion.div>
  );
}

// ─── 子组件：设置行 ───

function SettingsRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between py-3">
      <div className="flex-1">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="ml-4 flex-shrink-0">{children}</div>
    </div>
  );
}

// ─── 子组件：自定义开关 ───

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={cn(
        'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-foreground/20',
        disabled && 'cursor-not-allowed opacity-50',
      )}
      style={checked ? { backgroundColor: PS_COLORS.primary } : undefined}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        className={cn(
          'inline-block h-4 w-4 rounded-full bg-white shadow-sm',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );
}

// ─── 子组件：Section 1 — 页面头部 ───

function PageHeader() {
  return (
    <div className="flex items-center gap-3">
      <motion.div
        initial={{ rotate: -90, opacity: 0 }}
        animate={{ rotate: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 15 }}
        className="flex h-10 w-10 items-center justify-center rounded-xl"
        style={{
          background: 'linear-gradient(135deg, #475569, #94a3b8)',
        }}
      >
        <Settings className="h-5 w-5 text-white" />
      </motion.div>
      <div>
        <h1 className="text-2xl font-bold text-foreground">PlayStation 设置</h1>
        <p className="text-sm text-muted-foreground">
          管理你的 PSN 账户、同步配置和显示偏好
        </p>
      </div>
    </div>
  );
}

// ─── 子组件：Section 2 — 账户信息 ───

function AccountInfoSection() {
  const { user, account } = usePlatformContext();
  const removeUser = usePlatformStore((s) => s.removeUser);
  const [showConfirm, setShowConfirm] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const isConnected = user?.status === 'active';

  const handleDisconnect = useCallback(async () => {
    if (!user) return;
    setDisconnecting(true);
    try {
      await removeUser(user.id);
    } catch {
      // ignore
    } finally {
      setDisconnecting(false);
      setShowConfirm(false);
    }
  }, [user, removeUser]);

  return (
    <SettingsCard title="账户信息" icon={User} iconColor={PS_COLORS.secondary}>
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        {/* 头像区域 */}
        <div className="flex flex-col items-center gap-2">
          <div className="relative">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold text-white"
              style={{
                background: `linear-gradient(135deg, ${PS_COLORS.primary}, ${PS_COLORS.secondary})`,
              }}
            >
              {user?.displayName?.[0] ?? MOCK_PSN_ACCOUNT.onlineId[0]}
            </div>
            {/* 在线状态指示器 */}
            <div
              className={cn(
                'absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full border-2 border-card',
                isConnected ? 'bg-green-500' : 'bg-red-500',
              )}
            />
          </div>
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[10px] font-medium',
              isConnected
                ? 'bg-green-500/10 text-green-500'
                : 'bg-red-500/10 text-red-500',
            )}
          >
            {isConnected ? '已连接' : '未连接'}
          </span>
        </div>

        {/* 账户详情 */}
        <div className="flex-1 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* PSN Online ID */}
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">PSN Online ID</p>
              <p className="mt-1 font-semibold text-foreground">
                {user?.psnOnlineId ?? MOCK_PSN_ACCOUNT.onlineId}
              </p>
            </div>

            {/* Account ID */}
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">Account ID</p>
              <p className="mt-1 font-mono text-sm text-foreground">
                {maskAccountId(user?.platformUserId ?? MOCK_PSN_ACCOUNT.accountId)}
              </p>
            </div>

            {/* Trophy Level */}
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">奖杯等级</p>
              <p className="mt-1 font-semibold" style={{ color: PS_COLORS.accent }}>
                Lv.{user?.psnTrophyLevel ?? MOCK_PSN_ACCOUNT.trophyLevel}
              </p>
            </div>

            {/* PS Plus */}
            <div className="rounded-lg bg-foreground/[0.03] p-3">
              <p className="text-xs text-muted-foreground">PS Plus</p>
              <p className="mt-1 font-semibold text-foreground">
                {(user?.psnIsPlus ?? MOCK_PSN_ACCOUNT.isPlus) ? (
                  <span style={{ color: PS_COLORS.accent }}>订阅中</span>
                ) : (
                  <span className="text-muted-foreground">未订阅</span>
                )}
              </p>
            </div>
          </div>

          {/* 断开连接按钮 */}
          <div className="pt-2">
            {!showConfirm ? (
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setShowConfirm(true)}
                className="flex items-center gap-2 rounded-lg border border-red-500/30 px-4 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-500/10"
              >
                <Unlink className="h-4 w-4" />
                断开 PSN 账户连接
              </motion.button>
            ) : (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="rounded-lg border border-red-500/30 bg-red-500/5 p-4"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-red-500">确认断开连接？</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      断开后将清除本地缓存的 PSN 数据，包括游戏库、奖杯和好友列表。此操作不可撤销。
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        onClick={handleDisconnect}
                        disabled={disconnecting}
                        className="flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-50"
                      >
                        {disconnecting ? (
                          <LoaderCircle className="h-3 w-3 animate-spin" />
                        ) : (
                          <Unlink className="h-3 w-3" />
                        )}
                        确认断开
                      </button>
                      <button
                        onClick={() => setShowConfirm(false)}
                        className="rounded-lg px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-foreground/5"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}

// ─── 子组件：Section 3 — NPSSO Token 配置 ───

function NpssoTokenSection() {
  const { account } = usePlatformContext();
  const updateAccount = usePlatformStore((s) => s.updateAccount);

  const [token, setToken] = useState(account?.npssoToken ?? '');
  const [showToken, setShowToken] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    account?.npssoToken ? 'connected' : 'disconnected',
  );
  const [testing, setTesting] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [saving, setSaving] = useState(false);

  const isValidFormat = token.length === 0 || validateNpssoToken(token);

  const handleTestConnection = useCallback(async () => {
    if (!validateNpssoToken(token)) {
      setTokenError('Token 格式无效，应为 64 位十六进制字符串');
      return;
    }
    setTesting(true);
    setTokenError(null);
    setConnectionStatus('testing');

    // 模拟测试连接
    await new Promise((resolve) => setTimeout(resolve, 2000));
    setConnectionStatus('connected');
    setTesting(false);
  }, [token]);

  const handleSaveToken = useCallback(async () => {
    if (!account) return;
    if (token && !validateNpssoToken(token)) {
      setTokenError('Token 格式无效，应为 64 位十六进制字符串');
      return;
    }
    setSaving(true);
    try {
      await updateAccount(account.id, {
        npssoToken: token,
        updatedAt: Date.now(),
      });
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  }, [account, token, updateAccount]);

  return (
    <SettingsCard title="NPSSO Token 配置" icon={Key} iconColor={PS_COLORS.accent}>
      <div className="space-y-5">
        {/* 说明 */}
        <div
          className="flex items-start gap-3 rounded-lg p-3"
          style={{ backgroundColor: `${PS_COLORS.primary}08` }}
        >
          <Shield className="mt-0.5 h-4 w-4 flex-shrink-0" style={{ color: PS_COLORS.primary }} />
          <div>
            <p className="text-sm font-medium text-foreground">什么是 NPSSO Token？</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              NPSSO Token 是 PlayStation Network 的身份验证凭据，用于通过非官方 API
              访问你的 PSN 数据（游戏库、奖杯、好友等）。Token 保存在本地，不会上传到任何服务器。
            </p>
          </div>
        </div>

        {/* Token 输入 */}
        <div>
          <label className="text-sm font-medium text-foreground">NPSSO Token</label>
          <div className="mt-2 flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  setTokenError(null);
                  setConnectionStatus('disconnected');
                }}
                placeholder="输入 64 位 NPSSO Token"
                className={cn(
                  'h-10 w-full rounded-lg border bg-background pr-10 pl-3 font-mono text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50',
                  tokenError
                    ? 'border-red-500 focus:ring-red-500/50'
                    : !isValidFormat
                      ? 'border-yellow-500 focus:ring-yellow-500/50'
                      : 'border-border',
                )}
              />
              <button
                onClick={() => setShowToken(!showToken)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
              >
                {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleTestConnection}
              disabled={testing || !token}
              className="flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium text-white transition-colors disabled:opacity-50"
              style={{ backgroundColor: PS_COLORS.primary }}
            >
              {testing ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              测试连接
            </motion.button>
          </div>

          {/* 错误信息 */}
          {tokenError && (
            <motion.p
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-2 flex items-center gap-1 text-xs text-red-500"
            >
              <XCircle className="h-3 w-3" />
              {tokenError}
            </motion.p>
          )}

          {/* 格式警告 */}
          {token.length > 0 && !isValidFormat && !tokenError && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-2 flex items-center gap-1 text-xs text-yellow-500"
            >
              <AlertTriangle className="h-3 w-3" />
              Token 应为 64 位十六进制字符串，当前长度: {token.length}
            </motion.p>
          )}
        </div>

        {/* 连接状态 */}
        <div className="flex items-center gap-3 rounded-lg bg-foreground/[0.03] p-3">
          <div className="flex items-center gap-2">
            {connectionStatus === 'connected' && (
              <>
                <div className="h-2.5 w-2.5 rounded-full bg-green-500">
                  <div className="h-2.5 w-2.5 animate-ping rounded-full bg-green-500" />
                </div>
                <span className="text-sm font-medium text-green-500">已连接</span>
              </>
            )}
            {connectionStatus === 'disconnected' && (
              <>
                <div className="h-2.5 w-2.5 rounded-full bg-red-500" />
                <span className="text-sm font-medium text-red-500">未连接</span>
              </>
            )}
            {connectionStatus === 'testing' && (
              <>
                <LoaderCircle className="h-3.5 w-3.5 animate-spin text-yellow-500" />
                <span className="text-sm font-medium text-yellow-500">测试中...</span>
              </>
            )}
          </div>

          {/* Token 过期提醒 */}
          {account?.tokenExpiresAt && connectionStatus === 'connected' && (
            <div className="ml-auto text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Token 过期时间: {new Date(account.tokenExpiresAt).toLocaleDateString('zh-CN')}
              </span>
            </div>
          )}
        </div>

        {/* 保存按钮 */}
        <div className="flex items-center gap-2">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleSaveToken}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors disabled:opacity-50"
            style={{ backgroundColor: PS_COLORS.primary }}
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            保存 Token
          </motion.button>
        </div>

        {/* 获取指南（可折叠） */}
        <div className="border-t border-border pt-4">
          <button
            onClick={() => setShowGuide(!showGuide)}
            className="flex w-full items-center justify-between text-sm font-medium text-foreground transition-colors hover:text-primary"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4" style={{ color: PS_COLORS.secondary }} />
              如何获取 NPSSO Token？
            </span>
            <ChevronDown
              className={cn('h-4 w-4 text-muted-foreground transition-transform', showGuide && 'rotate-180')}
            />
          </button>

          <AnimatePresence>
            {showGuide && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="overflow-hidden"
              >
                <div className="mt-4 space-y-3">
                  {MOCK_NPSSO_GUIDE_STEPS.map((step) => (
                    <motion.div
                      key={step.step}
                      initial={{ x: -10, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      transition={{ delay: step.step * 0.1 }}
                      className="flex items-start gap-3"
                    >
                      <div
                        className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: PS_COLORS.primary }}
                      >
                        {step.step}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{step.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                          {step.description}
                        </p>
                      </div>
                    </motion.div>
                  ))}

                  {/* 外部链接 */}
                  <a
                    href="https://my.playstation.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs transition-colors"
                    style={{ color: PS_COLORS.secondary }}
                  >
                    <ExternalLink className="h-3 w-3" />
                    打开 PlayStation 官网
                  </a>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </SettingsCard>
  );
}

// ─── 子组件：Section 4 — 同步设置 ───

function SyncSettingsSection() {
  const [syncSettings, setSyncSettings] = useState<SyncSettings>({
    autoSyncGames: true,
    autoSyncTrophies: true,
    autoSyncFriends: false,
    frequency: '6hours',
    lastSyncTime: Date.now() - 3600000 * 2,
  });
  const [syncing, setSyncing] = useState(false);

  const updateSync = useCallback(<K extends keyof SyncSettings>(key: K, value: SyncSettings[K]) => {
    setSyncSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleSyncNow = useCallback(async () => {
    setSyncing(true);
    // 模拟同步
    await new Promise((resolve) => setTimeout(resolve, 3000));
    setSyncSettings((prev) => ({ ...prev, lastSyncTime: Date.now() }));
    setSyncing(false);
  }, []);

  return (
    <SettingsCard title="同步设置" icon={RefreshCw} iconColor={PS_COLORS.secondary}>
      <div className="space-y-1 divide-y divide-border">
        {/* 自动同步游戏库 */}
        <SettingsRow label="自动同步游戏库" description="定时从 PSN 拉取最新游戏列表">
          <Toggle
            checked={syncSettings.autoSyncGames}
            onChange={(v) => updateSync('autoSyncGames', v)}
          />
        </SettingsRow>

        {/* 自动同步奖杯 */}
        <SettingsRow label="自动同步奖杯" description="自动更新奖杯解锁进度和统计">
          <Toggle
            checked={syncSettings.autoSyncTrophies}
            onChange={(v) => updateSync('autoSyncTrophies', v)}
          />
        </SettingsRow>

        {/* 自动同步好友列表 */}
        <SettingsRow label="自动同步好友列表" description="自动更新 PSN 好友在线状态">
          <Toggle
            checked={syncSettings.autoSyncFriends}
            onChange={(v) => updateSync('autoSyncFriends', v)}
          />
        </SettingsRow>

        {/* 同步频率 */}
        <SettingsRow label="同步频率" description="自动同步的时间间隔">
          <select
            value={syncSettings.frequency}
            onChange={(e) => updateSync('frequency', e.target.value as SyncFrequency)}
            className="h-8 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            {FREQUENCY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </SettingsRow>

        {/* 上次同步时间 */}
        <SettingsRow label="上次同步时间">
          <span className="text-sm text-muted-foreground">
            {formatTimestamp(syncSettings.lastSyncTime)}
          </span>
        </SettingsRow>

        {/* 立即同步按钮 */}
        <div className="pt-4">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleSyncNow}
            disabled={syncing}
            className="flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-50"
            style={{ backgroundColor: PS_COLORS.secondary }}
          >
            {syncing ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" />
                同步中...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                立即同步
              </>
            )}
          </motion.button>
        </div>
      </div>
    </SettingsCard>
  );
}

// ─── 子组件：Section 5 — 显示偏好 ───

function DisplayPreferencesSection() {
  const [preferences, setPreferences] = useState<DisplayPreferences>({
    defaultViewMode: 'grid',
    trophyRarityDisplay: 'both',
    language: 'zh-CN',
    theme: 'dark',
  });

  const updatePref = useCallback(<K extends DisplayPreferences>(key: keyof K, value: unknown) => {
    setPreferences((prev) => ({ ...prev, [key as string]: value }));
  }, []);

  return (
    <SettingsCard title="显示偏好" icon={Palette} iconColor="#8B5CF6">
      <div className="space-y-1 divide-y divide-border">
        {/* 默认视图模式 */}
        <SettingsRow label="游戏库默认视图" description="选择游戏库的默认展示方式">
          <div className="flex items-center gap-1 rounded-lg bg-foreground/5 p-1">
            {(['grid', 'list'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => updatePref('defaultViewMode', mode)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  preferences.defaultViewMode === mode
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground',
                )}
              >
                {mode === 'grid' ? '网格' : '列表'}
              </button>
            ))}
          </div>
        </SettingsRow>

        {/* 奖杯稀有度显示 */}
        <SettingsRow label="奖杯稀有度显示" description="选择奖杯稀有度的展示方式">
          <select
            value={preferences.trophyRarityDisplay}
            onChange={(e) => updatePref('trophyRarityDisplay', e.target.value)}
            className="h-8 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            <option value="percentage">百分比</option>
            <option value="label">文字标签</option>
            <option value="both">两者都显示</option>
          </select>
        </SettingsRow>

        {/* 语言偏好 */}
        <SettingsRow label="语言" description="界面显示语言">
          <select
            value={preferences.language}
            onChange={(e) => updatePref('language', e.target.value)}
            className="h-8 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </SettingsRow>

        {/* 主题偏好 */}
        <SettingsRow label="主题" description="PS 通常使用深色主题">
          <div className="flex items-center gap-1 rounded-lg bg-foreground/5 p-1">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => updatePref('theme', opt.value)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  preferences.theme === opt.value
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>
      </div>
    </SettingsCard>
  );
}

// ─── 子组件：Section 6 — 数据管理 ───

function DataManagementSection() {
  const [clearingCache, setClearingCache] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);

  const handleClearCache = useCallback(async () => {
    setClearingCache(true);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    setClearingCache(false);
    setCacheCleared(true);
    setTimeout(() => setCacheCleared(false), 3000);
  }, []);

  const handleExport = useCallback(async () => {
    setExporting(true);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    setExporting(false);
  }, []);

  const handleImport = useCallback(async () => {
    setImporting(true);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    setImporting(false);
  }, []);

  return (
    <SettingsCard title="数据管理" icon={Database} iconColor="#06B6D4">
      <div className="space-y-5">
        {/* 存储使用情况 */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: '游戏数量', value: MOCK_STORAGE_INFO.gamesCount.toString(), icon: Gamepad2 },
            { label: '奖杯数量', value: MOCK_STORAGE_INFO.trophiesCount.toString(), icon: Trophy },
            { label: '缓存大小', value: MOCK_STORAGE_INFO.cacheSize, icon: HardDrive },
            { label: '总占用', value: MOCK_STORAGE_INFO.totalSize, icon: Database },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg bg-foreground/[0.03] p-3 text-center">
              <stat.icon className="mx-auto h-5 w-5 text-foreground/20" />
              <p className="mt-1 text-lg font-bold text-foreground">{stat.value}</p>
              <p className="text-[10px] text-muted-foreground">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* 操作按钮 */}
        <div className="flex flex-wrap items-center gap-3">
          {/* 清除缓存 */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleClearCache}
            disabled={clearingCache}
            className="flex items-center gap-2 rounded-lg border border-border bg-foreground/[0.03] px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-50"
          >
            {clearingCache ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : cacheCleared ? (
              <CheckCircle2 className="h-4 w-4 text-green-500" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            {cacheCleared ? '已清除' : '清除本地缓存'}
          </motion.button>

          {/* 导出数据 */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-2 rounded-lg border border-border bg-foreground/[0.03] px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-50"
          >
            {exporting ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            导出数据
          </motion.button>

          {/* 导入数据 */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleImport}
            disabled={importing}
            className="flex items-center gap-2 rounded-lg border border-border bg-foreground/[0.03] px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-50"
          >
            {importing ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            导入数据
          </motion.button>
        </div>
      </div>
    </SettingsCard>
  );
}

// ─── 子组件：Section 7 — 关于 ───

function AboutSection() {
  const [showDebug, setShowDebug] = useState(false);
  const [apiStatus, setApiStatus] = useState<'online' | 'offline' | 'checking'>('checking');

  // 模拟 API 状态检查
  useEffect(() => {
    const timer = setTimeout(() => setApiStatus('online'), 1500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <SettingsCard title="关于" icon={Info} iconColor="#64748B">
      <div className="space-y-4">
        {/* 版本信息 */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">playstation-kit 版本</span>
          <span className="rounded-full bg-foreground/5 px-3 py-1 font-mono text-xs text-foreground">
            v{PLAYSTATION_KIT_VERSION}
          </span>
        </div>

        {/* API 状态 */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">PSN API 状态</span>
          <div className="flex items-center gap-2">
            {apiStatus === 'online' && (
              <>
                <div className="h-2 w-2 rounded-full bg-green-500" />
                <span className="text-xs text-green-500">在线</span>
              </>
            )}
            {apiStatus === 'offline' && (
              <>
                <div className="h-2 w-2 rounded-full bg-red-500" />
                <span className="text-xs text-red-500">离线</span>
              </>
            )}
            {apiStatus === 'checking' && (
              <>
                <LoaderCircle className="h-3 w-3 animate-spin text-muted-foreground" />
                <span className="text-xs text-muted-foreground">检查中...</span>
              </>
            )}
          </div>
        </div>

        {/* 调试信息开关 */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">调试信息</span>
          <button
            onClick={() => setShowDebug(!showDebug)}
            className="flex items-center gap-1.5 text-xs transition-colors"
            style={{ color: PS_COLORS.secondary }}
          >
            <Bug className="h-3.5 w-3.5" />
            {showDebug ? '隐藏' : '显示'}
          </button>
        </div>

        {/* 调试信息面板 */}
        <AnimatePresence>
          {showDebug && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="rounded-lg bg-foreground/[0.03] p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
                <div>playstation-kit: v{PLAYSTATION_KIT_VERSION}</div>
                <div>api-endpoint: https://ca.account.sony.com</div>
                <div>npsso-valid: {apiStatus === 'online' ? 'true' : 'false'}</div>
                <div>cache-ttl: 3600s</div>
                <div>platform: {typeof window !== 'undefined' ? window.navigator.platform : 'N/A'}</div>
                <div>user-agent: {typeof window !== 'undefined' ? window.navigator.userAgent.slice(0, 60) + '...' : 'N/A'}</div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </SettingsCard>
  );
}

// ─── 主页面 ───

export default function PsSettingsPage() {
  const { ready } = usePlatformContext();

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      {/* 1. 页面标题 */}
      <PageHeader />

      {/* 2. 账户信息 */}
      <AccountInfoSection />

      {/* 3. NPSSO Token 配置 */}
      <NpssoTokenSection />

      {/* 4. 同步设置 */}
      <SyncSettingsSection />

      {/* 5. 显示偏好 */}
      <DisplayPreferencesSection />

      {/* 6. 数据管理 */}
      <DataManagementSection />

      {/* 7. 关于 */}
      <AboutSection />

      {/* PS 按钮装饰 */}
      <div className="fixed bottom-6 right-6 flex items-center gap-2 text-2xl opacity-10">
        {Object.values(PS_BUTTONS).map((btn) => (
          <span key={btn}>{btn}</span>
        ))}
      </div>
    </div>
  );
}
