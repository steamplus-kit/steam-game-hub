/**
 * PC 硬件配置面板
 *
 * 用户可在此选择 GPU / CPU / RAM / 存储 / 分辨率 / 光追，
 * 面板会实时展示当前 GPU 的等级、显存、价格与性能分数。
 */

import { Gamepad2, RotateCcw, Zap, Cpu, MemoryStick, HardDrive, Monitor, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  GPU_DATABASE,
  CPU_DATABASE,
  RAM_DATABASE,
  getGPUById,
  getCPUById,
  getRAMById,
  tierToColor,
} from '@/data/hardware';
import type { PCConfig, GPUVendor, CPUVendor } from '@/types/hardware';

interface HardwareConfigPanelProps {
  config: PCConfig;
  updateConfig: <K extends keyof PCConfig>(key: K, value: PCConfig[K]) => void;
  resetConfig: () => void;
}

const selectClass =
  'h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

const labelClass = 'mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground';

const GPU_VENDOR_LABELS: Record<GPUVendor, string> = {
  nvidia: 'NVIDIA',
  amd: 'AMD',
  intel: 'Intel',
};

const CPU_VENDOR_LABELS: Record<CPUVendor, string> = {
  intel: 'Intel',
  amd: 'AMD',
};

const STORAGE_OPTIONS: { value: PCConfig['storageType']; label: string }[] = [
  { value: 'nvme', label: 'NVMe SSD' },
  { value: 'ssd', label: 'SATA SSD' },
  { value: 'hdd', label: 'HDD' },
];

const RESOLUTION_OPTIONS: { value: PCConfig['resolution']; label: string }[] = [
  { value: '1080p', label: '1080p' },
  { value: '1440p', label: '1440p' },
  { value: '4k', label: '4K' },
];

export function HardwareConfigPanel({ config, updateConfig, resetConfig }: HardwareConfigPanelProps) {
  const gpu = getGPUById(config.gpuId);
  const cpu = getCPUById(config.cpuId);
  const ram = getRAMById(config.ramId);

  const tierColor = gpu ? tierToColor(gpu.tier) : '#778ca3';

  // GPU 按厂商分组
  const gpuVendors = (['nvidia', 'amd', 'intel'] as GPUVendor[]).filter((v) =>
    GPU_DATABASE.some((g) => g.vendor === v),
  );

  // CPU 按厂商分组
  const cpuVendors = (['intel', 'amd'] as CPUVendor[]).filter((v) =>
    CPU_DATABASE.some((c) => c.vendor === v),
  );

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
      {/* 标题栏 */}
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gamepad2 className="h-5 w-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">PC 硬件配置</h2>
        </div>
        <Button variant="ghost" size="sm" onClick={resetConfig} className="gap-1.5 text-muted-foreground">
          <RotateCcw className="h-3.5 w-3.5" />
          重置默认
        </Button>
      </div>

      {/* 当前 GPU 信息卡片 */}
      {gpu && (
        <div className="mb-5 rounded-lg border border-border bg-muted/50 p-4">
          <div className="flex items-start gap-3">
            {/* 等级徽章 */}
            <div
              className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: tierColor }}
            >
              <span className="text-lg font-bold leading-none">{gpu.tier}</span>
              <span className="mt-0.5 text-[9px] opacity-80">TIER</span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">{gpu.name}</span>
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">{gpu.generation}</div>

              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className="text-muted-foreground">
                  显存 <span className="font-medium text-foreground">{gpu.vram}GB</span>
                </span>
                <span className="text-muted-foreground">
                  价格{' '}
                  <span className="font-medium text-foreground">
                    {gpu.priceEur ? `€${gpu.priceEur}` : '—'}
                  </span>
                </span>
                <span className="text-muted-foreground">
                  性能分 <span className="font-medium text-foreground">{gpu.score}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 选择器网格 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* GPU 选择器 */}
        <div>
          <label className={labelClass}>
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            GPU
          </label>
          <select
            value={config.gpuId}
            onChange={(e) => updateConfig('gpuId', e.target.value)}
            className={selectClass}
          >
            {gpuVendors.map((vendor) => (
              <optgroup key={vendor} label={GPU_VENDOR_LABELS[vendor]}>
                {GPU_DATABASE.filter((g) => g.vendor === vendor).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.tier})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* CPU 选择器 */}
        <div>
          <label className={labelClass}>
            <Cpu className="h-3.5 w-3.5 text-primary" />
            CPU
          </label>
          <select
            value={config.cpuId}
            onChange={(e) => updateConfig('cpuId', e.target.value)}
            className={selectClass}
          >
            {cpuVendors.map((vendor) => (
              <optgroup key={vendor} label={CPU_VENDOR_LABELS[vendor]}>
                {CPU_DATABASE.filter((c) => c.vendor === vendor).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.cores}C/{c.threads}T)
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {cpu && (
            <p className="mt-1 text-[10px] text-muted-foreground">
              {cpu.generation} · 性能分 {cpu.score}
            </p>
          )}
        </div>

        {/* RAM 选择器 */}
        <div>
          <label className={labelClass}>
            <MemoryStick className="h-3.5 w-3.5 text-primary" />
            内存 (RAM)
          </label>
          <select
            value={config.ramId}
            onChange={(e) => updateConfig('ramId', e.target.value)}
            className={selectClass}
          >
            {RAM_DATABASE.map((r) => (
              <option key={r.id} value={r.id}>
                {r.capacity}GB {r.generation} @ {r.frequency}MHz ({r.tier})
              </option>
            ))}
          </select>
          {ram && (
            <p className="mt-1 text-[10px] text-muted-foreground">
              等级 {ram.tier} · {ram.generation}
            </p>
          )}
        </div>

        {/* 存储类型选择器 */}
        <div>
          <label className={labelClass}>
            <HardDrive className="h-3.5 w-3.5 text-primary" />
            存储类型
          </label>
          <select
            value={config.storageType}
            onChange={(e) => updateConfig('storageType', e.target.value as PCConfig['storageType'])}
            className={selectClass}
          >
            {STORAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* 分辨率选择器 */}
        <div>
          <label className={labelClass}>
            <Monitor className="h-3.5 w-3.5 text-primary" />
            目标分辨率
          </label>
          <select
            value={config.resolution}
            onChange={(e) => updateConfig('resolution', e.target.value as PCConfig['resolution'])}
            className={selectClass}
          >
            {RESOLUTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* 光线追踪切换 */}
        <div>
          <label className={labelClass}>
            <Zap className="h-3.5 w-3.5 text-primary" />
            光线追踪
          </label>
          <button
            type="button"
            role="switch"
            aria-checked={config.hasRayTracing}
            onClick={() => updateConfig('hasRayTracing', !config.hasRayTracing)}
            className={cn(
              'flex h-10 w-full items-center justify-between rounded-lg border border-border bg-card px-3 text-sm transition-colors',
              config.hasRayTracing
                ? 'border-primary/40 text-primary'
                : 'text-muted-foreground',
            )}
          >
            <span>{config.hasRayTracing ? '已开启' : '已关闭'}</span>
            <span
              className={cn(
                'relative h-5 w-9 rounded-full transition-colors',
                config.hasRayTracing ? 'bg-primary' : 'bg-muted',
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
                  config.hasRayTracing ? 'translate-x-4' : 'translate-x-0.5',
                )}
              />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
