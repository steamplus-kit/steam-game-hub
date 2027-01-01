import { useState, useRef, useEffect } from 'react';

export function useVirtualWindow(total: number, itemHeight: number) {
  const [scrollTop, setScrollTop] = useState(0);
  const [clientHeight, setClientHeight] = useState(800);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handleScroll = () => {
      setScrollTop(el.scrollTop);
    };

    const observer = new ResizeObserver((entries) => {
      setClientHeight(entries[0].contentRect.height);
    });

    el.addEventListener('scroll', handleScroll, { passive: true });
    observer.observe(el);

    return () => {
      el.removeEventListener('scroll', handleScroll);
      observer.disconnect();
    };
  }, []);

  const overscan = 5;
  const start = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const end = Math.min(total, Math.ceil((scrollTop + clientHeight) / itemHeight) + overscan);
  
  const offsetY = start * itemHeight;
  const totalHeight = total * itemHeight;

  return {
    ref,
    start,
    end,
    offsetY,
    totalHeight,
    estimateHeight: itemHeight,
  };
}
