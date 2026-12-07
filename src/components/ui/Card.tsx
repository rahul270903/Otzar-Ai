import React from 'react'

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: React.ReactNode
  subtitle?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  noPadding?: boolean
}) {
  return (
    <section
      className={`rounded-xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            {title && (
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  )
}

export function KpiCard({
  label,
  value,
  subtext,
  trend,
  trendPositive,
  icon,
  accent = 'default',
  onClick,
}: {
  label: string
  value: string
  subtext?: string
  trend?: string
  trendPositive?: boolean
  icon?: React.ReactNode
  accent?: 'default' | 'emerald' | 'navy'
  onClick?: () => void
}) {
  const accentBg =
    accent === 'emerald'
      ? 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/60 to-white dark:border-emerald-900/60 dark:from-emerald-950/30 dark:to-slate-900'
      : accent === 'navy'
        ? 'border-slate-800 bg-[#0A1628] text-white'
        : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900'

  const isNavy = accent === 'navy'

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onClick()
              }
            }
          : undefined
      }
      className={`rounded-xl border p-5 shadow-xs transition-all ${
        onClick
          ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-emerald-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500'
          : 'hover:shadow-sm'
      } ${accentBg}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={`text-xs font-medium uppercase tracking-wider ${
            isNavy ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {label}
        </span>
        {icon && (
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              isNavy
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {icon}
          </div>
        )}
      </div>
      <div
        className={`mt-2.5 text-2xl font-bold tracking-tight tabular-nums ${
          isNavy ? 'text-white' : 'text-slate-900 dark:text-slate-50'
        }`}
      >
        {value}
      </div>
      {(subtext || trend) && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          {subtext && (
            <span className={isNavy ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}>
              {subtext}
            </span>
          )}
          {trend && (
            <span
              className={`font-semibold tabular-nums ${
                trendPositive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {trend}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
