import { motion, useInView } from 'motion/react';
import { useRef } from 'react';

interface AnimatedProgressBarProps {
  value: number;
  max?: number;
  color?: string;
  /** CSS 类名渐变（如 'bg-gradient-blue'），优先于 color */
  gradient?: string;
  height?: number;
  duration?: number;
  delay?: number;
  showLabel?: boolean;
  label?: string;
  className?: string;
}

export function AnimatedProgressBar({
  value,
  max = 100,
  color = '#3A29FF',
  gradient,
  height = 8,
  duration = 1.5,
  delay = 0,
  showLabel = false,
  label,
  className = '',
}: AnimatedProgressBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true });
  const percentage = Math.min((value / max) * 100, 100);

  return (
    <div ref={ref} className={`w-full ${className}`}>
      {showLabel && (
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-medium">{Math.round(percentage)}%</span>
        </div>
      )}
      <div
        className="w-full overflow-hidden rounded-full bg-muted"
        style={{ height }}
      >
        <motion.div
          className={`h-full rounded-full ${gradient || ''}`}
          style={gradient ? undefined : { backgroundColor: color }}
          initial={{ width: 0 }}
          animate={isInView ? { width: `${percentage}%` } : {}}
          transition={{
            duration,
            delay,
            ease: [0.25, 0.46, 0.45, 0.94],
          }}
        />
      </div>
    </div>
  );
}