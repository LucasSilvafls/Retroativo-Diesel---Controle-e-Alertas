import { NextResponse } from 'next/server';
import { SupabaseAnpRow } from '@/lib/anpServerUtils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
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
      return NextResponse.json(
        {
          success: false,
          configured: true,
          records: [],
          error: `Supabase HTTP ${resp.status}: ${errText.slice(0, 200)}`,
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
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        configured: true,
        records: [],
        error: err?.message || 'Erro ao consultar historico_anp no Supabase',
      },
      { status: 500 }
    );
  }
}
