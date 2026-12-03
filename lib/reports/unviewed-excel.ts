/**
 * Geração do Excel de Não Visualizados com ExcelJS.
 *
 * Reproduz o formato do gerar_relatorio_v3.py:
 *   Aba 1 — Índice (resumo por colaborador + ranking por empresa)
 *   Abas 2..N — Uma por colaborador (blocos por empresa + mensagem pronta)
 *
 * Server-side only.
 */

import ExcelJS from 'exceljs'
import type { UnviewedReportData, ColaboradorGroup, CompanyPriority, UnviewedDoc } from './unviewed-generator'

// ---------------------------------------------------------------------------
// Paleta — espelho do gerar_relatorio_v3.py
// ---------------------------------------------------------------------------

const TITULO_BG   = '1F4E78'  // azul escuro
const TITULO_FG   = 'FFFFFF'
const HEADER_BG   = '2E75B6'  // azul médio
const HEADER_FG   = 'FFFFFF'
const EMPRESA_BG  = 'DDEBF7'  // azul claro
const EMPRESA_FG  = '1F4E78'
const MSG_BG      = 'FFF9D6'  // amarelo claro
const MSG_BORDER  = 'BF8F00'
const URGENTE_BG  = 'FCE4D6'  // vermelho claro
const URGENTE_FG  = 'C00000'
const LINHA_PAR   = 'F8FAFC'
const BORDA_COLOR = 'BFBFBF'

const FONTE = 'Calibri'

// ---------------------------------------------------------------------------
// Helpers de estilo
// ---------------------------------------------------------------------------

function border(): Partial<ExcelJS.Borders> {
  const thin: ExcelJS.BorderStyle = 'thin'
  const s = { style: thin, color: { argb: `FF${BORDA_COLOR}` } }
  return { left: s, right: s, top: s, bottom: s }
}

