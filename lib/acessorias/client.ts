/**
 * Cliente direto da API REST do Acessórias — server-side only.
 *
 * Variável de ambiente:
 *   ACESSORIAS_API_TOKEN — Bearer token da API (nunca exposto ao frontend)
 *
 * Base URL confirmada: https://app.acessorias.com
 *   GET /api/companies/ListAll/?Pagina={N}
 *   GET /api/deliveries/{CNPJ}/?DtInitial=YYYY-MM-DD&DtFinal=YYYY-MM-DD&situation=delivered&config&Pagina={N}
 *
 * CNPJ com máscara (08.465.033/0001-19) vai literalmente no path — a barra
 * é tratada pelo servidor Acessórias como separador de segmento de URL.
 */

const API_BASE  = 'https://app.acessorias.com'
const API_TOKEN = process.env.ACESSORIAS_API_TOKEN ?? ''

// ---------------------------------------------------------------------------
// Tipos exportados
// ---------------------------------------------------------------------------

export interface AcessoriasCompany {
  ID: string
  Identificador: string   // CNPJ ou CPF com máscara
  Razao: string
  Fantasia: string
  Status: 'Ativa' | 'Inativa'
  ClienteDesde: string
  ClienteAte: string
  DataDoCadastro: string
}

export interface AcessoriasDelivery {
  EntId?: string          // pode estar aqui ou em Config.EntID
  EntNome?: string        // nome da obrigação (alt. de Nome)
  Nome: string
  EntCompetencia: string
  EntDtPrazo: string
  EntDtAtraso: string
  // "YYYY-MM-DD" | "YYYY-MM-DDTHH:MM:SS" | "0000-00-00" → usar .slice(0,10) para comparar
  EntDtEntrega: string
  EntStatus?: string      // "Ent. PzTéc" | "Ent. antecipada" | "Ent. c/ atraso" | "OK" | etc.
  EntMulta: string
  Status: string
  EntGuiaLida: string     // contém "ainda" → não lido (case-insensitive)
  EntLastDH: string       // data/hora da última visualização
  EntDtFinalizacao: string // data/hora REAL do envio ("YYYY-MM-DD HH:MM:SS") — usar para tempo de visualização, nunca EntDtEntrega (só tem data)
  RespEntrega: string
  dpto?: string           // departamento como campo top-level (alternativo a Config.DptoNome)
  Config: {
    EntID: string
    Tipo: string
    ID: string
    DptoID: string
    DptoNome: string      // departamento: Fiscal, Pessoal, Contábil, etc.
    CriadorID: string | null
    RespPrazo: string
    RespPrazoID: string
    RespEntrega: string
    RespEntregaID: string
  }
}

export interface AcessoriasRequestListItem {
  SolID: string
  SolTipo: string
  SolAssunto: string
  SolPrioridade: string
  SolTipoUsuario: string
  SolUsuario: string
  SolUsuarioID: string
  SolStatus: string
  SolEncerrada: string
  SolAvaliacao: string
  SolJust: string
  SolDHAbertura: string          // "DD/MM/YYYY HH:MM:SS"
  SolDTPrazo: string
  SolDHUAt: string                // "DD/MM/YYYY HH:MM:SS"
  SolDHFinalizacao: string        // "DD/MM/YYYY HH:MM:SS"
  SolUsuarioFinalizador: string
  SolUsuarioFinalizadorID: string
  SolOfficeResp: string[]         // colaborador(es) do escritório responsáveis
  SolOfficeRespID: string[]
  SolEmpResp: string[]            // responsável(is) do lado do cliente
  SolEmpRespID: string[]
  DptoID: string
  DptoNome: string
  EmpID: string
  EmpNome: string
  EmpCNPJ: string
}

export interface AcessoriasRequestComment {
  CmtUsuario: string
  CmtDH:      string
  CmtTipo:    string
  CmtText:    string
  CmtAnx:     unknown[]
}

export interface AcessoriasRequestDetail extends AcessoriasRequestListItem {
  SolInteracoes: AcessoriasRequestComment[][]
}

