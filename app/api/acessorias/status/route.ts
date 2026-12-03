/**
 * GET /api/acessorias/status
 *
 * Endpoint leve de timer universal — NUNCA chama a API do Acessórias, só lê
 * `entregas_snapshot` no Supabase. Usado pelo frontend para manter o
 * contador de atualização igual em todas as telas abertas (qualquer
 * navegador, qualquer usuário), ancorado no relógio do servidor em vez do
 * relógio local de cada computador.
 *
 * Resposta:
 *   computedAt    — quando o snapshot de Entregas foi computado (ISO), ou
 *                   null se ainda não existe nenhum.
 *   nextRefreshAt — computedAt + 10 minutos (mesmo TTL do cache das rotas).
 *   refreshing    — true se há uma varredura em andamento (refreshing_at
 *                   preenchido e ainda dentro da janela de 5 min da reserva).
 *   serverNow     — hora atual do servidor, para o frontend corrigir
 *                   diferença de relógio local.
 */

import { NextResponse } from 'next/server'
import type { TimerFields } from '@/types/dashboard'

export const dynamic = 'force-dynamic'

const SNAPSHOT_TTL_MS    = 10 * 60 * 1000  // igual a CACHE_TTL_MS em summary/route.ts
const RESERVATION_TTL_MS = 5 * 60 * 1000   // igual a RESERVATION_TTL_MS em summary/route.ts

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  )
}

function emptyStatus(): TimerFields {
  return {
    computedAt: null,
    nextRefreshAt: null,
    refreshing: false,
    serverNow: new Date().toISOString(),
  }
}

export async function GET(): Promise<NextResponse> {
  if (!supabaseConfigured()) {
    return NextResponse.json(emptyStatus(), { headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    const supabase = createServiceClient()

    const { data, error } = await supabase
      .from('entregas_snapshot')
      .select('computed_at, refreshing_at')
      .eq('id', 1)
      .maybeSingle()

    if (error || !data) {
      return NextResponse.json(emptyStatus(), { headers: { 'Cache-Control': 'no-store' } })
    }

    const computedAt: string | null = data.computed_at ?? null
    const nextRefreshAt = computedAt
      ? new Date(new Date(computedAt).getTime() + SNAPSHOT_TTL_MS).toISOString()
      : null

    const refreshingAt = data.refreshing_at as string | null
    const refreshing = Boolean(
      refreshingAt && (Date.now() - new Date(refreshingAt).getTime()) < RESERVATION_TTL_MS,
    )

    const status: TimerFields = {
      computedAt,
      nextRefreshAt,
      refreshing,
      serverNow: new Date().toISOString(),
    }

    return NextResponse.json(status, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[status] erro ao ler entregas_snapshot:', err instanceof Error ? err.message : String(err))
    return NextResponse.json(emptyStatus(), { headers: { 'Cache-Control': 'no-store' } })
  }
}
