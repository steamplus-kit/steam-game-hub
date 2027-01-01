/**
 * PlayStation 消费统计页面
 * 展示 PSN 商店购买记录与消费统计分析
 */

import { useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Wallet, DollarSign, TrendingUp, BarChart3, Percent,
  ArrowUpDown, ArrowUp, ArrowDown, Filter, Calendar,
  Tag, ShoppingCart, Gamepad2, Gift, CreditCard,
  ChevronDown, Search, Package, Sparkles,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePlatformContext } from '../../hooks/usePlatformContext';
import { PS_COLORS, PS_BUTTONS } from './constants';

// ─── 类型定义 ───

interface PurchaseRecord {
  id: string;
  name: string;
  category: '游戏' | 'DLC' | 'PS Plus' | '虚拟货币' | '主题';
  platform: 'PS5' | 'PS4';
  price: number;
  originalPrice: number;
  discount?: number;
  date: string;
  imageUrl?: string;
}

interface MonthlySpending {
  month: string;
  amount: number;
}

interface CategorySpending {
  category: string;
  amount: number;
  count: number;
  percentage: number;
}

type SortField = 'name' | 'category' | 'platform' | 'price' | 'date';
type SortOrder = 'asc' | 'desc';
type CategoryFilter = '全部' | PurchaseRecord['category'];

// ─── 模拟数据 ───

const MOCK_PURCHASES: PurchaseRecord[] = [
  {
    id: '1',
    name: 'God of War Ragnarök',
    category: '游戏',
    platform: 'PS5',
    price: 398,
    originalPrice: 498,
    discount: 20,
    date: '2026-06-15',
  },
  {
    id: '2',
    name: 'Horizon Forbidden West: Burning Shores',
    category: 'DLC',
    platform: 'PS5',
    price: 148,
    originalPrice: 148,
    date: '2026-06-10',
  },
  {
    id: '3',
    name: 'PS Plus 会员（12个月）',
    category: 'PS Plus',
    platform: 'PS5',
    price: 308,
    originalPrice: 408,
    discount: 25,
    date: '2026-05-20',
  },
  {
    id: '4',
    name: 'Final Fantasy VII Rebirth',
    category: '游戏',
    platform: 'PS5',
    price: 498,
    originalPrice: 498,
    date: '2026-05-01',
  },
  {
    id: '5',
    name: 'PlayStation Store 充值卡 ¥200',
    category: '虚拟货币',
    platform: 'PS5',
    price: 188,
    originalPrice: 200,
    discount: 6,
    date: '2026-04-28',
  },
  {
    id: '6',
    name: 'Spider-Man 2',
    category: '游戏',
    platform: 'PS5',
    price: 348,
    originalPrice: 498,
    discount: 30,
    date: '2026-04-15',
  },
  {
    id: '7',
    name: 'Stellar Blade Digital Deluxe',
    category: '游戏',
    platform: 'PS5',
    price: 468,
    originalPrice: 538,
    discount: 13,
    date: '2026-03-22',
  },
  {
    id: '8',
    name: '动态主题 - 星空',
    category: '主题',
    platform: 'PS5',
    price: 15,
    originalPrice: 15,
    date: '2026-03-10',
  },
  {
    id: '9',
    name: 'Elden Ring: Shadow of the Erdtree',
    category: 'DLC',
    platform: 'PS5',
    price: 248,
    originalPrice: 298,
    discount: 17,
    date: '2026-02-25',
  },
  {
    id: '10',
    name: 'Astro Bot',
    category: '游戏',
    platform: 'PS5',
    price: 298,
    originalPrice: 298,
    date: '2026-02-10',
  },
  {
    id: '11',
    name: 'PlayStation Store 充值卡 ¥500',
    category: '虚拟货币',
    platform: 'PS4',
    price: 465,
    originalPrice: 500,
    discount: 7,
    date: '2026-01-15',
  },
  {
    id: '12',
    name: 'The Last of Us Part II Remastered',
    category: '游戏',
    platform: 'PS5',
    price: 198,
    originalPrice: 298,
    discount: 34,
    date: '2026-01-05',
  },
];

