import { motion } from 'motion/react';
import { Gamepad2, Sparkles, MousePointerClick } from 'lucide-react';
import { ScrollReveal } from '../../components/animations';
import { AuroraBackground } from '../../components/backgrounds/AuroraBackground';
import { ShinyText } from '../../components/text-animations';

export function AnimationDemoPage() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* Aurora Background */}
      <AuroraBackground
        colorStops={['#3A29FF', '#FF94B4', '#FF3232']}
        amplitude={1.2}
        blend={0.6}
        speed={0.8}
      />

      {/* Content */}
      <div className="relative z-10 space-y-16 p-8">
        {/* Hero Section */}
        <ScrollReveal>
          <motion.div
            className="flex flex-col items-center justify-center py-20 text-center"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
          >
            <h1 className="mb-6 text-6xl font-bold">
              <ShinyText text="Steam Game Hub" speed={4} />
            </h1>
            <p className="max-w-2xl text-xl text-gray-300">
              使用 Motion 和 React Bits 风格组件打造的现代化游戏管理平台
            </p>
          </motion.div>
        </ScrollReveal>

        {/* Feature Cards */}
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {[
            {
              title: '流畅动画',
              description: '基于 Motion 的 120fps 硬件加速动画',
              icon: <Gamepad2 size={32} />,
              delay: 0.2,
            },
            {
              title: '视觉效果',
              description: 'React Bits 风格的精美背景和文本动画',
              icon: <Sparkles size={32} />,
              delay: 0.4,
            },
            {
              title: '交互体验',
              description: '悬停、点击、滚动等多种交互动画',
              icon: <MousePointerClick size={32} />,
              delay: 0.6,
            },
          ].map((feature, index) => (
            <ScrollReveal key={index} delay={feature.delay}>
              <motion.div
                className="rounded-2xl border border-white/10 bg-white/5 p-8 backdrop-blur-sm"
                whileHover={{
                  scale: 1.02,
                  borderColor: 'rgba(255, 255, 255, 0.3)',
                }}
                transition={{ duration: 0.3 }}
              >
                <motion.div
                  className="mb-4 text-5xl"
                  animate={{ rotate: [0, 10, -10, 0] }}
                  transition={{
                    duration: 2,
                    repeat: Infinity,
                    repeatDelay: 3,
                  }}
                >
                  {feature.icon}
                </motion.div>
                <h3 className="mb-3 text-2xl font-semibold text-white">
                  {feature.title}
                </h3>
                <p className="text-gray-400">{feature.description}</p>
              </motion.div>
            </ScrollReveal>
          ))}
        </div>

        {/* Interactive Demo */}
        <ScrollReveal>
          <motion.div
            className="mx-auto max-w-4xl rounded-3xl border border-white/10 bg-gradient-to-br from-purple-500/20 to-blue-500/20 p-12 backdrop-blur-sm"
            whileHover={{ scale: 1.01 }}
            transition={{ duration: 0.5 }}
          >
            <h2 className="mb-8 text-center text-4xl font-bold text-white">
              交互式演示
            </h2>
            <div className="flex flex-wrap items-center justify-center gap-6">
              <motion.button
                className="rounded-full bg-gradient-to-r from-purple-500 to-blue-500 px-8 py-4 text-lg font-semibold text-white shadow-lg"
                whileHover={{ scale: 1.05, boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}
                whileTap={{ scale: 0.95 }}
                transition={{ duration: 0.2 }}
              >
                开始探索
              </motion.button>

              <motion.button
                className="rounded-full border-2 border-white/30 px-8 py-4 text-lg font-semibold text-white"
                whileHover={{
                  scale: 1.05,
                  borderColor: 'rgba(255, 255, 255, 0.8)',
                  backgroundColor: 'rgba(255, 255, 255, 0.1)',
                }}
                whileTap={{ scale: 0.95 }}
                transition={{ duration: 0.2 }}
              >
                了解更多
              </motion.button>
            </div>
          </motion.div>
        </ScrollReveal>

        {/* Stats Section */}
        <ScrollReveal>
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {[
              { value: '120fps', label: '动画帧率' },
              { value: '50+', label: '动画组件' },
              { value: '0', label: '外部依赖' },
              { value: '100%', label: 'TypeScript' },
            ].map((stat, index) => (
              <motion.div
                key={index}
                className="rounded-xl border border-white/10 bg-white/5 p-6 text-center backdrop-blur-sm"
                initial={{ opacity: 0, scale: 0.8 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
                whileHover={{ scale: 1.05 }}
              >
                <motion.div
                  className="mb-2 text-4xl font-bold text-white"
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: index * 0.1 + 0.2 }}
                >
                  {stat.value}
                </motion.div>
                <div className="text-gray-400">{stat.label}</div>
              </motion.div>
            ))}
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
}