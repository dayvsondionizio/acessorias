/**
 * Geração de planilha Excel com ExcelJS.
 * Server-side only — nunca exposto ao frontend.
 *
 * Relatório diário  → apenas dados do dia (EntDtEntrega === targetDate)
 * Relatório semanal → apenas dados da semana (weekStart ≤ EntDtEntrega ≤ weekEnd)
 */

import ExcelJS from 'exceljs'
import type { ReportData, RawDocEntry, CompanyDailyStats, CompanyWeeklyStats } from './generator'

// Paleta
const BLUE_DARK   = '1E3A8A'
const BLUE_MID    = '2563EB'
const BLUE_LIGHT  = 'DBEAFE'
const GREEN       = '16A34A'
const RED         = 'DC2626'
const AMBER       = 'D97706'
const PURPLE      = '7C3AED'
const GRAY_LIGHT  = 'F8FAFC'

// ---------------------------------------------------------------------------
// Utilitários de formatação
// ---------------------------------------------------------------------------

function fmtDateBR(iso: string | null | undefined): string {
  if (!iso || iso === '0000-00-00') return '—'
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

function fmtDateTimeBR(val: string | null | undefined): string {
  if (!val) return '—'
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
  if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`
  return fmtDateBR(val)
}

function fmtMinutes(m: number | null | undefined): string {
  if (m == null) return '—'
  if (m < 60)   return `${m} min`
  const h = Math.floor(m / 60)
  const min = m % 60
  if (h < 24)   return min > 0 ? `${h}h ${min}min` : `${h}h`
  const d = Math.floor(h / 24)
  const hr = h % 24
  return hr > 0 ? `${d}d ${hr}h` : `${d}d`
}

// Exports usados pelo generator
export function formatDocDate(iso: string): string { return fmtDateBR(iso) }
export function formatDocDateTime(val: string): string { return fmtDateTimeBR(val) }

// ---------------------------------------------------------------------------
// Primitivas de estilo
// ---------------------------------------------------------------------------

function styleHeader(row: ExcelJS.Row, bgHex: string, fgHex = 'FFFFFF') {
  row.eachCell(cell => {
    cell.font      = { bold: true, color: { argb: `FF${fgHex}` }, size: 11 }
    cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${bgHex}` } }
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: false }
    cell.border    = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } }
  })
}

function styleDataRow(row: ExcelJS.Row, even: boolean) {
  row.eachCell(cell => {
    cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: even ? `FF${GRAY_LIGHT}` : 'FFFFFFFF' } }
    cell.alignment = { vertical: 'middle', wrapText: false }
    cell.border    = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } }
  })
}