const MOCK_MONTHLY_SPENDING: MonthlySpending[] = [
  { month: '2025-07', amount: 188 },
  { month: '2025-08', amount: 328 },
  { month: '2025-09', amount: 498 },
  { month: '2025-10', amount: 758 },
  { month: '2025-11', amount: 248 },
  { month: '2025-12', amount: 588 },
  { month: '2026-01', amount: 663 },
  { month: '2026-02', amount: 546 },
  { month: '2026-03', amount: 483 },
  { month: '2026-04', amount: 846 },
  { month: '2026-05', amount: 806 },
  { month: '2026-06', amount: 546 },
];

const MOCK_CATEGORY_SPENDING: CategorySpending[] = [
  { category: '游戏', amount: 3406, count: 8, percentage: 52 },
  { category: 'DLC', amount: 396, count: 2, percentage: 6 },
  { category: 'PS Plus', amount: 308, count: 1, percentage: 5 },
  { category: '虚拟货币', amount: 653, count: 2, percentage: 10 },
  { category: '主题', amount: 15, count: 1, percentage: 0.2 },
];

const CATEGORY_COLORS: Record<string, string> = {
  '游戏': '#3B82F6',
  'DLC': '#8B5CF6',
  'PS Plus': '#FFD700',
  '虚拟货币': '#10B981',
  '主题': '#F97316',
};

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  '游戏': <Gamepad2 className="h-4 w-4" />,
  'DLC': <Package className="h-4 w-4" />,
  'PS Plus': <CreditCard className="h-4 w-4" />,
  '虚拟货币': <Gift className="h-4 w-4" />,
  '主题': <Sparkles className="h-4 w-4" />,
};

// ─── 辅助函数 ───

function formatCurrency(amount: number): string {
  return `¥${amount.toLocaleString('zh-CN')}`;
}

function formatMonth(month: string): string {
  const [, m] = month.split('-');
  const monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
  return monthNames[parseInt(m, 10) - 1];
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

// ─── 统计卡片组件 ───

interface StatCardProps {
  label: string;
  value: string;
  subValue?: string;
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
  delay: number;
}

function StatCard({ label, value, subValue, icon: Icon, gradient, delay }: StatCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
      whileHover={{ scale: 1.02, y: -2 }}
      className="relative overflow-hidden rounded-xl border border-white/5 p-5"
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.15)' }}
    >
      {/* 背景装饰 */}
      <div
        className="absolute -right-4 -top-4 h-24 w-24 rounded-full opacity-10 blur-2xl"
        style={{ background: gradient }}
      />

      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-gray-400">{label}</p>
          <p className="mt-2 text-2xl font-bold text-white">{value}</p>
          {subValue && (
            <p className="mt-1 text-xs text-gray-500">{subValue}</p>
          )}
        </div>
        <div
          className="flex h-10 w-10 items-center justify-center rounded-lg"
          style={{ background: gradient }}
        >
          <Icon className="h-5 w-5 text-white" />
        </div>
      </div>
    </motion.div>
  );
}

// ─── SVG 柱状图组件 ───

interface BarChartProps {
  data: MonthlySpending[];
}

