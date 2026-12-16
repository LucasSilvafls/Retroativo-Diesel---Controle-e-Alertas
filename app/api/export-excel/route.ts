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
 * Mapeia registros do frontend (AnpPriceRecord) para a estrutura esperada pelo script Python
 */
function mapAnpHistoryToPythonWeeks(records: any[]) {
  if (!records || !Array.isArray(records)) return [];
  return records
    .filter((r) => r.year === 2026)
    .map((r, idx) => {
      const getNum = (id: string) => parseInt(String(id).replace(/\D/g, ''), 10) || idx + 1;
      return {
        w: getNum(r.id),
        period: r.period,
        y: r.year,
        m: r.month,
        p: Number(r.dieselS10Price),
        min: Number(r.minPrice),
        max: Number(r.maxPrice),
        p0: Number(r.contractBaseP0 || 5.96),
        postos: r.subRegion ? (parseInt((r.subRegion.match(/\d+/) || [30])[0], 10) || 30) : 30,
      };
    });
}

/**
 * Handler POST para exportação com payload personalizado
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const baseP0 = Number(body.baseP0) || 5.96;
    const cliente = String(body.cliente || 'CASAGRANDE');
    const fase = String(body.fase || 'Vigente');
    const threshold = Number(body.threshold) || 8.0;
    const anpHistory = body.anpHistory || INITIAL_ANP_HISTORY;

    const semanasPython = mapAnpHistoryToPythonWeeks(anpHistory);

    // 1. Tentar gerar com Python Openpyxl (contém os 4 gráficos nativos LineChart)
    const pythonBuffer = await generateExcelWithOpenpyxl({
      baseP0,
      cliente,
      fase,
      threshold,
      semanas: semanasPython,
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

    // 2. Fallback com SheetJS caso o ambiente não possua runtime Python
    console.warn('[API export-excel] Usando fallback SheetJS multi-abas');
    const dbRows = await querySupabaseAnp2026();
    const rows = buildConsolidatedRows2026(anpHistory, dbRows);
    const wb = buildExtendedAnpWorkbook(rows, anpHistory, baseP0, cliente, fase, threshold);
    const sheetJsBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(new Uint8Array(sheetJsBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('Erro na rota POST /api/export-excel:', err);
    return NextResponse.json(
      { sucesso: false, erro: err?.message || 'Falha ao processar exportação Excel' },
      { status: 500 }
    );
  }
}

/**
 * Handler GET para chamadas diretas via link ou curl
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const baseP0 = Number(searchParams.get('baseP0')) || 5.96;
    const cliente = searchParams.get('cliente') || 'CASAGRANDE';
    const fase = searchParams.get('fase') || 'Vigente';
    const threshold = Number(searchParams.get('threshold')) || 8.0;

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
    const rows = buildConsolidatedRows2026(INITIAL_ANP_HISTORY, dbRows);
    const wb = buildExtendedAnpWorkbook(rows, INITIAL_ANP_HISTORY, baseP0, cliente, fase, threshold);
    const sheetJsBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(new Uint8Array(sheetJsBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('Erro na rota GET /api/export-excel:', err);
    return NextResponse.json(
      { sucesso: false, erro: err?.message || 'Falha ao processar exportação Excel' },
      { status: 500 }
    );
  }
}
