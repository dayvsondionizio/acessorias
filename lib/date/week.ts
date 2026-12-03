import { format, startOfWeek, addDays } from 'date-fns'
import { ptBR } from 'date-fns/locale'

export interface WeekRange {
  start: string      // YYYY-MM-DD
  end: string        // YYYY-MM-DD
  startDate: Date
  endDate: Date
  label: string      // DD/MM/YYYY a DD/MM/YYYY
  labelShort: string // 22/06 a 26/06
}

export function getCurrentWeek(): WeekRange {
  const now = new Date()
  const monday = startOfWeek(now, { weekStartsOn: 1 })
  const friday = addDays(monday, 4)

  return {
    start: format(monday, 'yyyy-MM-dd'),
    end: format(friday, 'yyyy-MM-dd'),
    startDate: monday,
    endDate: friday,
    label: `${format(monday, 'dd/MM/yyyy')} a ${format(friday, 'dd/MM/yyyy')}`,
    labelShort: `${format(monday, 'dd/MM')} a ${format(friday, 'dd/MM')}`,
  }
}

export function getToday(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

export function getTodayLabel(): string {
  return format(new Date(), "EEEE, dd 'de' MMMM 'de' yyyy", { locale: ptBR })
}

export const WEEK_DAYS = [
  { key: 'mon', label: 'Segunda', shortLabel: 'Seg', iso: 1 },
  { key: 'tue', label: 'Terça',   shortLabel: 'Ter', iso: 2 },
  { key: 'wed', label: 'Quarta',  shortLabel: 'Qua', iso: 3 },
  { key: 'thu', label: 'Quinta',  shortLabel: 'Qui', iso: 4 },
  { key: 'fri', label: 'Sexta',   shortLabel: 'Sex', iso: 5 },
] as const

export function getDayOfWeekLabel(dayIso: number): string {
  return WEEK_DAYS.find(d => d.iso === dayIso)?.label ?? 'Desconhecido'
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
  } catch {
    return '—'
  }
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null) return '—'
  if (minutes < 60) return `${Math.round(minutes)}min`
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  if (h < 24) return m > 0 ? `${h}h ${m}min` : `${h}h`
  const d = Math.floor(h / 24)
  const hr = h % 24
  return hr > 0 ? `${d}d ${hr}h` : `${d}d`
}

export function parseBrDate(dateBr: string): Date | null {
  const match = dateBr.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/)
  if (!match) return null
  const [, day, month, year, hh = '0', mm = '0', ss = '0'] = match
  return new Date(
    parseInt(year), parseInt(month) - 1, parseInt(day),
    parseInt(hh), parseInt(mm), parseInt(ss)
  )
}
