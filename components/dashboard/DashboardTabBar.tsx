'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { LayoutDashboard, FileText, ListChecks, FileSpreadsheet } from 'lucide-react'

const TABS = [
  {
    label: 'Visão Geral',
    href:  '/dashboard',
    icon:  LayoutDashboard,
    exact: true,
  },
  {
    label: 'Lista de Entregas',
    href:  '/dashboard/entregas',
    icon:  FileText,
    exact: false,
  },
  {
    label: 'Solicitações',
    href:  '/dashboard/solicitacoes',
    icon:  ListChecks,
    exact: false,
  },
]

export function DashboardTabBar() {
  const pathname = usePathname()

  return (
    <nav className="border-b border-slate-200 bg-white shadow-xs">
      <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          {/* Abas principais */}
          <div className="flex items-center space-x-1 sm:space-x-4 overflow-x-auto py-2 -mb-px whitespace-nowrap scrollbar-none">
            {TABS.map(tab => {
              const isActive = tab.exact
                ? pathname === tab.href
                : pathname.startsWith(tab.href)
              const Icon = tab.icon

              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  prefetch={false}
                  className={clsx(
                    'flex items-center gap-2 px-3 py-2 text-sm font-medium transition-colors border-b-2 -mb-2',
                    isActive
                      ? 'border-blue-600 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300',
                  )}
                >
                  <Icon className={clsx('h-4 w-4', isActive ? 'text-blue-600' : 'text-slate-400')} />
                  {tab.label}
                </Link>
              )
            })}
          </div>

          {/* Link discreto para Relatórios à direita */}
          <div className="flex-shrink-0 pl-4 border-l border-slate-200 py-2">
            <Link
              href="/dashboard/relatorios"
              prefetch={false}
              className={clsx(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors',
                pathname.startsWith('/dashboard/relatorios')
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100',
              )}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
              <span>Relatórios</span>
            </Link>
          </div>
        </div>
      </div>
    </nav>
  )
}
