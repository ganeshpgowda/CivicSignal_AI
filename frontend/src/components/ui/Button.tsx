import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  children: ReactNode
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: 'liquid-btn-primary text-white focus-visible:ring-indigo-500 active:scale-[0.985]',
  secondary:
    'liquid-glass-tint text-violet-800 hover:bg-violet-100/70 focus-visible:ring-violet-400 active:scale-[0.985]',
  outline:
    'liquid-glass-subtle text-slate-700 hover:bg-white/80 hover:text-slate-900 focus-visible:ring-slate-300 active:scale-[0.985]',
  ghost:
    'text-slate-600 hover:bg-white/55 hover:text-slate-900 focus-visible:ring-slate-300',
  danger:
    'bg-rose-600/95 text-white shadow-md shadow-rose-300/40 hover:bg-rose-700 focus-visible:ring-rose-500',
}

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'h-8.5 px-3.5 text-xs rounded-full gap-1.5',
  md: 'h-10 px-4.5 text-sm rounded-full gap-2',
  lg: 'h-11.5 px-6 text-sm rounded-full gap-2',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}
