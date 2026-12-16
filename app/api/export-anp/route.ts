import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { generateExcelWithOpenpyxl } from '@/lib/exportPythonBridge';
import {
  querySupabaseAnp2026,
  buildConsolidatedRows2026,
  buildExtendedAnpWorkbook,
} from '@/lib/excelExport';
import { INITIAL_ANP_HISTORY } from '@/lib/anpHistoryData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Endpoint de backend Serverless para exportação oficial da planilha ANP 2026.
 * Rota: GET ou POST /api/export-anp
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const ano = searchParams.get('ano') || '2026';
    const baseP0 = Number(searchParams.get('baseP0')) || 5.96;
    const cliente = searchParams.get('cliente') || 'CASAGRANDE';
    const fase = searchParams.get('fase') || 'Vigente';
    const threshold = Number(searchParams.get('threshold')) || 8.0;

    // 1. Tentar gerar com Python Openpyxl (contém gráficos nativos)
    const pythonBuffer = await generateExcelWithOpenpyxl({
      baseP0,
      cliente,
      fase,
      threshold,
    });

    const dataIso = new Date().toISOString().slice(0, 10);
    const filename = `Historico_Oficial_ANP_${ano}_Diesel_MS_Tres_Lagoas_${dataIso}.xlsx`;

    if (pythonBuffer && pythonBuffer.length > 1000) {
      return new Response(new Uint8Array(pythonBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store, max-age=0',
        },
      });
    }

    // 2. Fallback com SheetJS
    const dbRows = await querySupabaseAnp2026();
    const rows = buildConsolidatedRows2026(INITIAL_ANP_HISTORY, dbRows);
    const wb = buildExtendedAnpWorkbook(rows, INITIAL_ANP_HISTORY, baseP0, cliente, fase, threshold);
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('Erro na geração do Excel ANP:', err);
    return NextResponse.json(
      {
        sucesso: false,
        erro: err?.message || 'Falha ao gerar arquivo Excel da ANP',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const baseP0 = Number(body.baseP0) || 5.96;
    const cliente = String(body.cliente || 'CASAGRANDE');
    const fase = String(body.fase || 'Vigente');
    const threshold = Number(body.threshold) || 8.0;
    const anpHistory = body.anpHistory || INITIAL_ANP_HISTORY;

    // 1. Tentar gerar com Python Openpyxl
    const pythonBuffer = await generateExcelWithOpenpyxl({
      baseP0,
      cliente,
      fase,
      threshold,
    });

    const dataIso = new Date().toISOString().slice(0, 10);
    const filename = `Historico_Oficial_ANP_2026_Diesel_MS_Tres_Lagoas_${dataIso}.xlsx`;

    if (pythonBuffer && pythonBuffer.length > 1000) {
      return new Response(new Uint8Array(pythonBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store, max-age=0',
        },
      });
    }

    // 2. Fallback SheetJS
    const dbRows = await querySupabaseAnp2026();
    const rows = buildConsolidatedRows2026(anpHistory, dbRows);
    const wb = buildExtendedAnpWorkbook(rows, anpHistory, baseP0, cliente, fase, threshold);
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('Erro na rota POST /api/export-anp:', err);
    return NextResponse.json(
      { sucesso: false, erro: err?.message || 'Falha ao processar exportação ANP' },
      { status: 500 }
    );
  }
}
