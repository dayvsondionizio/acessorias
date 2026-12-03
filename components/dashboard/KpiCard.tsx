'use client'

import { type ReactNode } from 'react'
import clsx from 'clsx'

interface KpiCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: ReactNode
  color: 'blue' | 'green' | 'red' | 'purple' | 'orange'
  trend?: { value: number; label: string }
}

const colorMap = {
  blue:   { bg: 'bg-blue-50',   icon: 'bg-blue-100 text-blue-600',   value: 'text-blue-700',  border: 'border-blue-100' },
  green:  { bg: 'bg-green-50',  icon: 'bg-green-100 text-green-600', value: 'text-green-700', border: 'border-green-100' },
  red:    { bg: 'bg-red-50',    icon: 'bg-red-100 text-red-600',     value: 'text-red-700',   border: 'border-red-100' },
  purple: { bg: 'bg-purple-50', icon: 'bg-purple-100 text-purple-600', value: 'text-purple-700', border: 'border-purple-100' },
  orange: { bg: 'bg-orange-50', icon: 'bg-orange-100 text-orange-600', value: 'text-orange-700', border: 'border-orange-100' },
}

export function KpiCard({ title, value, subtitle, icon, color, trend }: KpiCardProps) {
  const c = colorMap[color]

  return (
    <div className={clsx(
      'rounded-xl border p-5 shadow-sm transition-shadow hover:shadow-md',
      c.bg, c.border
    )}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-500 truncate">{title}</p>
          <p className={clsx('mt-1 text-3xl font-bold tabular-nums', c.value)}>
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
          )}
          {trend && (
            <p className={clsx(
              'mt-1 text-xs font-medium',
              trend.value > 0 ? 'text-green-600' : trend.value < 0 ? 'text-red-600' : 'text-slate-400'
            )}>
              {trend.value > 0 ? '↑' : trend.value < 0 ? '↓' : '—'} {Math.abs(trend.value)} {trend.label}
            </p>
          )}
        </div>
        <div className={clsx('rounded-lg p-3 ml-3 flex-shrink-0', c.icon)}>
          {icon}
        </div>
      </div>
    </div>
  )
}