interface CompanyDeliveriesResponse {
  ID: string
  Identificador: string
  Razao: string
  Fantasia: string
  Entregas: AcessoriasDelivery[]
  // Campos de paginação (presença opcional — dependendo da versão da API)
  Pagina?: number
  TotalPaginas?: number
  TotalRegistros?: number
  pagina?: number
  totalPaginas?: number
  totalRegistros?: number
  page?: number
  totalPages?: number
  total?: number
  hasMore?: boolean
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// Helper HTTP — com retry interno para 429 e corpo vazio
// ---------------------------------------------------------------------------

async function apiGet<T>(path: string, timeoutMs = 20_000): Promise<T | null> {
  if (!API_TOKEN) {
    console.warn('[Acessórias] ACESSORIAS_API_TOKEN não configurado')
    return null
  }

  const MAX_INTERNAL_RETRIES = 3
  const url = `${API_BASE}${path}`
  const shortPath = path.split('?')[0]

  for (let attempt = 1; attempt <= MAX_INTERNAL_RETRIES; attempt++) {
    let res: Response
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${API_TOKEN}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (attempt < MAX_INTERNAL_RETRIES) {
        console.warn(`[Acessórias] ${shortPath} tentativa ${attempt} — rede: ${msg}, aguardando 2s…`)
        await sleep(2_000)
        continue
      }
      console.error(`[Acessórias] ${shortPath} falhou após ${MAX_INTERNAL_RETRIES} tentativas: ${msg}`)
      return null
    }

    // Rate limit — aguarda e retenta
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('Retry-After') ?? '0') || 0
      const waitMs = retryAfter > 0 ? retryAfter * 1000 : 3_000 * attempt
      if (attempt < MAX_INTERNAL_RETRIES) {
        console.warn(`[Acessórias] ${shortPath} 429 (tentativa ${attempt}), aguardando ${waitMs}ms…`)
        await sleep(waitMs)
        continue
      }
      console.error(`[Acessórias] ${shortPath} 429 persistente após ${MAX_INTERNAL_RETRIES} tentativas`)
      throw new Error(`HTTP 429 após ${MAX_INTERNAL_RETRIES} tentativas: ${shortPath}`)
    }

    if (!res.ok) {
      if (attempt < MAX_INTERNAL_RETRIES) {
        console.warn(`[Acessórias] ${shortPath} HTTP ${res.status} (tentativa ${attempt}), aguardando 1s…`)
        await sleep(1_000)
        continue
      }
      console.error(`[Acessórias] ${shortPath} → HTTP ${res.status}`)
      return null
    }

    // Lê como texto para detectar corpo vazio antes de JSON.parse
    const text = await res.text()
    if (!text || text.trim() === '') {
      if (attempt < MAX_INTERNAL_RETRIES) {
        console.warn(`[Acessórias] ${shortPath} corpo vazio (tentativa ${attempt}), aguardando 2s…`)
        await sleep(2_000)
        continue
      }
      console.warn(`[Acessórias] ${shortPath} corpo vazio persistente — sem dados`)
      return null
    }

    try {
      return JSON.parse(text) as T
    } catch {
      if (attempt < MAX_INTERNAL_RETRIES) {
        console.warn(`[Acessórias] ${shortPath} JSON inválido (tentativa ${attempt}), aguardando 2s…`)
        await sleep(2_000)
        continue
      }
      console.error(`[Acessórias] ${shortPath} JSON inválido persistente (${text.length} chars)`)
      return null
    }
  }

  return null
}

// ---------------------------------------------------------------------------
// Empresas — paginação até retornar array vazio
// ---------------------------------------------------------------------------

export async function fetchAllCompanies(): Promise<AcessoriasCompany[]> {
  const all: AcessoriasCompany[] = []
  let page = 1

  while (true) {
    const data = await apiGet<AcessoriasCompany[]>(`/api/companies/ListAll/?Pagina=${page}`)

    if (!data) {
      console.warn(`[Acessórias] empresas página ${page} retornou null — parando paginação`)
      break
    }
    if (data.length === 0) {
      console.log(`[Acessórias] empresas página ${page} vazia — fim da paginação`)
      break
    }

    const ativas = data.filter(c => c.Status === 'Ativa')
    all.push(...ativas)
    const cnpjs = ativas.map(c => c.Identificador).join(', ')
    console.log(`[Acessórias] empresas pág. ${page}: ${data.length} registros, ${ativas.length} Ativas | total acumulado: ${all.length} | CNPJs: ${cnpjs}`)

    if (data.length < 20) break
    page++
  }

  console.log(`[Acessórias] empresas — total final: ${all.length}`)
  return all
}

