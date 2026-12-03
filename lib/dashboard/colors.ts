export const DEPT_COLORS: Record<string, string> = {
  Fiscal:       '#3b82f6',
  Pessoal:      '#22c55e',
  'Contábil':   '#f59e0b',
  'Legalização':'#8b5cf6',
  Financeiro:   '#f97316',
  'Tecnologia e Informação': '#06b6d4',
  Outros:       '#94a3b8',
}

export function getDeptColor(name: string, idx: number): string {
  return DEPT_COLORS[name] ?? `hsl(${(idx * 47) % 360}, 65%, 55%)`
}
