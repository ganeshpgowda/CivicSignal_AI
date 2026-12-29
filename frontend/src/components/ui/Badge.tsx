import type { ReactNode } from 'react'
import { CATEGORY_MAP } from '../../data/sampleData'
import type { IssueCategorySlug, PriorityLevel, ReportStatus } from '../../types/domain'
import { cn } from '../../utils/cn'

interface BadgeProps {
  children: ReactNode
  className?: string
}

export function Badge({ children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md',
        className
      )}
    >
      {children}
    </span>
  )
}

const STATUS_STYLES: Record<ReportStatus, { label: string; classes: string; dot: string }> = {
  open: {
    label: 'Open',
    classes: 'border-white/80 bg-white/60 text-slate-700',
    dot: 'bg-slate-400',
  },
  triaged: {
    label: 'Triaged',
    classes: 'border-indigo-200/80 bg-indigo-50/75 text-indigo-700',
    dot: 'bg-indigo-500',
  },
  in_progress: {
    label: 'In Progress',
    classes: 'border-amber-200/80 bg-amber-50/75 text-amber-700',
    dot: 'bg-amber-500',
  },
  resolved: {
    label: 'Resolved',
    classes: 'border-emerald-200/80 bg-emerald-50/75 text-emerald-700',
    dot: 'bg-emerald-500',
  },
  dismissed: {
    label: 'Dismissed',
    classes: 'border-slate-200/80 bg-slate-100/70 text-slate-500',
    dot: 'bg-slate-400',
  },
}

export function StatusBadge({ status }: { status: ReportStatus }) {
  const cfg = STATUS_STYLES[status]
  return (
    <Badge className={cfg.classes}>
      <span className={cn('h-1.5 w-1.5 rounded-full', cfg.dot)} />
      {cfg.label}
    </Badge>
  )
}

const PRIORITY_STYLES: Record<PriorityLevel, { label: string; classes: string }> = {
  critical: {
    label: 'Critical',
    classes: 'border-rose-200/85 bg-rose-50/80 text-rose-700',
  },
  high: {
    label: 'High',
    classes: 'border-orange-200/85 bg-orange-50/80 text-orange-700',
  },
  medium: {
    label: 'Medium',
    classes: 'border-amber-200/85 bg-amber-50/80 text-amber-700',
  },
  low: {
    label: 'Low',
    classes: 'border-white/80 bg-white/65 text-slate-600',
  },
}

export function PriorityBadge({ level, score }: { level: PriorityLevel; score?: number }) {
  const cfg = PRIORITY_STYLES[level]
  return (
    <Badge className={cfg.classes}>
      {cfg.label}
      {typeof score === 'number' && <span className="font-semibold opacity-80">· {score}</span>}
    </Badge>
  )
}

export function CategoryBadge({ category }: { category: IssueCategorySlug }) {
  const cat = CATEGORY_MAP[category]
  return (
    <Badge className={cn(cat.bgClass, cat.textClass, cat.borderClass, 'bg-opacity-75')}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cat.color }} />
      {cat.shortName}
    </Badge>
  )
}