function addSheetTitle(ws: ExcelJS.Worksheet, cols: number, title: string, subtitle?: string) {
  ws.mergeCells(1, 1, 1, cols)
  const tc = ws.getCell(1, 1)
  tc.value = title
  tc.font  = { bold: true, size: 13, color: { argb: `FF${BLUE_DARK}` } }
  tc.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${BLUE_LIGHT}` } }
  tc.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(1).height = 28

  if (subtitle) {
    ws.mergeCells(2, 1, 2, cols)
    const sc = ws.getCell(2, 1)
    sc.value = subtitle
    sc.font  = { italic: true, size: 10, color: { argb: 'FF64748B' } }
    sc.alignment = { horizontal: 'center' }
    ws.getRow(2).height = 18
  }
}

// Sheet de lista de documentos
function addDocSheet(
  wb: ExcelJS.Workbook,
  title: string,
  columns: { header: string; key: string; width: number }[],
  rows: Record<string, unknown>[],
) {
  const ws = wb.addWorksheet(title)

  addSheetTitle(ws, columns.length, title,
    `Total: ${rows.length} registro${rows.length !== 1 ? 's' : ''}`)

  ws.columns = columns.map(c => ({ key: c.key, width: c.width }))
  const hdr  = ws.addRow(columns.map(c => c.header))
  hdr.height = 22
  styleHeader(hdr, BLUE_DARK)

  rows.forEach((r, i) => {
    const dr = ws.addRow(columns.map(c => r[c.key] ?? ''))
    dr.height = 18
    styleDataRow(dr, i % 2 === 0)
  })

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 3 }]
  return ws
}

// Linha de métrica no resumo
function addMetricRow(
  ws: ExcelJS.Worksheet,
  label: string,
  value: string | number,
  i: number,
  color?: string,
) {
  const row = ws.addRow([label, value])
  row.height = 20
  styleDataRow(row, i % 2 === 0)
  if (color) row.getCell(2).font = { bold: true, color: { argb: `FF${color}` } }
  row.getCell(2).alignment = { horizontal: 'center' }
}

// ---------------------------------------------------------------------------
// Relatório DIÁRIO
// ---------------------------------------------------------------------------

function generateDailyExcel(wb: ExcelJS.Workbook, data: ReportData) {
  // ── Sheet 1: Resumo Diário ────────────────────────────────────────────────

  const ws1 = wb.addWorksheet('Resumo Diário')
  ws1.columns = [{ key: 'label', width: 38 }, { key: 'value', width: 22 }]

  // Título
  ws1.mergeCells('A1:B1')
  const t1 = ws1.getCell('A1')
  t1.value = `Relatório Diário — ${data.targetDateFormatted}`
  t1.font  = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
  t1.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${BLUE_DARK}` } }
  t1.alignment = { horizontal: 'center', vertical: 'middle' }
  ws1.getRow(1).height = 36

  ws1.addRow([])

  // Métricas do dia
  const hdr1 = ws1.addRow(['Indicador — Dia', 'Valor'])
  hdr1.height = 22
  styleHeader(hdr1, BLUE_DARK)

  const metrics: [string, string | number, string][] = [
    ['🏢 Empresas analisadas',          data.totalCompanies,       ''],
    ['📤 Documentos entregues hoje',     data.totalSentToday,       BLUE_MID],
    ['✅ Visualizados no dia',            data.totalViewedToday,     GREEN],
    ['⏳ Pendentes no dia',              data.totalPendingToday,    data.totalPendingToday > 0 ? RED : GREEN],
  ]
  metrics.forEach(([l, v, c], i) => addMetricRow(ws1, l, v, i, c || undefined))

  // Taxa do dia
  const totalDay = data.totalViewedToday + data.totalPendingToday
  if (totalDay > 0) {
    const pct = Math.round((data.totalViewedToday / totalDay) * 100)
    addMetricRow(ws1, '📊 Taxa de visualização (dia)', `${pct}%`, metrics.length,
      pct >= 80 ? GREEN : AMBER)
  }

  ws1.addRow([])

  // Por departamento (dia)
  if (Object.keys(data.dayByDept).length > 0) {
    const dHdr = ws1.addRow(['📌 Por Departamento — Dia', 'Viz.', 'Pend.', 'Total'])
    dHdr.height = 22
    styleHeader(dHdr, BLUE_MID)
    ws1.getColumn(3).width = 10
    ws1.getColumn(4).width = 10

    Object.entries(data.dayByDept)
      .sort((a, b) => b[1].total - a[1].total)
      .forEach(([dept, v], i) => {
        const row = ws1.addRow([`  ${dept}`, v.viewed, v.pending, v.total])
        row.height = 18
        styleDataRow(row, i % 2 === 0)
        ;[2, 3, 4].forEach(c => { row.getCell(c).alignment = { horizontal: 'center' } })
      })
  }

  // ── Sheet 2: Visualizados no Dia ─────────────────────────────────────────

  addDocSheet(wb, 'Visualizados no Dia', [
    { header: '#',                    key: 'idx',          width: 6 },
    { header: 'Empresa',              key: 'companyName',  width: 38 },
    { header: 'CNPJ',                 key: 'companyCNPJ',  width: 20 },
    { header: 'Departamento',         key: 'department',   width: 18 },
    { header: 'Documento',            key: 'documentName', width: 36 },
    { header: 'Data de Entrega',      key: 'deliveryDate', width: 17 },
    { header: 'Data de Visualização', key: 'viewedAt',     width: 22 },
    { header: 'Tempo p/ Visualizar',  key: 'viewTimeStr',  width: 20 },
  ], data.dayViewedDocs.map((d, i) => ({
    ...d,
    idx:         String(i + 1),
    viewTimeStr: fmtMinutes(d.viewMinutes),
  })))

  // ── Sheet 3: Pendentes no Dia ─────────────────────────────────────────────

  addDocSheet(wb, 'Pendentes no Dia', [
    { header: '#',            key: 'idx',          width: 6 },
    { header: 'Empresa',      key: 'companyName',  width: 38 },
    { header: 'CNPJ',         key: 'companyCNPJ',  width: 20 },
    { header: 'Departamento', key: 'department',   width: 18 },
    { header: 'Documento',    key: 'documentName', width: 36 },
    { header: 'Data de Entrega', key: 'deliveryDate', width: 17 },
    { header: 'Prazo',        key: 'dueDate',      width: 15 },
  ], data.dayPendingDocs.map((d, i) => ({ ...d, idx: String(i + 1) })))

  // ── Sheet 4: Entregues Hoje ───────────────────────────────────────────────

  addDocSheet(wb, 'Entregues Hoje', [
    { header: '#',            key: 'idx',          width: 6 },
    { header: 'Empresa',      key: 'companyName',  width: 38 },
    { header: 'CNPJ',         key: 'companyCNPJ',  width: 20 },
    { header: 'Departamento', key: 'department',   width: 18 },
    { header: 'Documento',    key: 'documentName', width: 36 },
    { header: 'Data de Entrega', key: 'deliveryDate', width: 17 },
    { header: 'Status',       key: 'statusLabel',  width: 18 },
  ], data.todayDocs.map((d, i) => ({
    ...d,
    idx:         String(i + 1),
    statusLabel: d.isViewed ? 'Visualizado' : 'Aguardando',
  })))

  // ── Sheet 5: Resumo por Empresa ───────────────────────────────────────────

  addCompanyDailySheet(wb, data.dayByCompany, data.targetDateFormatted)
}