// ---------------------------------------------------------------------------
// Entregas de uma empresa — CNPJ com máscara no path da URL
// Suporta paginação caso a API retorne campo de páginas
//
// Fetch dedicado (não usa o `apiGet` genérico) — respeita Retry-After em
// 429 ou usa backoff 1s/2s/4s quando o cabeçalho não vier, com no máximo 3
// tentativas por requisição. Nunca lança para rate-limit; devolve `null`
// quando as tentativas se esgotam, e é o chamador (fetchDeliveries) quem
// decide o que fazer (nunca descartar silenciosamente — ver route.ts).
// ---------------------------------------------------------------------------

let _entregasRequestCount = 0
let _entregas429Count = 0

/** Zera os contadores de instrumentação da varredura de entregas (chamado no início de cada ciclo). */
export function resetEntregasCounters(): void {
  _entregasRequestCount = 0
  _entregas429Count = 0
}

/** Total de requisições HTTP e de respostas 429 desde o último reset. */
export function getEntregasCounters(): { requests: number; rateLimited: number } {
  return { requests: _entregasRequestCount, rateLimited: _entregas429Count }
}

const ENTREGAS_MAX_ATTEMPTS = 3

/**
 * Resultado tri-estado do fetch de uma página de entregas:
 *   - 'ok'    → resposta válida.
 *   - 'empty' → corpo vazio ou JSON inválido persistente, SEM 429/rede/HTTP
 *               envolvidos — a própria API responde assim para empresas
 *               sem dados no período. NÃO é erro: mesmo comportamento de
 *               sempre (encerra a paginação silenciosamente).
 *   - 'error' → 429, rede ou HTTP persistente — falha real. Quem decide o
 *               que fazer com uma empresa que falhou é o chamador (nunca
 *               descartar silenciosamente — ver route.ts).
 */
type EntregasFetchResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'empty' }
  | { status: 'error' }

async function apiGetEntregas<T>(path: string, timeoutMs = 20_000): Promise<EntregasFetchResult<T>> {
  if (!API_TOKEN) {
    console.warn('[Acessórias] ACESSORIAS_API_TOKEN não configurado')
    return { status: 'error' }
  }

  const url = `${API_BASE}${path}`
  const shortPath = path.split('?')[0]

  for (let attempt = 1; attempt <= ENTREGAS_MAX_ATTEMPTS; attempt++) {
    let res: Response
    _entregasRequestCount++
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${API_TOKEN}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (attempt < ENTREGAS_MAX_ATTEMPTS) {
        const waitMs = 1_000 * 2 ** (attempt - 1) // 1s, 2s
        console.warn(`[Acessórias] ${shortPath} tentativa ${attempt}/${ENTREGAS_MAX_ATTEMPTS} — rede: ${msg}, aguardando ${waitMs}ms…`)
        await sleep(waitMs)
        continue
      }
      console.error(`[Acessórias] ${shortPath} falhou após ${ENTREGAS_MAX_ATTEMPTS} tentativas: ${msg}`)
      return { status: 'error' }
    }

    if (res.status === 429) {
      _entregas429Count++
      const retryAfter = Number(res.headers.get('Retry-After') ?? '0') || 0
      const waitMs = retryAfter > 0 ? retryAfter * 1000 : 1_000 * 2 ** (attempt - 1) // Retry-After, ou 1s/2s/4s
      if (attempt < ENTREGAS_MAX_ATTEMPTS) {
        console.warn(`[Acessórias] ${shortPath} 429 (tentativa ${attempt}/${ENTREGAS_MAX_ATTEMPTS}), aguardando ${waitMs}ms…`)
        await sleep(waitMs)
        continue
      }
      console.error(`[Acessórias] ${shortPath} 429 persistente após ${ENTREGAS_MAX_ATTEMPTS} tentativas`)
      return { status: 'error' }
    }

    if (!res.ok) {
      if (attempt < ENTREGAS_MAX_ATTEMPTS) {
        console.warn(`[Acessórias] ${shortPath} HTTP ${res.status} (tentativa ${attempt}/${ENTREGAS_MAX_ATTEMPTS}), aguardando 1s…`)
        await sleep(1_000)
        continue
      }
      console.error(`[Acessórias] ${shortPath} → HTTP ${res.status}`)
      return { status: 'error' }
    }

    const text = await res.text()
    if (!text || text.trim() === '') {
      if (attempt < ENTREGAS_MAX_ATTEMPTS) {
        console.warn(`[Acessórias] ${shortPath} corpo vazio (tentativa ${attempt}/${ENTREGAS_MAX_ATTEMPTS}), aguardando 1s…`)
        await sleep(1_000)
        continue
      }
      console.warn(`[Acessórias] ${shortPath} corpo vazio persistente — sem dados (não é erro de rede/429)`)
      return { status: 'empty' }
    }

    try {
      return { status: 'ok', data: JSON.parse(text) as T }
    } catch {
      if (attempt < ENTREGAS_MAX_ATTEMPTS) {
        console.warn(`[Acessórias] ${shortPath} JSON inválido (tentativa ${attempt}/${ENTREGAS_MAX_ATTEMPTS}), aguardando 1s…`)
        await sleep(1_000)
        continue
      }
      console.error(`[Acessórias] ${shortPath} JSON inválido persistente (${text.length} chars) — sem dados (não é erro de rede/429)`)
      return { status: 'empty' }
    }
  }

  return { status: 'error' }
}

