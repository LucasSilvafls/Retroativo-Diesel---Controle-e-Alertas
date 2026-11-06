import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const OFICIAL_ANP_PAGE =
  'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas';

function parseExcelDate(val: any): string {
  if (!val) return '';
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const y = parsed.y;
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const s = String(val).trim();
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length === 3 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  return s.slice(0, 10);
}

function formatBrDate(isoStr: string): string {
  if (!isoStr || isoStr.length < 10) return isoStr;
  const [y, m, d] = isoStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export async function POST() {
  try {
    // 1. Acessa a página oficial da ANP e busca o link mais recente de 2026
    const pageRes = await fetch(OFICIAL_ANP_PAGE, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Casagrande-ANP/2.0',
      },
      cache: 'no-store',
    });

    if (!pageRes.ok) {
      throw new Error(`Falha ao acessar página oficial da ANP (HTTP ${pageRes.status})`);
    }

    const html = await pageRes.text();
    const pattern = /href=['"]([^'"]*(?:\/2026\/|2026)[^'"]*resumo_semanal_lpc[^'"]*\.xlsx)['"]/i;
    const match = html.match(pattern);

    if (!match || !match[1]) {
      throw new Error('Nenhuma planilha oficial de 2026 encontrada no portal da ANP');
    }

    const fileUrl = match[1];

    // 2. Faz o download da planilha oficial mais recente
    const fileRes = await fetch(fileUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Casagrande-ANP/2.0',
      },
      cache: 'no-store',
    });

    if (!fileRes.ok) {
      throw new Error(`Falha no download da planilha ANP (HTTP ${fileRes.status})`);
    }

    const buffer = Buffer.from(await fileRes.arrayBuffer());
    const wb = XLSX.read(buffer, { type: 'buffer' });

    if (!wb.Sheets['ESTADOS']) {
      throw new Error('Aba ESTADOS não encontrada na planilha oficial da ANP');
    }

    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['ESTADOS'], { header: 1 });

    // Localizar linha de cabeçalho
    const headerRowIdx = rows.findIndex(
      (r) =>
        r &&
        r.some((cell) => {
          const s = String(cell || '').toUpperCase();
          return s.includes('DATA INICIAL') || (s.includes('ESTADO') && s.includes('PRODUTO'));
        })
    );

    if (headerRowIdx === -1) {
      throw new Error('Cabeçalho da aba ESTADOS não identificado');
    }

    const headers = rows[headerRowIdx].map((h) => String(h || '').toUpperCase().trim());

    const colIni = headers.findIndex((h) => h.includes('DATA INICIAL'));
    const colFim = headers.findIndex((h) => h.includes('DATA FINAL'));
    const colEst = headers.findIndex((h) => h.includes('ESTADO'));
    const colProd = headers.findIndex((h) => h.includes('PRODUTO'));
    const colPostos = headers.findIndex((h) => h.includes('POSTOS'));
    const colMedio = headers.findIndex((h) => h.includes('MÉDIO') || h.includes('MEDIO'));
    const colMin = headers.findIndex((h) => h.includes('MÍNIMO') || h.includes('MINIMO'));
    const colMax = headers.findIndex((h) => h.includes('MÁXIMO') || h.includes('MAXIMO'));

    let foundRecord: any = null;

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;

      const est = String(row[colEst !== -1 ? colEst : 3] || '').toUpperCase();
      const prod = String(row[colProd !== -1 ? colProd : 4] || '').toUpperCase();

      if (est.includes('MATO GROSSO DO SUL') && (prod.includes('S10') || prod.includes('S-10'))) {
        const rawIni = row[colIni !== -1 ? colIni : 0];
        const rawFim = row[colFim !== -1 ? colFim : 1];
        const precoMed = Number(row[colMedio !== -1 ? colMedio : 7]);
        const precoMin = Number(row[colMin !== -1 ? colMin : 9]) || precoMed;
        const precoMax = Number(row[colMax !== -1 ? colMax : 10]) || precoMed;
        const postos = Number(row[colPostos !== -1 ? colPostos : 5]) || 0;

        const dataIni = parseExcelDate(rawIni);
        const dataFim = parseExcelDate(rawFim);

        if (precoMed && dataIni) {
          const rawHash = `MATO GROSSO DO SUL|OLEO DIESEL S10|${dataIni}|${dataFim}|${precoMed.toFixed(4)}|${postos}`;
          const hash = crypto.createHash('sha256').update(rawHash).digest('hex');

          foundRecord = {
            data_inicio_semana: dataIni,
            data_fim_semana: dataFim,
            estado: 'MATO GROSSO DO SUL',
            produto: 'OLEO DIESEL S10',
            preco_medio_revenda: Number(precoMed.toFixed(4)),
            preco_minimo: Number(precoMin.toFixed(4)),
            preco_maximo: Number(precoMax.toFixed(4)),
            postos_pesquisados: postos,
            fonte_url: fileUrl,
            hash_extracao: hash,
          };
          break;
        }
      }
    }

    if (!foundRecord) {
      throw new Error('Registro de Mato Grosso do Sul / Diesel S-10 não encontrado na planilha');
    }

    // 3. Upsert no Supabase
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

    if (supabaseUrl && supabaseKey) {
      try {
        const upsertUrl = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,produto`;
        await fetch(upsertUrl, {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify([foundRecord]),
        });
      } catch (dbErr) {
        console.warn('Erro ao persistir no Supabase (prosseguindo com retorno em memória):', dbErr);
      }
    }

    const msg = `Semana ${formatBrDate(foundRecord.data_inicio_semana)} a ${formatBrDate(foundRecord.data_fim_semana)} sincronizada com sucesso: R$ ${foundRecord.preco_medio_revenda.toFixed(2)}/L (${foundRecord.postos_pesquisados} postos)`;

    return NextResponse.json({
      success: true,
      record: foundRecord,
      message: msg,
    });
  } catch (err: any) {
    console.error('Erro na sincronização ANP:', err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || 'Erro desconhecido ao sincronizar com a ANP',
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return POST();
}
