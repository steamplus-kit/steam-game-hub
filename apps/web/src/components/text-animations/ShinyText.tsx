import { motion } from 'motion/react';

interface ShinyTextProps {
  text: string;
  disabled?: boolean;
  speed?: number;
  className?: string;
}

export function ShinyText({
  text,
  disabled = false,
  speed = 3,
  className = '',
}: ShinyTextProps) {
  return (
    <motion.span
      className={`relative inline-block bg-gradient-to-r from-transparent via-white/80 to-transparent bg-clip-text text-transparent ${className}`}
      style={{
        backgroundSize: '200% 100%',
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
      }}
      animate={
        disabled
          ? {}
          : {
              backgroundPosition: ['200% 0', '-200% 0'],
            }
      }
      transition={
        disabled
          ? {}
          : {
              duration: speed,
              repeat: Infinity,
              ease: 'linear',
            }
      }
    >
      {text}
    </motion.span>
  );
}