# 动画组件库

本目录包含基于 Motion 和 React Bits 风格的动画组件。

## 组件列表

### 1. AnimatedGameCard

带动画效果的游戏卡片组件。

**特性：**
- 进入动画：淡入 + 上移
- 悬停动画：轻微上移
- 图片悬停缩放
- 收藏按钮点击动画

**使用示例：**

```tsx
import { AnimatedGameCard } from '@/components/animations';

function GameList() {
  const games = [
    { appId: 123, name: { cn: '游戏1', en: 'Game 1' }, playtime: 120, rating: 85 },
    // ...
  ];

  return (
    <div className="grid grid-cols-4 gap-4">
      {games.map((game, index) => (
        <AnimatedGameCard
          key={game.appId}
          game={game}
          index={index}
          onToggleFavorite={(appId) => console.log('Toggle favorite:', appId)}
        />
      ))}
    </div>
  );
}
```

### 2. PageTransition

页面切换过渡动画组件。

**使用示例：**

```tsx
import { PageTransition } from '@/components/animations';
import { Routes, Route } from 'react-router-dom';

function App() {
  return (
    <PageTransition>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/library" element={<LibraryPage />} />
      </Routes>
    </PageTransition>
  );
}
```

### 3. ScrollReveal

滚动触发的显示动画组件。

**参数：**
- `direction`: 动画方向 (`'up'` | `'down'` | `'left'` | `'right'`)
- `delay`: 动画延迟（秒）
- `duration`: 动画时长（秒）
- `className`: 自定义 CSS 类名

**使用示例：**

```tsx
import { ScrollReveal } from '@/components/animations';

function Section() {
  return (
    <ScrollReveal direction="up" delay={0.2} duration={0.5}>
      <div className="p-8">
        <h2>滚动到此处时显示</h2>
        <p>这个内容会在滚动到视口时以淡入+上移的动画显示出来。</p>
      </div>
    </ScrollReveal>
  );
}
```

## 背景组件

### AuroraBackground

极光背景效果组件。

**参数：**
- `colorStops`: 颜色数组（默认：`['#3A29FF', '#FF94B4', '#FF3232']`）
- `amplitude`: 振幅，0-2（默认：1.0）
- `blend`: 混合度，0-1（默认：0.5）
- `speed`: 速度，0-2（默认：1.0）

**使用示例：**

```tsx
import { AuroraBackground } from '@/components/backgrounds/AuroraBackground';

function HeroSection() {
  return (
    <div className="relative h-screen">
      <AuroraBackground
        colorStops={['#3A29FF', '#FF94B4', '#FF3232']}
        amplitude={1.2}
        blend={0.6}
        speed={0.8}
      />
      <div className="relative z-10 flex items-center justify-center h-full">
        <h1 className="text-6xl font-bold text-white">
          欢迎来到 Steam Game Hub
        </h1>
      </div>
    </div>
  );
}
```

## 文本动画组件

### ShinyText

闪亮文本效果。

**参数：**
- `text`: 文本内容
- `speed`: 动画速度，秒（默认：3）
- `disabled`: 是否禁用动画（默认：false）

**使用示例：**

```tsx
import { ShinyText } from '@/components/text-animations';

function Title() {
  return (
    <h1 className="text-4xl font-bold">
      <ShinyText text="Steam Game Hub" speed={3} />
    </h1>
  );
}
```

## Motion 基础用法

### 基础动画

```tsx
import { motion } from 'motion/react';

function AnimatedBox() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      淡入动画
    </motion.div>
  );
}
```

### 悬停动画

```tsx
import { motion } from 'motion/react';

function AnimatedButton() {
  return (
    <motion.button
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      className="px-4 py-2 bg-blue-500 text-white rounded"
    >
      点击我
    </motion.button>
  );
}
```

### 列表动画

```tsx
import { motion } from 'motion/react';

function AnimatedList({ items }) {
  return (
    <motion.ul>
      {items.map((item, index) => (
        <motion.li
          key={item.id}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: index * 0.1 }}
        >
          {item.name}
        </motion.li>
      ))}
    </motion.ul>
  );
}
```

## 最佳实践

1. **性能优化**
   - 使用 `viewport={{ once: true }}` 避免重复触发动画
   - 避免在动画中使用 `layout` 属性（除非必要）

2. **无障碍访问**
   - 使用 `useReducedMotion` hook 检测用户的动画偏好
   - 为动画提供静态替代方案

3. **组合动画**
   - 使用 `variants` 定义可复用的动画状态
   - 使用 `staggerChildren` 创建列表动画

## 相关资源

- [Motion 官方文档](https://motion.dev/docs/react)
- [React Bits 官方网站](https://reactbits.dev)
- [Motion 示例库](https://motion.dev/examples)