function addCompanyDailySheet(
  wb: ExcelJS.Workbook,
  companies: CompanyDailyStats[],
  dateFormatted: string,
) {
  const ws = wb.addWorksheet('Resumo por Empresa')

  addSheetTitle(ws, 7,
    `Resumo por Empresa — ${dateFormatted}`,
    `${companies.length} empresa${companies.length !== 1 ? 's' : ''} com documentos no dia`,
  )

  ws.columns = [
    { key: 'idx',          width: 6 },
    { key: 'companyName',  width: 38 },
    { key: 'companyCNPJ',  width: 20 },
    { key: 'totalViewed',  width: 13 },
    { key: 'totalPending', width: 13 },
    { key: 'avgView',      width: 22 },
    { key: 'maxView',      width: 22 },
  ]

  const hdr = ws.addRow(['#', 'Empresa', 'CNPJ', 'Viz.', 'Pend.', 'Tempo Médio (viz.)', 'Tempo Máx.'])
  hdr.height = 22
  styleHeader(hdr, BLUE_DARK)

  companies.forEach((c, i) => {
    const row = ws.addRow([
      i + 1,
      c.companyName,
      c.companyCNPJ,
      c.totalViewed,
      c.totalPending,
      fmtMinutes(c.avgViewMinutes),
      fmtMinutes(c.maxViewMinutes),
    ])
    row.height = 18
    styleDataRow(row, i % 2 === 0)
    ;[4, 5].forEach(col => { row.getCell(col).alignment = { horizontal: 'center' } })
    // Destaque: pendentes > 0
    if (c.totalPending > 0) {
      row.getCell(5).font = { color: { argb: `FF${RED}` }, bold: true }
    }
    // Destaque: tempo médio alto
    if (c.avgViewMinutes !== null && c.avgViewMinutes > 480) { // > 8h
      row.getCell(6).font = { color: { argb: `FF${AMBER}` } }
    }
  })

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 3 }]
}

// ---------------------------------------------------------------------------
// Relatório SEMANAL
// ---------------------------------------------------------------------------

