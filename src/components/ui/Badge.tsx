import React from 'react'

type BadgeVariant =
  | 'neutral'
  | 'emerald'
  | 'navy'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'violet'

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  navy: 'bg-slate-900 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  sky: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  violet: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
}

export function Badge({
  children,
  variant = 'neutral',
  className = '',
}: {
  children: React.ReactNode
  variant?: BadgeVariant
  className?: string
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  )
}

export function statusVariant(status: string): BadgeVariant {
  switch (status) {
    case 'Posted':
    case 'Paid':
    case 'Settled':
    case 'Reconciled':
    case 'Approved':
    case 'Completed':
    case 'Executed':
    case 'Active':
    case 'Open':
      return 'emerald'
    case 'SimulatedExecuted':
    case 'Sent':
    case 'Matched':
    case 'Scheduled':
    case 'PartiallyPaid':
      return 'sky'
    case 'PendingApproval':
    case 'Pending':
    case 'PendingReview':
    case 'Proposed':
    case 'SoftClosed':
    case 'InProgress':
    case 'Medium':
      return 'amber'
    case 'Overdue':
    case 'Flagged':
    case 'Rejected':
    case 'Failed':
    case 'High':
    case 'Reversed':
    case 'Locked':
      return 'rose'
    default:
      return 'neutral'
  }
}
