import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

interface ScrollAreaProps extends HTMLAttributes<HTMLDivElement> {
  /** 是否显示滚动条 */
  showScrollbar?: boolean;
}

const ScrollArea = forwardRef<HTMLDivElement, ScrollAreaProps>(
  ({ className, showScrollbar = false, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'relative overflow-auto',
        !showScrollbar && 'scrollbar-hide',
        className
      )}
      {...props}
    >
      {children}
    </div>
  ),
);
ScrollArea.displayName = 'ScrollArea';

export { ScrollArea };