/**
 * Busca todas as entregas de uma empresa, paginando com segurança:
 *   - uma página vazia não encerra a varredura por si só — confirma com a
 *     página seguinte antes de considerar o fim real dos dados;
 *   - registros são deduplicados por id de entrega (Config.EntID ou EntId),
 *     para o caso de páginas repetidas na confirmação;
 *   - se qualquer página falhar após esgotar as tentativas, LANÇA erro —
 *     nunca retorna resultado parcial (quem decide o que fazer com uma
 *     empresa que falhou é o chamador, nunca esta função).
 */
export async function fetchDeliveries(
  cnpj: string,
  dtInitial: string,
  dtFinal: string,
): Promise<AcessoriasDelivery[]> {
  const seenIds = new Set<string>()
  const allEntregas: AcessoriasDelivery[] = []
  let page = 1
  let alreadyConfirmedEmpty = false

  const addEntregas = (list: AcessoriasDelivery[]) => {
    for (const e of list) {
      const id = e.Config?.EntID ?? e.EntId ?? null
      if (id !== null) {
        if (seenIds.has(id)) continue
        seenIds.add(id)
      }
      allEntregas.push(e)
    }
  }

  while (true) {
    // O CNPJ (ex: "08.465.033/0001-19") vai literalmente no path.
    const result = await apiGetEntregas<CompanyDeliveriesResponse>(
      `/api/deliveries/${cnpj}/?DtInitial=${dtInitial}&DtFinal=${dtFinal}&situation=delivered&config&Pagina=${page}`,
    )

    if (result.status === 'error') {
      // Falha real (429/rede/HTTP persistente) — nunca decidir por esta
      // empresa; o chamador (route.ts) decide (nunca descartar silenciosamente).
      throw new Error(`entregas ${cnpj} página ${page} falhou após ${ENTREGAS_MAX_ATTEMPTS} tentativas`)
    }

    if (result.status === 'empty') {
      // Corpo vazio/JSON inválido sem envolver 429/rede/HTTP — é assim que a
      // API responde para empresas sem dados no período. Mesmo comportamento
      // de sempre: encerra a paginação sem erro.
      break
    }

    const data = result.data
    const entregas = data.Entregas ?? []

    if (entregas.length === 0) {
      if (!alreadyConfirmedEmpty) {
        // Página vazia é apenas SUSPEITA de fim — confirma com a próxima antes de encerrar.
        alreadyConfirmedEmpty = true
        page++
        continue
      }
      break
    }

    alreadyConfirmedEmpty = false
    addEntregas(entregas)

    if (page === 1) {
      // Log estrutura de paginação para diagnóstico
      const paginationFields = Object.fromEntries(
        Object.entries(data).filter(([k]) =>
          ['Pagina','TotalPaginas','TotalRegistros','pagina','totalPaginas','totalRegistros','page','totalPages','total','hasMore'].includes(k)
        )
      )
      if (Object.keys(paginationFields).length > 0) {
        console.log(`[Acessórias] deliveries ${cnpj} paginação detectada:`, JSON.stringify(paginationFields))
      }
    }

    // Verificar se há mais páginas (qualquer convenção de campo)
    const totalPages = data.TotalPaginas ?? data.totalPaginas ?? data.totalPages ?? 1
    const currentPage = data.Pagina ?? data.pagina ?? data.page ?? page
    const hasMore = data.hasMore === true

    if (hasMore || (totalPages > 1 && currentPage < totalPages)) {
      page++
      continue
    }

    // Sem paginação explícita: se retornou exatamente 50 ou 100, tenta próxima página
    // (heurística para APIs que não declaram paginação)
    if (entregas.length === 50 || entregas.length === 100 || entregas.length === 200) {
      page++
      continue
    }

    break
  }

  return allEntregas
}

