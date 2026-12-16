import { NextRequest, NextResponse } from 'next/server';
import { POST as runAnpSync } from '@/app/api/sync-anp/route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

/**
 * Endpoint agendado via Vercel Cron (vercel.json)
 * Roda toda segunda e quinta-feira às 12:00 UTC (08:00 MS / 09:00 Brasília):
 * 1. Mantém o Supabase Free Tier ativo (evita pausa após 7 dias de inatividade).
 * 2. Sincroniza automaticamente todas as semanas novas ou faltantes da ANP (MS e Três Lagoas).
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }
  }

  return runAnpSync(req);
}
