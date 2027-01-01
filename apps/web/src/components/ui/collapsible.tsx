import { forwardRef, type HTMLAttributes, createContext, useContext, useState } from 'react';
import { cn } from '../../lib/utils';
import { ChevronDown } from 'lucide-react';

// ═══ Collapsible Context ═══

interface CollapsibleContextValue {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CollapsibleContext = createContext<CollapsibleContextValue | undefined>(undefined);

function useCollapsibleContext() {
  const context = useContext(CollapsibleContext);
  if (!context) {
    throw new Error('useCollapsibleContext must be used within a Collapsible');
  }
  return context;
}

// ═══ Collapsible Root ═══

interface CollapsibleProps extends HTMLAttributes<HTMLDivElement> {
  /** 是否默认展开 */
  defaultOpen?: boolean;
  /** 是否展开（受控模式） */
  open?: boolean;
  /** 展开状态变化回调 */
  onOpenChange?: (open: boolean) => void;
}

const Collapsible = forwardRef<HTMLDivElement, CollapsibleProps>(
  ({ defaultOpen = false, open, onOpenChange, children, className, ...props }, ref) => {
    const [internalOpen, setInternalOpen] = useState(defaultOpen);
    
    const isControlled = open !== undefined;
    const isOpen = isControlled ? open : internalOpen;
    
    const handleOpenChange = (newOpen: boolean) => {
      if (!isControlled) {
        setInternalOpen(newOpen);
      }
      onOpenChange?.(newOpen);
    };

    return (
      <CollapsibleContext.Provider value={{ open: isOpen, onOpenChange: handleOpenChange }}>
        <div
          ref={ref}
          className={cn('space-y-2', className)}
          {...props}
        >
          {children}
        </div>
      </CollapsibleContext.Provider>
    );
  },
);
Collapsible.displayName = 'Collapsible';

// ═══ Collapsible Trigger ═══

interface CollapsibleTriggerProps extends HTMLAttributes<HTMLButtonElement> {
  /** 是否显示展开图标 */
  showChevron?: boolean;
}

const CollapsibleTrigger = forwardRef<HTMLButtonElement, CollapsibleTriggerProps>(
  ({ showChevron = true, children, className, onClick, ...props }, ref) => {
    const { open, onOpenChange } = useCollapsibleContext();

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      onOpenChange(!open);
      onClick?.(e);
    };

    return (
      <button
        ref={ref}
        type="button"
        onClick={handleClick}
        className={cn(
          'flex items-center justify-between w-full cursor-pointer',
          className
        )}
        {...props}
      >
        {children}
        {showChevron && (
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 transition-transform duration-200',
              open && 'rotate-180'
            )}
          />
        )}
      </button>
    );
  },
);
CollapsibleTrigger.displayName = 'CollapsibleTrigger';

// ═══ Collapsible Content ═══

interface CollapsibleContentProps extends HTMLAttributes<HTMLDivElement> {
  /** 是否强制渲染（即使关闭也渲染） */
  forceMount?: boolean;
}

const CollapsibleContent = forwardRef<HTMLDivElement, CollapsibleContentProps>(
  ({ forceMount = false, children, className, ...props }, ref) => {
    const { open } = useCollapsibleContext();

    if (!open && !forceMount) {
      return null;
    }

    return (
      <div
        ref={ref}
        className={cn(
          'overflow-hidden',
          open ? 'animate-collapsible-down' : 'animate-collapsible-up',
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  },
);
CollapsibleContent.displayName = 'CollapsibleContent';

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
