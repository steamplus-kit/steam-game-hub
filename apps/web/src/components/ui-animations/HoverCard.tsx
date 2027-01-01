import { motion } from 'motion/react';
import type { ReactNode } from 'react';

interface HoverCardProps {
  children: ReactNode;
  hoverScale?: number;
  hoverY?: number;
  glowColor?: string;
  glowIntensity?: number;
  className?: string;
}

export function HoverCard({
  children,
  hoverScale = 1.02,
  hoverY = -4,
  glowColor = 'rgba(59, 130, 246, 0.5)',
  glowIntensity = 20,
  className = '',
}: HoverCardProps) {
  return (
    <motion.div
      className={`relative overflow-hidden rounded-xl border border-border bg-card ${className}`}
      whileHover={{
        scale: hoverScale,
        y: hoverY,
        boxShadow: `0 ${glowIntensity}px ${glowIntensity * 2}px ${glowColor}`,
      }}
      transition={{
        duration: 0.3,
        ease: [0.25, 0.46, 0.45, 0.94],
      }}
    >
      {children}
    </motion.div>
  );
}