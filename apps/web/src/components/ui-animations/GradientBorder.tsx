import { motion } from 'motion/react';
import type { ReactNode } from 'react';

interface GradientBorderProps {
  children: ReactNode;
  colors?: string[];
  borderWidth?: number;
  duration?: number;
  className?: string;
}

export function GradientBorder({
  children,
  colors = ['#3A29FF', '#FF94B4', '#FF3232', '#3A29FF'],
  borderWidth = 2,
  duration = 3,
  className = '',
}: GradientBorderProps) {
  return (
    <div className={`relative rounded-xl p-[${borderWidth}px] ${className}`}>
      <motion.div
        className="absolute inset-0 rounded-xl"
        style={{
          background: `linear-gradient(90deg, ${colors.join(', ')})`,
          backgroundSize: '200% 100%',
        }}
        animate={{
          backgroundPosition: ['0% 0%', '200% 0%'],
        }}
        transition={{
          duration,
          repeat: Infinity,
          ease: 'linear',
        }}
      />
      <div className="relative rounded-xl bg-card">{children}</div>
    </div>
  );
}