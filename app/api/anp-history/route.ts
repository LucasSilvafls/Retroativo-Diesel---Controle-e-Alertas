import { NextRequest, NextResponse } from 'next/server';
import { SupabaseAnpRow } from '@/lib/anpServerUtils';
import { requireAuthSession } from '@/lib/authServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireAuthSession(req, { resource: '/api/anp-history' });
  if (!auth.ok) return auth.response;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  // Sessão 2FA já validada: utiliza service_role no servidor para respeitar bloqueio anônimo no RLS
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('placeholder')) {
    return NextResponse.json({
      success: false,
      configured: false,
      records: [],
      error: 'Supabase não configurado no servidor',
    });
  }

  try {
    const queryUrl =
      `${supabaseUrl}/rest/v1/historico_anp` +
      `?select=*` +
      `&data_inicio_semana=gte.2026-01-01` +
      `&order=data_inicio_semana.desc`;

    const resp = await fetch(queryUrl, {
      method: 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      cache: 'no-store',
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error(`[api/anp-history] Supabase HTTP ${resp.status}:`, errText.slice(0, 200));
      return NextResponse.json(
        {
          success: false,
          configured: true,
          records: [],
          error: 'Falha ao consultar série histórica ANP no banco de dados.',
        },
        { status: 502 }
      );
    }

    const rows = (await resp.json()) as SupabaseAnpRow[];
    const dieselRows = (Array.isArray(rows) ? rows : []).filter((r) => {
      const prod = String(r.produto || '').toUpperCase();
      return prod.includes('DIESEL') || prod.includes('S10') || prod.includes('S-10');
    });

    return NextResponse.json({
      success: true,
      configured: true,
      count: dieselRows.length,
      records: dieselRows,
    });
  } catch (err: unknown) {
    console.error('[api/anp-history] Erro inesperado:', err);
    return NextResponse.json(
      {
        success: false,
        configured: true,
        records: [],
        error: 'Erro interno ao consultar historico_anp.',
      },
      { status: 500 }
    );
  }
}