// ---------------------------------------------------------------------------
// Solicitações — GET /api/requests/ListAll?Pagina={N}
//
// IMPORTANTE: testado manualmente contra a API real — nenhum filtro de query
// string (SolStatus, DtInitial/DtFinal, SolEmpresa, ordenação, em nenhuma
// variação de nome/formato) tem qualquer efeito no resultado. O único
// parâmetro que funciona é `Pagina`.
//
// A lista vem ordenada por SolDHUAt (última atualização) tratada como TEXTO
// no formato "DD/MM/AAAA HH:MM:SS", em ordem DECRESCENTE — ou seja, compara
// o dia do mês primeiro, depois o mês, depois o ano (comprovado por
// amostragem: o dia do mês do primeiro registro de cada página cai de forma
// monotônica ao longo de ~195 páginas). Isso significa que todos os
// registros atualizados numa mesma data formam um BLOCO CONTÍGUO de páginas
// — ver findPagesForDate() abaixo.
//
// Ritmo: a API tem limite de SALDO ACUMULADO, não de requisições/segundo.
// Paginação SERIAL (uma página por vez), 250ms de pausa — sem paralelismo.
// Em 429, respeita Retry-After (ou aguarda 5s) e retenta o MESMO ponto,
// nunca descarta a página.
// ---------------------------------------------------------------------------

const REQ_PAGE_SIZE     = 20
const REQ_SERIAL_DELAY  = 250

/**
 * Fetch de baixo nível dedicado às páginas de Solicitações — serial, nunca
 * descarta em caso de 429 (respeita Retry-After ou aguarda 5s e retenta
 * indefinidamente). Outras falhas (rede, HTTP, corpo vazio/inválido) têm um
 * teto de tentativas para não travar a varredura em caso de erro persistente
 * não relacionado a rate-limit.
 */