function fill(hex: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${hex}` } }
}

function font(opts: { bold?: boolean; italic?: boolean; size?: number; color?: string; name?: string }): Partial<ExcelJS.Font> {
  return {
    name:  opts.name  ?? FONTE,
    size:  opts.size  ?? 11,
    bold:  opts.bold  ?? false,
    italic: opts.italic ?? false,
    color: { argb: `FF${opts.color ?? '000000'}` },
  }
}

function centerAlign(wrap = false): Partial<ExcelJS.Alignment> {
  return { horizontal: 'center', vertical: 'middle', wrapText: wrap }
}

function leftAlign(wrap = false): Partial<ExcelJS.Alignment> {
  return { horizontal: 'left', vertical: 'middle', wrapText: wrap }
}

function setWidths(ws: ExcelJS.Worksheet, widths: Record<string, number>) {
  for (const [col, w] of Object.entries(widths)) {
    ws.getColumn(col).width = w
  }
}

function nomePrimeiroSeguro(nome: string): string {
  const parts = nome.trim().split(/\s+/)
  // Remove sufixos de empresa (LTDA, EIRELI, ME, SA, etc.) do início
  return parts[0] ?? nome
}

function nomeAbaSafe(nome: string): string {
  return nome.replace(/[\\/?*[\]:]/g, '-').slice(0, 31).trim() || 'Sem nome'
}

// ---------------------------------------------------------------------------
// Mensagem pronta (espelho de montar_mensagem())
// ---------------------------------------------------------------------------

function montarMensagem(docs: UnviewedDoc[]): string {
  const vistos = new Set<string>()
  const pares: { doc: string; data: string }[] = []

  for (const d of docs) {
    const chave = d.documentName.toLowerCase().trim()
    if (!chave || vistos.has(chave)) continue
    vistos.add(chave)
    pares.push({ doc: d.documentName.trim(), data: d.deliveryDate })
  }

  const bullets = pares
    .map(({ doc, data }) =>
      data && data !== '—'
        ? `• ${doc} - Enviado na data ${data}`
        : `• ${doc}`,
    )
    .join('\n')

  return (
    'Olá! Tudo bem?\n' +
    'Identificamos em nosso sistema que alguns documentos enviados ' +
    'pelo aplicativo ainda constam como não visualizados:\n' +
    bullets + '\n' +
    'Quando tiver um momento, pedimos a gentileza de verificar no ' +
    'calendário do aplicativo ou no e-mail nas datas destacadas.\n' +
    'Ficamos à disposição caso precise de qualquer apoio ou esclarecimento.'
  )
}

// ---------------------------------------------------------------------------
// Aba Índice
// ---------------------------------------------------------------------------

function criarAbaIndice(
  wb: ExcelJS.Workbook,
  colaboradores: ColaboradorGroup[],
  prioridade: CompanyPriority[],
  geradoEm: string,
) {
  const ws = wb.addWorksheet('Índice')
  setWidths(ws, { A: 32, B: 22, C: 14, D: 20, E: 22 })

  // ── Título ──────────────────────────────────────────────────────────────
  ws.mergeCells('A1:E1')
  const t = ws.getCell('A1')
  t.value     = 'RELATÓRIO DE DOCUMENTOS NÃO VISUALIZADOS'
  t.font      = font({ bold: true, size: 18, color: TITULO_FG })
  t.fill      = fill(TITULO_BG)
  t.alignment = centerAlign()
  ws.getRow(1).height = 36

  ws.mergeCells('A2:E2')
  const sub = ws.getCell('A2')
  sub.value     = `Gerado em ${geradoEm}`
  sub.font      = font({ italic: true, size: 11, color: TITULO_BG })
  sub.alignment = centerAlign()
  ws.getRow(2).height = 20

  // ── Bloco 1: por colaborador ─────────────────────────────────────────────
  ws.mergeCells('A4:E4')
  const b1 = ws.getCell('A4')
  b1.value = 'POR COLABORADOR'
  b1.font  = font({ bold: true, size: 12, color: TITULO_BG })

  const hdrColab = ws.getRow(5)
  const hdrColabVals = ['Colaborador', 'Setor', 'Empresas', 'Documentos', 'Menor Prazo (dias)']
  hdrColabVals.forEach((v, i) => {
    const c = hdrColab.getCell(i + 1)
    c.value     = v
    c.font      = font({ bold: true, color: HEADER_FG })
    c.fill      = fill(HEADER_BG)
    c.alignment = centerAlign()
    c.border    = border()
  })
  hdrColab.height = 22

  let linha = 6
  for (const colab of colaboradores) {
    const urgente = colab.minDaysUntilDue !== null && colab.minDaysUntilDue <= 0
    const row = ws.getRow(linha)
    row.height = 20

    const cells: [number, string | number][] = [
      [1, colab.name],
      [2, colab.sectorCanon ? colab.sectorCanon.charAt(0).toUpperCase() + colab.sectorCanon.slice(1) : ''],
      [3, colab.companies.length],
      [4, colab.docs.length],
      [5, colab.minDaysUntilDue ?? ''],
    ]
    for (const [col, val] of cells) {
      const c = row.getCell(col)
      c.value     = val
      c.border    = border()
      c.alignment = col === 1 ? leftAlign() : centerAlign()
      if (urgente) {
        c.fill = fill(URGENTE_BG)
        c.font = font({ bold: true, color: URGENTE_FG })
      }
    }
    linha++
  }

  // ── Bloco 2: por empresa (prioridade) ────────────────────────────────────
  linha += 2
  ws.mergeCells(linha, 1, linha, 5)
  const b2 = ws.getCell(linha, 1)
  b2.value = 'POR EMPRESA (PRIORIDADE)'
  b2.font  = font({ bold: true, size: 12, color: TITULO_BG })
  linha++

  const hdrEmp = ws.getRow(linha)
  hdrEmp.height = 22
  ;['#', 'Empresa', 'Total Docs', 'Menor Prazo (dias)', ''].forEach((v, i) => {
    if (!v) return
    const c = hdrEmp.getCell(i + 1)
    c.value     = v
    c.font      = font({ bold: true, color: HEADER_FG })
    c.fill      = fill(HEADER_BG)
    c.alignment = centerAlign()
    c.border    = border()
  })
  linha++

  for (const emp of prioridade) {
    const urgente = emp.minDaysUntilDue !== null && emp.minDaysUntilDue <= 0
    const row = ws.getRow(linha)
    row.height = 18

    const cells: [number, string | number][] = [
      [1, emp.ordem],
      [2, emp.companyName],
      [3, emp.totalDocs],
      [4, emp.minDaysUntilDue ?? ''],
    ]
    for (const [col, val] of cells) {
      const c = row.getCell(col)
      c.value     = val
      c.border    = border()
      c.alignment = col === 2 ? leftAlign() : centerAlign()
      if (urgente) {
        c.fill = fill(URGENTE_BG)
        c.font = font({ bold: true, color: URGENTE_FG })
      }
    }
    linha++
  }

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 5 }]
  ws.properties.showGridLines = false
}

// ---------------------------------------------------------------------------
// Aba de colaborador
// ---------------------------------------------------------------------------

function criarAbaColaborador(wb: ExcelJS.Workbook, colab: ColaboradorGroup) {
  const nomeAba = nomeAbaSafe(colab.name)
  const ws      = wb.addWorksheet(nomeAba)
  setWidths(ws, { A: 55, B: 14, C: 14, D: 16 })

  const setor = colab.sectorCanon
    ? colab.sectorCanon.charAt(0).toUpperCase() + colab.sectorCanon.slice(1)
    : ''

  // ── Título ──────────────────────────────────────────────────────────────
  ws.mergeCells('A1:D1')
  const t = ws.getCell('A1')
  t.value     = 'DOCUMENTOS NÃO VISUALIZADOS'
  t.font      = font({ bold: true, size: 18, color: TITULO_FG })
  t.fill      = fill(TITULO_BG)
  t.alignment = centerAlign()
  ws.getRow(1).height = 30

  ws.mergeCells('A2:D2')
  const sub = ws.getCell('A2')
  sub.value = `${colab.name}  ·  Setor: ${setor}  ·  ${colab.companies.length} empresa(s)  ·  ${colab.docs.length} documento(s)`
  sub.font      = font({ italic: true, size: 11, color: TITULO_BG })
  sub.alignment = centerAlign()
  ws.getRow(2).height = 20

  // ── Empresas (ordenadas pelo menor prazo) ────────────────────────────────
  // Agrupa docs por empresa
  const empMap = new Map<string, UnviewedDoc[]>()
  for (const doc of colab.docs) {
    if (!empMap.has(doc.companyName)) empMap.set(doc.companyName, [])
    empMap.get(doc.companyName)!.push(doc)
  }

  // Ordena empresas pelo menor prazo (mais urgente primeiro)
  const empresasOrdenadas = [...empMap.entries()]
    .map(([name, docs]) => {
      const minDays = docs.reduce<number | null>((acc, d) => {
        if (d.daysUntilDue === null) return acc
        return acc === null ? d.daysUntilDue : Math.min(acc, d.daysUntilDue)
      }, null)
      return { name, docs: docs.sort((a, b) => (a.daysUntilDue ?? 9999) - (b.daysUntilDue ?? 9999)), minDays }
    })
    .sort((a, b) => (a.minDays ?? 9999) - (b.minDays ?? 9999))

  let linha = 4

  for (const { name: empName, docs: empDocs } of empresasOrdenadas) {
    // ── Header da empresa ─────────────────────────────────────────────────
    ws.mergeCells(linha, 1, linha, 4)
    const empCell = ws.getCell(linha, 1)
    empCell.value     = `  ${empName}`
    empCell.font      = font({ bold: true, size: 13, color: EMPRESA_FG })
    empCell.fill      = fill(EMPRESA_BG)
    empCell.alignment = leftAlign()
    ws.getRow(linha).height = 24
    linha++

    // ── Cabeçalhos das colunas ────────────────────────────────────────────
    const hdrRow = ws.getRow(linha)
    hdrRow.height = 22
    ;['Documento', 'Data Entrega', 'Prazo Legal', 'Dias até Prazo'].forEach((v, i) => {
      const c = hdrRow.getCell(i + 1)
      c.value     = v
      c.font      = font({ bold: true, color: HEADER_FG })
      c.fill      = fill(HEADER_BG)
      c.alignment = centerAlign()
      c.border    = border()
    })
    linha++

    // ── Linhas de documentos ──────────────────────────────────────────────
    for (let i = 0; i < empDocs.length; i++) {
      const doc     = empDocs[i]
      const urgente = doc.daysUntilDue !== null && doc.daysUntilDue <= 0
      const par     = i % 2 === 1

      const row = ws.getRow(linha)
      row.height = 18

      const values: [number, string | number, Partial<ExcelJS.Alignment>][] = [
        [1, doc.documentName,    leftAlign(true)],
        [2, doc.deliveryDate,    centerAlign()],
        [3, doc.dueDate,         centerAlign()],
        [4, doc.daysUntilDue ?? '', centerAlign()],
      ]

      for (const [col, val, align] of values) {
        const c = row.getCell(col)
        c.value     = val
        c.alignment = align
        c.border    = border()
        if (urgente) {
          c.fill = fill(URGENTE_BG)
          c.font = font({ bold: true, color: URGENTE_FG })
        } else if (par) {
          c.fill = fill(LINHA_PAR)
        }
      }
      linha++
    }

    // ── Mensagem pronta ────────────────────────────────────────────────────
    const msg = montarMensagem(empDocs)
    ws.mergeCells(linha, 1, linha, 4)
    const msgCell = ws.getCell(linha, 1)
    msgCell.value     = msg
    msgCell.font      = { name: 'Consolas', size: 11, color: { argb: 'FF000000' } }
    msgCell.fill      = fill(MSG_BG)
    msgCell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true }
    msgCell.border    = {
      left:   { style: 'medium', color: { argb: `FF${MSG_BORDER}` } },
      right:  { style: 'medium', color: { argb: `FF${MSG_BORDER}` } },
      top:    { style: 'medium', color: { argb: `FF${MSG_BORDER}` } },
      bottom: { style: 'medium', color: { argb: `FF${MSG_BORDER}` } },
    }

    // Altura proporcional ao conteúdo
    const charsPerLine = 95
    let linhasVisuais  = 0
    for (const parte of msg.split('\n')) {
      linhasVisuais += parte.length === 0 ? 1 : Math.ceil(parte.length / charsPerLine)
    }
    ws.getRow(linha).height = Math.max(linhasVisuais * 16 + 10, 95)
    linha += 2  // espaço entre empresas
  }

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 3 }]
  ws.properties.showGridLines = false
  ws.pageSetup.fitToWidth  = 1
  ws.pageSetup.fitToHeight = 0
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function generateUnviewedExcel(data: UnviewedReportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator  = 'Dashboard Acessórias'
  wb.created  = new Date()
  wb.modified = new Date()

  // Formata data de geração
  const dt = new Date(data.generatedAt)
  const geradoEm = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`

  criarAbaIndice(wb, data.colaboradores, data.companyPriority, geradoEm)

  for (const colab of data.colaboradores) {
    if (colab.docs.length > 0) criarAbaColaborador(wb, colab)
  }

  const raw = await wb.xlsx.writeBuffer()
  return Buffer.from(raw)
}
