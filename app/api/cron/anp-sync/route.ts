import { NextRequest, NextResponse } from 'next/server';
import { POST as runAnpSync } from '@/app/api/sync-anp/route';
import { verifyCronAuthorization } from '@/lib/adminSecurity';
import { evaluateAndDispatchAnpAlerts } from '@/lib/alertsAutomation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

/**
 * Endpoint agendado via Vercel Cron (vercel.json)
 * Protegido em modo FAIL-CLOSED por CRON_SECRET com comparação em tempo constante.
 */
export async function GET(req: NextRequest) {
  const cronAuth = verifyCronAuthorization(req);
  if (!cronAuth.configured) {
    return NextResponse.json(
      {
        success: false,
        error: 'CRON_SECRET não configurado no servidor (mínimo 16 caracteres).',
      },
      { status: 503 }
    );
  }

  if (!cronAuth.authorized) {
    return NextResponse.json(
      { success: false, error: 'Não autorizado.' },
      { status: 401 }
    );
  }

  const syncResponse = await runAnpSync(req);
  const syncData = (await syncResponse.json().catch(() => null)) as
    | Record<string, unknown>
    | null;

  if (!syncResponse.ok || !syncData?.success) {
    return NextResponse.json(
      syncData || { success: false, error: 'Falha na sincronização ANP.' },
      { status: syncResponse.status || 500 }
    );
  }

  const anpRows = Array.isArray(syncData.allRecords)
    ? syncData.allRecords
    : Array.isArray(syncData.syncedRecords)
      ? syncData.syncedRecords
      : [];

  let alertDispatch = null;
  try {
    alertDispatch = await evaluateAndDispatchAnpAlerts({
      anpRows,
      sourceLabel: 'Cron Automático ANP',
    });
  } catch (err: unknown) {
    console.error('[cron/anp-sync] Erro ao avaliar alertas:', err);
    alertDispatch = {
      evaluatedAt: new Date().toISOString(),
      supabaseTablesReady: false,
      contractsEvaluated: 0,
      triggeredCount: 0,
      dispatchedLogs: [],
      skippedDuplicates: [],
      errors: ['Erro interno ao avaliar alertas automáticos'],
    };
  }

  return NextResponse.json({
    ...syncData,
    alertDispatch,
  });
}