async function apiGetRequestsPage<T>(path: string): Promise<T | null> {
  if (!API_TOKEN) {
    console.warn('[Acessórias] ACESSORIAS_API_TOKEN não configurado')
    return null
  }

  const url = `${API_BASE}${path}`
  const shortPath = path.split('?')[0]
  let otherFailures = 0
  const MAX_OTHER_FAILURES = 5

  while (true) {
    let res: Response
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${API_TOKEN}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      })
    } catch (err) {
      otherFailures++
      const msg = err instanceof Error ? err.message : String(err)
      if (otherFailures > MAX_OTHER_FAILURES) {
        console.error(`[Acessórias] ${shortPath} falhou após ${MAX_OTHER_FAILURES} tentativas: ${msg}`)
        return null
      }
      console.warn(`[Acessórias] ${shortPath} rede: ${msg} — aguardando 2s…`)
      await sleep(2_000)
      continue
    }

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('Retry-After') ?? '0') || 0
      const waitMs = retryAfter > 0 ? retryAfter * 1000 : 5_000
      console.warn(`[Acessórias] ${shortPath} 429 — aguardando ${waitMs}ms e retentando o mesmo ponto (sem descartar)…`)
      await sleep(waitMs)
      continue
    }

    if (!res.ok) {
      otherFailures++
      if (otherFailures > MAX_OTHER_FAILURES) {
        console.error(`[Acessórias] ${shortPath} → HTTP ${res.status} persistente`)
        return null
      }
      console.warn(`[Acessórias] ${shortPath} HTTP ${res.status} — aguardando 1s…`)
      await sleep(1_000)
      continue
    }

    const text = await res.text()
    if (!text || text.trim() === '') {
      otherFailures++
      if (otherFailures > MAX_OTHER_FAILURES) {
        console.warn(`[Acessórias] ${shortPath} corpo vazio persistente — sem dados`)
        return null
      }
      await sleep(2_000)
      continue
    }

    try {
      return JSON.parse(text) as T
    } catch {
      otherFailures++
      if (otherFailures > MAX_OTHER_FAILURES) {
        console.error(`[Acessórias] ${shortPath} JSON inválido persistente (${text.length} chars)`)
        return null
      }
      await sleep(2_000)
      continue
    }
  }
}

export async function fetchRequestsPage(page: number): Promise<AcessoriasRequestListItem[] | null> {
  return apiGetRequestsPage<AcessoriasRequestListItem[]>(`/api/requests/ListAll?Pagina=${page}`)
}

/**
 * Varredura completa e serial de Solicitações, acumulada num Map indexado
 * por SolID (deduplicação). Encerra quando uma página retorna vazia (fim
 * real — em modo serial não há ambiguidade de fim, cada página é lida em
 * ordem). Também deixa a última página com dados em cache de módulo, para
 * que findPagesForDate() não precise redescobri-la.
 */
export async function fetchAllRequests(): Promise<AcessoriasRequestListItem[]> {
  const start = Date.now()
  const requestsMap = new Map<string, AcessoriasRequestListItem>()
  let duplicatesDiscarded = 0
  let page = 1
  let lastPageWithData = 0

  while (true) {
    const data = await fetchRequestsPage(page)

    if (data === null) {
      console.error(`[Acessórias] solicitações página ${page} falhou persistentemente — interrompendo varredura (dados podem ficar incompletos)`)
      break
    }
    if (data.length === 0) {
      break
    }

    lastPageWithData = page
    for (const item of data) {
      if (!item?.SolID) continue
      if (requestsMap.has(item.SolID)) duplicatesDiscarded++
      requestsMap.set(item.SolID, item)
    }

    if (page % 20 === 0) {
      console.log(`[Acessórias] solicitações — pág.${page}: acumulado ${requestsMap.size} únicos (${duplicatesDiscarded} duplicatas descartadas)`)
    }

    page++
    await sleep(REQ_SERIAL_DELAY)
  }

  if (lastPageWithData > 0) {
    _lastPageCache = lastPageWithData
  }

  const durationMs = Date.now() - start
  console.log(
    `[Acessórias] varredura completa de solicitações concluída em ${durationMs}ms: ` +
    `páginas lidas=${lastPageWithData} | duplicatas descartadas=${duplicatesDiscarded} | total único=${requestsMap.size}`,
  )

  return Array.from(requestsMap.values())
}

export async function fetchRequestDetail(solId: string): Promise<AcessoriasRequestDetail | null> {
  const data = await apiGet<AcessoriasRequestDetail[]>(`/api/requests/${solId}`)
  return data?.[0] ?? null
}

// ---------------------------------------------------------------------------
// Busca binária pelo bloco de páginas de uma data — ver comentário acima
// sobre a ordenação real da API (string "DD/MM/AAAA HH:MM:SS", decrescente).
// ---------------------------------------------------------------------------

/** Cache em memória da última página com dados — válido durante a execução do processo (evita redescoberta a cada chamada). */
let _lastPageCache: number | null = null

