import { NextRequest, NextResponse } from 'next/server';
import { requireAuthSession } from '@/lib/authServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireAuthSession(req, { resource: '/api/auth/me' });
  if (!auth.ok) return auth.response;

  return NextResponse.json(
    {
      success: true,
      authenticated: true,
      user: {
        id: auth.user.id,
        email: auth.user.email,
        nome: auth.user.nome,
        cargo: auth.user.cargo ?? null,
        role: auth.user.role,
        canExport: auth.user.canExport,
        expiresAt: auth.user.expiresAt,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