function MonthlyBarChart({ data }: BarChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxAmount = Math.max(...data.map(d => d.amount));
  const chartWidth = 720;
  const chartHeight = 280;
  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;
  const barWidth = innerWidth / data.length * 0.6;
  const barGap = innerWidth / data.length * 0.4;

  // Y 轴刻度
  const yTicks = 5;
  const yStep = Math.ceil(maxAmount / yTicks / 100) * 100;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.3 }}
      className="relative overflow-hidden rounded-xl border border-white/5 p-5"
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.15)' }}
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-white">月度消费趋势</h3>
          <p className="text-xs text-gray-400">近 12 个月消费统计</p>
        </div>
        <Calendar className="h-5 w-5 text-gray-500" />
      </div>

      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full"
        style={{ maxHeight: 320 }}
      >
        {/* 网格线 */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const y = padding.top + innerHeight - (i * yStep / (yTicks * yStep)) * innerHeight;
          return (
            <g key={`grid-${i}`}>
              <line
                x1={padding.left}
                y1={y}
                x2={chartWidth - padding.right}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="4,4"
              />
              <text
                x={padding.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={10}
                fill="rgba(255,255,255,0.35)"
              >
                {i * yStep}
              </text>
            </g>
          );
        })}

        {/* 柱子 */}
        {data.map((item, index) => {
          const x = padding.left + (innerWidth / data.length) * index + barGap / 2;
          const barHeight = (item.amount / (yTicks * yStep)) * innerHeight;
          const y = padding.top + innerHeight - barHeight;
          const isHovered = hoveredIndex === index;

          return (
            <g key={item.month}>
              <motion.rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={4}
                fill={isHovered ? '#FFD700' : PS_COLORS.secondary}
                opacity={isHovered ? 1 : 0.85}
                initial={{ height: 0, y: padding.top + innerHeight }}
                animate={{ height: barHeight, y }}
                transition={{ duration: 0.6, delay: 0.4 + index * 0.05 }}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer"
              />
              {/* 月份标签 */}
              <text
                x={x + barWidth / 2}
                y={chartHeight - padding.bottom + 20}
                textAnchor="middle"
                fontSize={10}
                fill="rgba(255,255,255,0.4)"
              >
                {formatMonth(item.month)}
              </text>
            </g>
          );
        })}

        {/* Tooltip */}
        {hoveredIndex !== null && (() => {
          const item = data[hoveredIndex];
          const x = padding.left + (innerWidth / data.length) * hoveredIndex + barGap / 2 + barWidth / 2;
          const barHeight = (item.amount / (yTicks * yStep)) * innerHeight;
          const y = padding.top + innerHeight - barHeight;
          const tooltipWidth = 100;
          const tooltipX = Math.max(padding.left, Math.min(x - tooltipWidth / 2, chartWidth - padding.right - tooltipWidth));

          return (
            <g>
              <rect
                x={tooltipX}
                y={y - 38}
                width={tooltipWidth}
                height={28}
                rx={6}
                fill="rgba(0,0,0,0.85)"
                stroke="rgba(255,215,0,0.3)"
                strokeWidth={1}
              />
              <text
                x={tooltipX + tooltipWidth / 2}
                y={y - 20}
                textAnchor="middle"
                fontSize={12}
                fontWeight="bold"
                fill="#FFD700"
              >
                {formatCurrency(item.amount)}
              </text>
            </g>
          );
        })()}
      </svg>
    </motion.div>
  );
}

// ─── 分类环形图组件 ───

interface DonutChartProps {
  data: CategorySpending[];
}