function generateWeeklyExcel(wb: ExcelJS.Workbook, data: ReportData) {
  // ── Sheet 1: Resumo Semanal ───────────────────────────────────────────────

  const ws1 = wb.addWorksheet('Resumo Semanal')
  ws1.columns = [{ key: 'label', width: 38 }, { key: 'value', width: 22 }]

  ws1.mergeCells('A1:B1')
  const t1 = ws1.getCell('A1')
  t1.value = `Relatório Semanal — ${data.weekStartFormatted} a ${data.weekEndFormatted}`
  t1.font  = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
  t1.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${BLUE_DARK}` } }
  t1.alignment = { horizontal: 'center', vertical: 'middle' }
  ws1.getRow(1).height = 36

  ws1.mergeCells('A2:B2')
  const t2 = ws1.getCell('A2')
  t2.value = `Período: ${data.weekStartFormatted} a ${data.weekEndFormatted}`
  t2.font  = { italic: true, size: 11, color: { argb: `FF${BLUE_MID}` } }
  t2.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${BLUE_LIGHT}` } }
  t2.alignment = { horizontal: 'center' }
  ws1.getRow(2).height = 22

  ws1.addRow([])

  const hdr1 = ws1.addRow(['Indicador — Semana', 'Valor'])
  hdr1.height = 22
  styleHeader(hdr1, BLUE_DARK)

  const metrics: [string, string | number, string][] = [
    ['🏢 Empresas analisadas',            data.totalCompanies, ''],
    ['📦 Documentos entregues na semana',  data.totalSentWeek,  BLUE_MID],
    ['✅ Visualizados na semana',           data.totalViewed,    GREEN],
    ['⏳ Aguardando visualização',          data.totalPending,   data.totalPending > 0 ? RED : GREEN],
  ]
  metrics.forEach(([l, v, c], i) => addMetricRow(ws1, l, v, i, c || undefined))

  const totalWeek = data.totalViewed + data.totalPending
  if (totalWeek > 0) {
    const pct = Math.round((data.totalViewed / totalWeek) * 100)
    addMetricRow(ws1, '📊 Taxa de visualização (semana)', `${pct}%`, metrics.length,
      pct >= 80 ? GREEN : AMBER)
  }

  ws1.addRow([])

  // Por departamento (semana)
  if (Object.keys(data.weekByDept).length > 0) {
    const dHdr = ws1.addRow(['📌 Por Departamento — Semana', 'Viz.', 'Pend.', 'Total'])
    dHdr.height = 22
    styleHeader(dHdr, BLUE_MID)
    ws1.getColumn(3).width = 10
    ws1.getColumn(4).width = 10

    Object.entries(data.weekByDept)
      .sort((a, b) => b[1].total - a[1].total)
      .forEach(([dept, v], i) => {
        const row = ws1.addRow([`  ${dept}`, v.viewed, v.pending, v.total])
        row.height = 18
        styleDataRow(row, i % 2 === 0)
        ;[2, 3, 4].forEach(c => { row.getCell(c).alignment = { horizontal: 'center' } })
      })
  }

  // ── Sheet 2: Documentos Visualizados (semana) ─────────────────────────────

  addDocSheet(wb, 'Documentos Visualizados', [
    { header: '#',                    key: 'idx',          width: 6 },
    { header: 'Empresa',              key: 'companyName',  width: 38 },
    { header: 'CNPJ',                 key: 'companyCNPJ',  width: 20 },
    { header: 'Departamento',         key: 'department',   width: 18 },
    { header: 'Documento',            key: 'documentName', width: 36 },
    { header: 'Data de Entrega',      key: 'deliveryDate', width: 17 },
    { header: 'Data de Visualização', key: 'viewedAt',     width: 22 },
    { header: 'Tempo p/ Visualizar',  key: 'viewTimeStr',  width: 20 },
  ], data.viewedDocs.map((d, i) => ({
    ...d,
    idx:         String(i + 1),
    viewTimeStr: fmtMinutes(d.viewMinutes),
  })))

  // ── Sheet 3: Documentos Pendentes (semana) ────────────────────────────────

  addDocSheet(wb, 'Documentos Pendentes', [
    { header: '#',            key: 'idx',          width: 6 },
    { header: 'Empresa',      key: 'companyName',  width: 38 },
    { header: 'CNPJ',         key: 'companyCNPJ',  width: 20 },
    { header: 'Departamento', key: 'department',   width: 18 },
    { header: 'Documento',    key: 'documentName', width: 36 },
    { header: 'Data de Entrega', key: 'deliveryDate', width: 17 },
    { header: 'Prazo',        key: 'dueDate',      width: 15 },
  ], data.pendingDocs.map((d, i) => ({ ...d, idx: String(i + 1) })))

  // ── Sheet 4: Entregues na Semana ──────────────────────────────────────────

  addDocSheet(wb, 'Entregues na Semana', [
    { header: '#',            key: 'idx',          width: 6 },
    { header: 'Empresa',      key: 'companyName',  width: 38 },
    { header: 'CNPJ',         key: 'companyCNPJ',  width: 20 },
    { header: 'Departamento', key: 'department',   width: 18 },
    { header: 'Documento',    key: 'documentName', width: 36 },
    { header: 'Data de Entrega', key: 'deliveryDate', width: 17 },
    { header: 'Status',       key: 'statusLabel',  width: 18 },
  ], data.weekDocs.map((d, i) => ({
    ...d,
    idx:         String(i + 1),
    statusLabel: d.isViewed ? 'Visualizado' : 'Aguardando',
  })))

  // ── Sheet 5: Resumo por Empresa (semana) ──────────────────────────────────

  addCompanyWeeklySheet(wb, data.weekByCompany, data.weekStartFormatted, data.weekEndFormatted)
}

