'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { DashboardDataProvider } from '@/components/dashboard/DashboardDataProvider'
import { DashboardHeader } from '@/components/dashboard/Header'
import { DashboardTabBar } from '@/components/dashboard/DashboardTabBar'

export function DashboardClientLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const isRelatorios = pathname.startsWith('/dashboard/relatorios')

  return (
    <DashboardDataProvider>
      {isRelatorios ? (
        children
      ) : (
        <div className="min-h-screen bg-slate-50 flex flex-col">
          <DashboardHeader />
          <DashboardTabBar />
          <div className="flex-1">
            {children}
          </div>
        </div>
      )}
    </DashboardDataProvider>
  )
}
