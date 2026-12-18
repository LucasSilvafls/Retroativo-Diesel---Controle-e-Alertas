import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { verifySameOriginMutation } from '@/lib/adminSecurity';
import { recordSecurityAudit, requireAuthSession } from '@/lib/authServer';
import { ALL_INITIAL_ANP_HISTORY } from '@/lib/anpHistoryData';
import {
  buildConsolidatedRows2026,
  buildExtendedAnpWorkbook,
  querySupabaseAnp2026,
} from '@/lib/excelExport';
import { generateExcelWithOpenpyxl } from '@/lib/exportPythonBridge';
import {
  sanitizeDownloadFilename,
  validateExportParameters,
} from '@/lib/spreadsheetSecurity';
import type { AnpPriceRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const auth = await requireAuthSession(request, {
    allowedRoles: ['ADMIN', 'GESTOR'],
    requireExport: true,
    resource: '/api/export-anp',
  });
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const validated = validateExportParameters({
      ano: searchParams.get('ano') ?? '2026',
      baseP0: searchParams.get('baseP0'),
      cliente: searchParams.get('cliente'),
      fase: searchParams.get('fase'),
      threshold: searchParams.get('threshold'),
    });

    if (!validated.ok) {
      return NextResponse.json({ sucesso: false, erro: validated.error }, { status: 400 });
    }

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'EXPORT_ANP',
      recurso: '/api/export-anp',
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: { method: 'GET', ano: validated.ano, cliente: validated.cliente },
    });

    const pythonBuffer = await generateExcelWithOpenpyxl({
      baseP0: validated.baseP0,
      cliente: validated.cliente,
      fase: validated.fase,
      threshold: validated.threshold,
    });

    const dataIso = new Date().toISOString().slice(0, 10);
    const filename = sanitizeDownloadFilename(
      `Historico_Oficial_ANP_${validated.ano}_Diesel_MS_Tres_Lagoas_${dataIso}.xlsx`,
      `Historico_Oficial_ANP_${dataIso}.xlsx`
    );

    if (pythonBuffer && pythonBuffer.length > 1000) {
      return new Response(new Uint8Array(pythonBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const dbRows = await querySupabaseAnp2026();
    const rows = buildConsolidatedRows2026(ALL_INITIAL_ANP_HISTORY, dbRows);
    const wb = buildExtendedAnpWorkbook(
      rows,
      ALL_INITIAL_ANP_HISTORY,
      validated.baseP0,
      validated.cliente,
      validated.fase,
      validated.threshold
    );
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: unknown) {
    console.error('Erro na geração do Excel ANP:', err);
    return NextResponse.json(
      { sucesso: false, erro: 'Falha interna ao gerar arquivo Excel da ANP.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOriginMutation(request)) {
    return NextResponse.json(
      { sucesso: false, erro: 'Origem da requisição inválida (bloqueio CSRF).' },
      { status: 403 }
    );
  }

  const auth = await requireAuthSession(request, {
    allowedRoles: ['ADMIN', 'GESTOR'],
    requireExport: true,
    resource: '/api/export-anp',
  });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const validated = validateExportParameters({
      ano: body.ano ?? '2026',
      baseP0: body.baseP0,
      cliente: body.cliente,
      fase: body.fase,
      threshold: body.threshold,
    });

    if (!validated.ok) {
      return NextResponse.json({ sucesso: false, erro: validated.error }, { status: 400 });
    }

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'EXPORT_ANP',
      recurso: '/api/export-anp',
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: { method: 'POST', ano: validated.ano, cliente: validated.cliente },
    });

    if (Array.isArray(body.anpHistory) && body.anpHistory.length > 300) {
      return NextResponse.json(
        { sucesso: false, erro: 'Quantidade de registros em anpHistory excede o limite de 300.' },
        { status: 413 }
      );
    }

    const anpHistory = Array.isArray(body.anpHistory)
      ? (body.anpHistory as AnpPriceRecord[])
      : ALL_INITIAL_ANP_HISTORY;

    const pythonBuffer = await generateExcelWithOpenpyxl({
      baseP0: validated.baseP0,
      cliente: validated.cliente,
      fase: validated.fase,
      threshold: validated.threshold,
    });

    const dataIso = new Date().toISOString().slice(0, 10);
    const filename = sanitizeDownloadFilename(
      `Historico_Oficial_ANP_${validated.ano}_Diesel_MS_Tres_Lagoas_${dataIso}.xlsx`,
      `Historico_Oficial_ANP_${dataIso}.xlsx`
    );

    if (pythonBuffer && pythonBuffer.length > 1000) {
      return new Response(new Uint8Array(pythonBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const dbRows = await querySupabaseAnp2026();
    const rows = buildConsolidatedRows2026(anpHistory, dbRows);
    const wb = buildExtendedAnpWorkbook(
      rows,
      anpHistory,
      validated.baseP0,
      validated.cliente,
      validated.fase,
      validated.threshold
    );
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: unknown) {
    console.error('Erro na rota POST /api/export-anp:', err);
    return NextResponse.json(
      { sucesso: false, erro: 'Falha interna ao processar exportação ANP.' },
      { status: 500 }
    );
  }
}
