import { NextRequest, NextResponse } from 'next/server';
import { listSecurityAuditLogs, requireAuthSession } from '@/lib/authServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN'],
    resource: '/api/admin/audit',
  });
  if (!auth.ok) return auth.response;

  const limitParam = Number(req.nextUrl.searchParams.get('limit') || 100);
  const actionFilter = (req.nextUrl.searchParams.get('acao') || '').trim().toUpperCase();
  const emailFilter = (req.nextUrl.searchParams.get('email') || '').trim().toLowerCase();

  let logs = await listSecurityAuditLogs(Number.isFinite(limitParam) ? limitParam : 100);
  if (actionFilter) {
    logs = logs.filter((l) => l.acao.toUpperCase().includes(actionFilter));
  }
  if (emailFilter) {
    logs = logs.filter((l) => (l.email || '').toLowerCase().includes(emailFilter));
  }

  return NextResponse.json(
    { success: true, count: logs.length, logs },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