function addCompanyWeeklySheet(
  wb: ExcelJS.Workbook,
  companies: CompanyWeeklyStats[],
  weekStart: string,
  weekEnd: string,
) {
  const ws = wb.addWorksheet('Resumo por Empresa')

  addSheetTitle(ws, 8,
    `Resumo por Empresa — Semana ${weekStart} a ${weekEnd}`,
    `${companies.length} empresa${companies.length !== 1 ? 's' : ''} com documentos na semana`,
  )

  ws.columns = [
    { key: 'idx',          width: 6 },
    { key: 'companyName',  width: 38 },
    { key: 'companyCNPJ',  width: 20 },
    { key: 'totalInWeek',  width: 10 },
    { key: 'totalViewed',  width: 10 },
    { key: 'totalPending', width: 10 },
    { key: 'avgView',      width: 22 },
    { key: 'slowestDoc',   width: 30 },
  ]

  const hdr = ws.addRow(['#', 'Empresa', 'CNPJ', 'Total', 'Viz.', 'Pend.', 'Tempo Médio (viz.)', 'Documento mais lento'])
  hdr.height = 22
  styleHeader(hdr, BLUE_DARK)

  companies.forEach((c, i) => {
    const row = ws.addRow([
      i + 1,
      c.companyName,
      c.companyCNPJ,
      c.totalInWeek,
      c.totalViewed,
      c.totalPending,
      fmtMinutes(c.avgViewMinutes),
      c.slowestDoc ?? '—',
    ])
    row.height = 18
    styleDataRow(row, i % 2 === 0)
    ;[4, 5, 6].forEach(col => { row.getCell(col).alignment = { horizontal: 'center' } })
    if (c.totalPending > 0) {
      row.getCell(6).font = { color: { argb: `FF${RED}` }, bold: true }
    }
    if (c.avgViewMinutes !== null && c.avgViewMinutes > 480) {
      row.getCell(7).font = { color: { argb: `FF${AMBER}` } }
    }
  })

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 3 }]
}

// ---------------------------------------------------------------------------
// Aba "Solicitações" (somente relatório diário, quando o bloco foi coletado)
// ---------------------------------------------------------------------------

function addSolicitacoesSheet(wb: ExcelJS.Workbook, data: ReportData) {
  const s = data.solicitacoes
  if (!s) return

  const ws = wb.addWorksheet('Solicitações')
  ws.columns = [{ key: 'label', width: 38 }, { key: 'value', width: 22 }]
  addSheetTitle(ws, 2, `Solicitações — ${data.targetDateFormatted}`)

  const hdr = ws.addRow(['Resumo do dia', 'Quantidade'])
  hdr.height = 22
  styleHeader(hdr, BLUE_DARK)
  addMetricRow(ws, 'Abertas hoje',     s.abertas_hoje,     0)
  addMetricRow(ws, 'Finalizadas hoje', s.finalizadas_hoje, 1)

  ws.addRow([])
  const hdr2 = ws.addRow(['Finalizadas por colaborador', 'Quantidade'])
  hdr2.height = 22
  styleHeader(hdr2, BLUE_DARK)
  s.por_colaborador.forEach((c, i) => addMetricRow(ws, c.nome, c.total, i))
  if (s.nao_mapeadas > 0) addMetricRow(ws, 'Não mapeadas', s.nao_mapeadas, s.por_colaborador.length)
  if (s.por_colaborador.length === 0 && s.nao_mapeadas === 0) {
    const r = ws.addRow(['Nenhuma solicitação finalizada hoje', ''])
    styleDataRow(r, true)
  }
}

// ---------------------------------------------------------------------------
// Entry point — despacha para o formato correto
// ---------------------------------------------------------------------------

export async function generateExcel(data: ReportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator  = 'Dashboard Acessórias'
  wb.created  = new Date()
  wb.modified = new Date()

  if (data.type === 'daily') {
    generateDailyExcel(wb, data)
    addSolicitacoesSheet(wb, data)   // aba nova, ao final — as existentes não mudam
  } else {
    generateWeeklyExcel(wb, data)
  }

  const raw = await wb.xlsx.writeBuffer()
  return Buffer.from(raw)
}