function CategoryDonutChart({ data }: DonutChartProps) {
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const total = data.reduce((sum, d) => sum + d.amount, 0);
  const size = 200;
  const centerX = size / 2;
  const centerY = size / 2;
  const outerRadius = 85;
  const innerRadius = 55;

  // 计算每个分类的弧度
  const segments = useMemo(() => {
    let currentAngle = -90; // 从顶部开始
    return data.map((item) => {
      const angle = (item.amount / total) * 360;
      const startAngle = currentAngle;
      const endAngle = currentAngle + angle;
      currentAngle = endAngle;

      const startRad = (startAngle * Math.PI) / 180;
      const endRad = (endAngle * Math.PI) / 180;

      const x1 = centerX + outerRadius * Math.cos(startRad);
      const y1 = centerY + outerRadius * Math.sin(startRad);
      const x2 = centerX + outerRadius * Math.cos(endRad);
      const y2 = centerY + outerRadius * Math.sin(endRad);
      const x3 = centerX + innerRadius * Math.cos(endRad);
      const y3 = centerY + innerRadius * Math.sin(endRad);
      const x4 = centerX + innerRadius * Math.cos(startRad);
      const y4 = centerY + innerRadius * Math.sin(startRad);

      const largeArc = angle > 180 ? 1 : 0;

      const path = [
        `M ${x1} ${y1}`,
        `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${x2} ${y2}`,
        `L ${x3} ${y3}`,
        `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${x4} ${y4}`,
        'Z',
      ].join(' ');

      return { ...item, path, startAngle, endAngle };
    });
  }, [data, total]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.4 }}
      className="relative overflow-hidden rounded-xl border border-white/5 p-5"
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.15)' }}
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-white">消费分类</h3>
          <p className="text-xs text-gray-400">按类别统计</p>
        </div>
        <Tag className="h-5 w-5 text-gray-500" />
      </div>

      <div className="flex flex-col items-center gap-6 lg:flex-row">
        {/* 环形图 */}
        <div className="relative flex-shrink-0">
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            {segments.map((segment) => (
              <motion.path
                key={segment.category}
                d={segment.path}
                fill={CATEGORY_COLORS[segment.category] || '#666'}
                opacity={hoveredCategory && hoveredCategory !== segment.category ? 0.4 : 1}
                initial={{ opacity: 0 }}
                animate={{ opacity: hoveredCategory && hoveredCategory !== segment.category ? 0.4 : 1 }}
                transition={{ duration: 0.3 }}
                onMouseEnter={() => setHoveredCategory(segment.category)}
                onMouseLeave={() => setHoveredCategory(null)}
                className="cursor-pointer"
                style={{ filter: hoveredCategory === segment.category ? 'brightness(1.2)' : 'none' }}
              />
            ))}
          </svg>
          {/* 中心文字 */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xs text-gray-400">总计</span>
            <span className="text-lg font-bold text-white">{formatCurrency(total)}</span>
          </div>
        </div>

        {/* 图例 + 百分比条 */}
        <div className="flex-1 space-y-3">
          {data.map((item) => {
            const percentage = Math.round((item.amount / total) * 100);
            return (
              <motion.div
                key={item.category}
                whileHover={{ x: 4 }}
                className="group cursor-pointer"
                onMouseEnter={() => setHoveredCategory(item.category)}
                onMouseLeave={() => setHoveredCategory(null)}
              >
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-3 w-3 items-center justify-center rounded-sm"
                      style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                    />
                    <span className="text-gray-300">{item.category}</span>
                    <span className="text-xs text-gray-500">({item.count}件)</span>
                  </div>
                  <span className="font-medium text-white">{formatCurrency(item.amount)}</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${percentage}%` }}
                    transition={{ duration: 0.8, delay: 0.5 }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                  />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}

// ─── 购买记录表格 ───

interface PurchaseTableProps {
  data: PurchaseRecord[];
  sortField: SortField;
  sortOrder: SortOrder;
  onSort: (field: SortField) => void;
}

function PurchaseTable({ data, sortField, sortOrder, onSort }: PurchaseTableProps) {
  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 text-gray-600" />;
    return sortOrder === 'asc'
      ? <ArrowUp className="h-3 w-3 text-yellow-400" />
      : <ArrowDown className="h-3 w-3 text-yellow-400" />;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.5 }}
      className="overflow-hidden rounded-xl border border-white/5"
      style={{ backgroundColor: 'rgba(0, 48, 135, 0.15)' }}
    >
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <div>
          <h3 className="text-base font-semibold text-white">最近购买记录</h3>
          <p className="text-xs text-gray-400">共 {data.length} 条记录</p>
        </div>
        <ShoppingCart className="h-5 w-5 text-gray-500" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {[
                { field: 'name' as SortField, label: '商品名称' },
                { field: 'category' as SortField, label: '分类' },
                { field: 'platform' as SortField, label: '平台' },
                { field: 'price' as SortField, label: '价格' },
                { field: 'date' as SortField, label: '日期' },
              ].map(col => (
                <th
                  key={col.field}
                  onClick={() => onSort(col.field)}
                  className="cursor-pointer px-4 py-3 text-left text-xs font-medium text-gray-400 transition-colors hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {col.label}
                    <SortIcon field={col.field} />
                  </span>
                </th>
              ))}
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400">优惠</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence>
              {data.map((purchase, index) => (
                <motion.tr
                  key={purchase.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.3, delay: index * 0.03 }}
                  className="border-b border-white/[0.03] transition-colors hover:bg-white/[0.03]"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-md"
                        style={{ backgroundColor: CATEGORY_COLORS[purchase.category] + '33' }}
                      >
                        <span style={{ color: CATEGORY_COLORS[purchase.category] }}>
                          {CATEGORY_ICONS[purchase.category]}
                        </span>
                      </span>
                      <span className="text-sm text-white">{purchase.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium"
                      style={{
                        backgroundColor: CATEGORY_COLORS[purchase.category] + '22',
                        color: CATEGORY_COLORS[purchase.category],
                      }}
                    >
                      {purchase.category}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className="inline-block rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                      style={{
                        backgroundColor: purchase.platform === 'PS5' ? PS_COLORS.primary : PS_COLORS.secondary,
                      }}
                    >
                      {purchase.platform}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{formatCurrency(purchase.price)}</span>
                      {purchase.discount && purchase.originalPrice !== purchase.price && (
                        <span className="text-xs text-gray-500 line-through">
                          {formatCurrency(purchase.originalPrice)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400">
                    {formatDate(purchase.date)}
                  </td>
                  <td className="px-4 py-3">
                    {purchase.discount ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-bold text-green-400">
                        <Percent className="h-3 w-3" />
                        -{purchase.discount}%
                      </span>
                    ) : (
                      <span className="text-xs text-gray-600">-</span>
                    )}
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
    </motion.div>
  );
}

// ─── 趋势分析卡片 ───

interface TrendItemProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  comparison?: string;
  comparisonColor?: string;
  delay: number;
}

function TrendItem({ icon: Icon, label, value, comparison, comparisonColor, delay }: TrendItemProps) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4, delay }}
      className="flex items-center gap-4 rounded-lg border border-white/5 bg-white/[0.02] p-4"
    >
      <div
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: 'rgba(0, 48, 135, 0.3)' }}
      >
        <Icon className="h-5 w-5 text-blue-400" />
      </div>
      <div className="flex-1">
        <p className="text-xs text-gray-400">{label}</p>
        <p className="text-lg font-bold text-white">{value}</p>
      </div>
      {comparison && (
        <span className="text-xs font-medium" style={{ color: comparisonColor || '#9CA3AF' }}>
          {comparison}
        </span>
      )}
    </motion.div>
  );
}

// ─── 主页面 ───

export default function PsSpendingPage() {
  const { platform, user, ready } = usePlatformContext();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  // 排序切换
  const handleSort = useCallback((field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'price' ? 'desc' : 'asc');
    }
  }, [sortField]);

  // 计算总览统计
  const overviewStats = useMemo(() => {
    const totalSpending = MOCK_PURCHASES.reduce((sum, p) => sum + p.price, 0);
    const thisYearSpending = MOCK_PURCHASES
      .filter(p => p.date.startsWith('2026'))
      .reduce((sum, p) => sum + p.price, 0);
    const monthlyAverage = Math.round(
      MOCK_MONTHLY_SPENDING.reduce((sum, m) => sum + m.amount, 0) / MOCK_MONTHLY_SPENDING.length
    );
    const totalSaved = MOCK_PURCHASES
      .filter(p => p.discount)
      .reduce((sum, p) => sum + (p.originalPrice - p.price), 0);

    return { totalSpending, thisYearSpending, monthlyAverage, totalSaved };
  }, []);

  // 过滤和排序购买记录
  const filteredPurchases = useMemo(() => {
    let records = [...MOCK_PURCHASES];

    // 搜索过滤
    if (searchQuery) {
      records = records.filter(p =>
        p.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    // 分类过滤
    if (categoryFilter !== '全部') {
      records = records.filter(p => p.category === categoryFilter);
    }

    // 排序
    records.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'category':
          cmp = a.category.localeCompare(b.category);
          break;
        case 'platform':
          cmp = a.platform.localeCompare(b.platform);
          break;
        case 'price':
          cmp = a.price - b.price;
          break;
        case 'date':
          cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
          break;
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    return records;
  }, [searchQuery, categoryFilter, sortField, sortOrder]);

  // 趋势分析数据
  const trends = useMemo(() => {
    const mostExpensive = [...MOCK_PURCHASES].sort((a, b) => b.price - a.price)[0];
    const avgPricePerGame = Math.round(
      MOCK_PURCHASES
        .filter(p => p.category === '游戏')
        .reduce((sum, p) => sum + p.price, 0) /
      MOCK_PURCHASES.filter(p => p.category === '游戏').length
    );
    const discountPurchases = MOCK_PURCHASES.filter(p => p.discount).length;
    const discountRate = Math.round((discountPurchases / MOCK_PURCHASES.length) * 100);

    return { mostExpensive, avgPricePerGame, discountPurchases, discountRate };
  }, []);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      {/* ─── 页面标题 ─── */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="flex items-center gap-3"
      >
        <div
          className="flex h-11 w-11 items-center justify-center rounded-xl"
          style={{
            background: 'linear-gradient(135deg, #059669, #10B981, #34D399)',
          }}
        >
          <Wallet className="h-6 w-6 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white">消费统计</h1>
          <p className="text-sm text-gray-400">
            {user?.displayName || 'PlayStation 用户'} 的 PSN 消费分析
          </p>
        </div>
      </motion.div>

      {/* ─── 总览统计卡片 ─── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="总消费"
          value={formatCurrency(overviewStats.totalSpending)}
          subValue="累计所有平台"
          icon={DollarSign}
          gradient="linear-gradient(135deg, #3B82F6, #60A5FA)"
          delay={0.1}
        />
        <StatCard
          label="今年消费"
          value={formatCurrency(overviewStats.thisYearSpending)}
          subValue="2026年至今"
          icon={TrendingUp}
          gradient="linear-gradient(135deg, #10B981, #34D399)"
          delay={0.2}
        />
        <StatCard
          label="月均消费"
          value={formatCurrency(overviewStats.monthlyAverage)}
          subValue="近12个月"
          icon={BarChart3}
          gradient="linear-gradient(135deg, #8B5CF6, #A78BFA)"
          delay={0.3}
        />
        <StatCard
          label="优惠节省"
          value={formatCurrency(overviewStats.totalSaved)}
          subValue="折扣与促销"
          icon={Percent}
          gradient="linear-gradient(135deg, #F97316, #FB923C)"
          delay={0.4}
        />
      </div>

      {/* ─── 月度图表 + 分类图表 ─── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MonthlyBarChart data={MOCK_MONTHLY_SPENDING} />
        <CategoryDonutChart data={MOCK_CATEGORY_SPENDING} />
      </div>

      {/* ─── 购买记录筛选栏 ─── */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.45 }}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-white/5 p-4"
        style={{ backgroundColor: 'rgba(0, 48, 135, 0.1)' }}
      >
        {/* 搜索 */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="搜索商品..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 w-56 rounded-lg border border-white/10 bg-white/5 pl-9 pr-3 text-sm text-white placeholder-gray-500 focus:border-blue-500/50 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
          />
        </div>

        {/* 分类筛选 */}
        <div className="relative">
          <Filter className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
            className="h-9 appearance-none rounded-lg border border-white/10 bg-white/5 pl-9 pr-8 text-sm text-white focus:border-blue-500/50 focus:outline-none"
          >
            {(['全部', '游戏', 'DLC', 'PS Plus', '虚拟货币', '主题'] as CategoryFilter[]).map(cat => (
              <option key={cat} value={cat} className="bg-gray-900">{cat}</option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" />
        </div>

        {/* 筛选标签 */}
        <div className="ml-auto flex items-center gap-2">
          {(['全部', '游戏', 'DLC', 'PS Plus', '虚拟货币', '主题'] as CategoryFilter[]).map(cat => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-medium transition-all',
                categoryFilter === cat
                  ? 'bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/30'
                  : 'text-gray-500 hover:text-gray-300 hover:bg-white/5',
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </motion.div>

      {/* ─── 购买记录表格 ─── */}
      <PurchaseTable
        data={filteredPurchases}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={handleSort}
      />

      {/* ─── 消费趋势分析 ─── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.6 }}
        className="relative overflow-hidden rounded-xl border border-white/5 p-5"
        style={{ backgroundColor: 'rgba(0, 48, 135, 0.15)' }}
      >
        {/* 背景装饰 */}
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-yellow-500/5 blur-3xl" />

        <div className="relative mb-5 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">消费趋势分析</h3>
            <p className="text-xs text-gray-400">年度对比与消费洞察</p>
          </div>
          <TrendingUp className="h-5 w-5 text-gray-500" />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TrendItem
            icon={TrendingUp}
            label="年度对比 (2025 vs 2026)"
            value={formatCurrency(4742)}
            comparison="同比 +15.3%"
            comparisonColor="#10B981"
            delay={0.65}
          />
          <TrendItem
            icon={DollarSign}
            label="游戏平均价格"
            value={formatCurrency(trends.avgPricePerGame)}
            comparison={`共 ${MOCK_PURCHASES.filter(p => p.category === '游戏').length} 款游戏`}
            delay={0.7}
          />
          <TrendItem
            icon={ShoppingCart}
            label="最贵单笔消费"
            value={`${trends.mostExpensive.name}`}
            comparison={formatCurrency(trends.mostExpensive.price)}
            comparisonColor="#FFD700"
            delay={0.75}
          />
          <TrendItem
            icon={Tag}
            label="折扣购买比例"
            value={`${trends.discountRate}%`}
            comparison={`${trends.discountPurchases}/${MOCK_PURCHASES.length} 笔享受优惠`}
            comparisonColor="#F97316"
            delay={0.8}
          />
        </div>

        {/* 年度对比条 */}
        <div className="mt-6 space-y-4">
          <h4 className="text-sm font-medium text-gray-300">年度消费对比</h4>
          {[
            { year: '2025', amount: 2608, max: 5000 },
            { year: '2026', amount: 3008, max: 5000 },
          ].map((item, index) => (
            <div key={item.year} className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-400">{item.year}年</span>
                <span className="font-medium text-white">{formatCurrency(item.amount)}</span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-white/5">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${(item.amount / item.max) * 100}%` }}
                  transition={{ duration: 1, delay: 0.8 + index * 0.15 }}
                  className="h-full rounded-full"
                  style={{
                    background: index === 0
                      ? 'linear-gradient(90deg, #3B82F6, #60A5FA)'
                      : 'linear-gradient(90deg, #FFD700, #F59E0B)',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </motion.div>

      {/* ─── PS 按钮装饰 ─── */}
      <div className="fixed bottom-6 right-6 flex items-center gap-2 text-2xl opacity-10">
        {Object.values(PS_BUTTONS).map((btn) => (
          <span key={btn}>{btn}</span>
        ))}
      </div>
    </div>
  );
}