/**
 * Descobre a última página com dados dobrando o índice (1, 2, 4, 8…) até
 * encontrar uma página vazia, depois refina com busca binária entre o
 * último índice conhecido com dados e o primeiro conhecido vazio.
 * Resultado fica em cache de módulo (_lastPageCache).
 */
async function discoverLastPage(): Promise<number> {
  if (_lastPageCache !== null) return _lastPageCache

  const firstPage = await fetchRequestsPage(1)
  if (!firstPage || firstPage.length === 0) {
    _lastPageCache = 0
    return 0
  }

  let knownGood = 1
  let probe = 2
  await sleep(REQ_SERIAL_DELAY)
  let probeData = await fetchRequestsPage(probe)

  while (probeData !== null && probeData.length > 0) {
    knownGood = probe
    probe *= 2
    await sleep(REQ_SERIAL_DELAY)
    probeData = await fetchRequestsPage(probe)
  }

  let left = knownGood
  let right = probe
  while (right - left > 1) {
    const mid = Math.floor((left + right) / 2)
    await sleep(REQ_SERIAL_DELAY)
    const d = await fetchRequestsPage(mid)
    if (d !== null && d.length > 0) {
      left = mid
    } else {
      right = mid
    }
  }

  _lastPageCache = left
  console.log(`[Acessórias] última página de solicitações com dados: ${left}`)
  return left
}

/**
 * Lê uma página e informa se ela contém AO MENOS UM registro de `dataBR`.
 * Falha persistente (null) lança erro: nunca é tratada como "sem registros",
 * senão o bloco do dia seria recortado em silêncio.
 */
async function pageContainsDate(page: number, dataBR: string): Promise<boolean> {
  const data = await fetchRequestsPage(page)
  if (data === null) throw new Error(`página ${page} de solicitações falhou persistentemente ao localizar o bloco de ${dataBR}`)
  return data.some(r => (r?.SolDHUAt ?? '').slice(0, 10) === dataBR)
}

/**
 * Devolve TODAS as páginas que contêm ao menos um registro de `dataBR`
 * ("DD/MM/AAAA"), mesmo que seja um único registro no início ou no fim da
 * página (o bloco do dia normalmente começa e termina no MEIO de páginas).
 *
 * Passos:
 *   1. Busca binária por comparação de STRING sobre o SolDHUAt do primeiro
 *      registro de cada página sondada: acha a maior página P cujo primeiro
 *      registro é >= `dataBR` (a lista é decrescente). Registros de `dataBR`
 *      só podem estar em P, em páginas anteriores (cauda delas) ou em
 *      páginas seguintes (se P começar com a própria data).
 *   2. P precisa conter ao menos um registro da data; senão a data não existe
 *      na lista (devolve array vazio, sem erro).
 *   3. Expande para trás e para frente, página a página, enquanto a página
 *      contiver ao menos um registro da data. Para na primeira com zero.
 * Falha persistente de página lança erro (nunca devolve bloco parcial).
 */
export async function findPagesForDate(dataBR: string): Promise<number[]> {
  const lastPage = await discoverLastPage()
  if (lastPage < 1) return []

  let low = 1
  let high = lastPage
  let startPage = 0   // maior página com primeiro registro >= dataBR

  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    const data = await fetchRequestsPage(mid)
    if (data === null) throw new Error(`página ${mid} de solicitações falhou persistentemente ao localizar o bloco de ${dataBR}`)

    if (data.length === 0) {
      // além do fim real da lista (cache de última página defasado)
      high = mid - 1
    } else if ((data[0]?.SolDHUAt ?? '').slice(0, 10) >= dataBR) {
      startPage = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
    await sleep(REQ_SERIAL_DELAY)
  }

  if (startPage === 0) return []
  if (!(await pageContainsDate(startPage, dataBR))) return []

  const pages = [startPage]

  let left = startPage - 1
  while (left >= 1) {
    await sleep(REQ_SERIAL_DELAY)
    if (!(await pageContainsDate(left, dataBR))) break
    pages.unshift(left)
    left--
  }

  let right = startPage + 1
  while (true) {
    await sleep(REQ_SERIAL_DELAY)
    if (!(await pageContainsDate(right, dataBR))) break
    pages.push(right)
    right++
  }

  return pages
}
