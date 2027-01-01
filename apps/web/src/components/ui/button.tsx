import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-br from-secondary to-accent text-white shadow-[0_2px_12px_rgba(99,102,241,0.3)] hover:from-indigo-400 hover:to-violet-400 hover:shadow-[0_4px_20px_rgba(99,102,241,0.4)] hover:-translate-y-px active:translate-y-0 active:scale-[0.97] active:brightness-90",
        destructive:
          "bg-gradient-to-br from-red-500 to-rose-500 text-white hover:brightness-110 hover:shadow-[0_4px_16px_rgba(244,63,94,0.3)] active:scale-[0.97]",
        outline:
          "border border-primary/25 bg-primary/10 text-primary hover:bg-primary/20 hover:border-primary/40",
        secondary:
          "bg-muted text-muted-foreground hover:bg-white/10 hover:text-foreground",
        ghost:
          "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        accent:
          "bg-gradient-to-br from-sky-400 to-blue-500 text-steam-darker shadow-[0_2px_12px_rgba(56,189,248,0.3)] hover:shadow-[0_4px_20px_rgba(56,189,248,0.5)] hover:-translate-y-px active:translate-y-0 active:scale-[0.97]",
        success:
          "bg-gradient-to-br from-emerald-400 to-green-500 text-steam-darker shadow-[0_2px_12px_rgba(52,211,153,0.3)] hover:shadow-[0_4px_20px_rgba(52,211,153,0.5)] hover:-translate-y-px active:translate-y-0 active:scale-[0.97]",
      },
      size: {
        default: "h-10 px-5 py-2",
        sm: "h-9 rounded-full px-4 text-xs",
        lg: "h-12 rounded-full px-8 text-base",
        icon: "h-10 w-10",
        md: "h-10 px-5 py-2",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
