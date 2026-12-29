import type { LucideIcon } from 'lucide-react'
import { cn } from '../../utils/cn'
import { Card } from './Card'

interface StatCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: LucideIcon
  iconBg?: string
  iconColor?: string
  trend?: string
  trendPositive?: boolean
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconBg = 'bg-indigo-500/12',
  iconColor = 'text-indigo-600',
  trend,
  trendPositive,
}: StatCardProps) {
  return (
    <Card className="p-5 hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            {title}
          </p>
          <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
        </div>
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/70 backdrop-blur-md',
            iconBg
          )}
        >
          <Icon className={cn('h-4.5 w-4.5', iconColor)} />
        </div>
      </div>
      {(subtitle || trend) && (
        <div className="mt-2.5 flex items-center gap-2 text-xs">
          {trend && (
            <span
              className={cn(
                'rounded-full border border-white/70 px-2 py-0.5 text-[11px] font-semibold',
                trendPositive
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-indigo-50 text-indigo-700'
              )}
            >
              {trend}
            </span>
          )}
          {subtitle && <span className="truncate text-slate-500">{subtitle}</span>}
        </div>
      )}
    </Card>
  )
}
