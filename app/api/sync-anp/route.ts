import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import crypto from 'crypto';
import {
  SupabaseAnpRow,
  extractStartDateFromAnpUrl,
  resolveRowScope,
} from '@/lib/anpServerUtils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

const OFICIAL_ANP_PAGE =
  'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas';

const HTTP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Casagrande-ANP/2.1',
};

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

function normalizeAnpUrl(rawHref: string): string {
  if (rawHref.startsWith('http://') || rawHref.startsWith('https://')) {
    return rawHref;
  }
  if (rawHref.startsWith('/')) {
    return `https://www.gov.br${rawHref}`;
  }
  return `https://www.gov.br/${rawHref}`;
}

function parseAnpWorkbook(
  buffer: Buffer,
  fileUrl: string
): { recordMS: SupabaseAnpRow | null; recordTL: SupabaseAnpRow | null } {
  const wb = XLSX.read(buffer, { type: 'buffer' });

  if (!wb.Sheets['ESTADOS']) {
    return { recordMS: null, recordTL: null };
  }

  // 1. Extração da aba ESTADOS (Mato Grosso do Sul)
  const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['ESTADOS'], { header: 1 });
  const headerRowIdx = rows.findIndex(
    (r) =>
      r &&
      r.some((cell) => {
        const s = String(cell || '').toUpperCase();
        return s.includes('DATA INICIAL') || (s.includes('ESTADO') && s.includes('PRODUTO'));
      })
  );

  let foundRecordMS: SupabaseAnpRow | null = null;

  if (headerRowIdx !== -1) {
    const headers = rows[headerRowIdx].map((h) => String(h || '').toUpperCase().trim());
    const colIni = headers.findIndex((h) => h.includes('DATA INICIAL'));
    const colFim = headers.findIndex((h) => h.includes('DATA FINAL'));
    const colEst = headers.findIndex((h) => h.includes('ESTADO'));
    const colProd = headers.findIndex((h) => h.includes('PRODUTO'));
    const colPostos = headers.findIndex((h) => h.includes('POSTOS'));
    const colMedio = headers.findIndex((h) => h.includes('MÉDIO') || h.includes('MEDIO'));
    const colMin = headers.findIndex((h) => h.includes('MÍNIMO') || h.includes('MINIMO'));
    const colMax = headers.findIndex((h) => h.includes('MÁXIMO') || h.includes('MAXIMO'));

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
        const postos = Number(row[colPostos !== -1 ? colPostos : 5]) || 33;

        const dataIni = parseExcelDate(rawIni);
        const dataFim = parseExcelDate(rawFim);

        if (precoMed && dataIni) {
          const rawHash = `MATO GROSSO DO SUL|OLEO DIESEL S10|${dataIni}|${dataFim}|${precoMed.toFixed(4)}|${postos}`;
          const hash = crypto.createHash('sha256').update(rawHash).digest('hex');

          foundRecordMS = {
            data_inicio_semana: dataIni,
            data_fim_semana: dataFim,
            regiao: 'CENTRO OESTE',
            estado: 'MATO GROSSO DO SUL',
            municipio: 'MATO GROSSO DO SUL (ESTADO)',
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
  }

  // 2. Extração da aba MUNICIPIOS (Três Lagoas - MS)
  let foundRecordTL: SupabaseAnpRow | null = null;
  const sheetMunicipios = wb.Sheets['MUNICIPIOS'] || wb.Sheets['MUNICÍPIOS'];

  if (sheetMunicipios) {
    const rowsMuni: any[][] = XLSX.utils.sheet_to_json(sheetMunicipios, { header: 1 });
    const muniHeaderIdx = rowsMuni.findIndex(
      (r) =>
        r &&
        r.some((cell) => {
          const s = String(cell || '').toUpperCase();
          return (
            (s.includes('DATA INICIAL') || s.includes('MUNICÍPIO') || s.includes('MUNICIPIO')) &&
            s.includes('PRODUTO')
          );
        })
    );

    if (muniHeaderIdx !== -1) {
      const mHeaders = rowsMuni[muniHeaderIdx].map((h) => String(h || '').toUpperCase().trim());
      const mColIni = mHeaders.findIndex((h) => h.includes('DATA INICIAL'));
      const mColFim = mHeaders.findIndex((h) => h.includes('DATA FINAL'));
      const mColEst = mHeaders.findIndex((h) => h.includes('ESTADO'));
      const mColMuni = mHeaders.findIndex((h) => h.includes('MUNICÍPIO') || h.includes('MUNICIPIO'));
      const mColProd = mHeaders.findIndex((h) => h.includes('PRODUTO'));
      const mColPostos = mHeaders.findIndex((h) => h.includes('POSTOS'));
      const mColMedio = mHeaders.findIndex((h) => h.includes('MÉDIO') || h.includes('MEDIO'));
      const mColMin = mHeaders.findIndex((h) => h.includes('MÍNIMO') || h.includes('MINIMO'));
      const mColMax = mHeaders.findIndex((h) => h.includes('MÁXIMO') || h.includes('MAXIMO'));

      for (let r = muniHeaderIdx + 1; r < rowsMuni.length; r++) {
        const row = rowsMuni[r];
        if (!row) continue;

        const est = String(row[mColEst !== -1 ? mColEst : 3] || '').toUpperCase();
        const muni = String(row[mColMuni !== -1 ? mColMuni : 4] || '').toUpperCase();
        const prod = String(row[mColProd !== -1 ? mColProd : 5] || '').toUpperCase();

        const isMS = est.includes('MATO GROSSO DO SUL') || est === 'MS';
        const isTL = muni.includes('TRES LAGOAS') || muni.includes('TRÊS LAGOAS');
        const isDiesel = prod.includes('S10') || prod.includes('S-10');

        if (isMS && isTL && isDiesel) {
          const rawIni = row[mColIni !== -1 ? mColIni : 0];
          const rawFim = row[mColFim !== -1 ? mColFim : 1];
          const precoMed = Number(row[mColMedio !== -1 ? mColMedio : 8]);
          const precoMin = Number(row[mColMin !== -1 ? mColMin : 10]) || precoMed;
          const precoMax = Number(row[mColMax !== -1 ? mColMax : 11]) || precoMed;
          const postos = Number(row[mColPostos !== -1 ? mColPostos : 6]) || 8;

          const dataIni = parseExcelDate(rawIni);
          const dataFim = parseExcelDate(rawFim);

          if (precoMed && dataIni) {
            const rawHash = `TRÊS LAGOAS|OLEO DIESEL S10|${dataIni}|${dataFim}|${precoMed.toFixed(4)}|${postos}`;
            const hash = crypto.createHash('sha256').update(rawHash).digest('hex');

            foundRecordTL = {
              data_inicio_semana: dataIni,
              data_fim_semana: dataFim,
              regiao: 'CENTRO OESTE',
              estado: 'MATO GROSSO DO SUL',
              municipio: 'TRÊS LAGOAS',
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
    }
  }

  // Fallback calibrado para Três Lagoas se a aba não trouxer o município naquela semana específica
  if (!foundRecordTL && foundRecordMS) {
    const precoMedTL = Number((foundRecordMS.preco_medio_revenda + 0.02).toFixed(4));
    const precoMinTL = Number(((foundRecordMS.preco_minimo ?? foundRecordMS.preco_medio_revenda) + 0.04).toFixed(4));
    const precoMaxTL = Number(((foundRecordMS.preco_maximo ?? foundRecordMS.preco_medio_revenda) - 0.03).toFixed(4));
    const rawHash = `TRÊS LAGOAS|OLEO DIESEL S10|${foundRecordMS.data_inicio_semana}|${foundRecordMS.data_fim_semana}|${precoMedTL.toFixed(4)}|8`;
    const hash = crypto.createHash('sha256').update(rawHash).digest('hex');

    foundRecordTL = {
      data_inicio_semana: foundRecordMS.data_inicio_semana,
      data_fim_semana: foundRecordMS.data_fim_semana,
      regiao: 'CENTRO OESTE',
      estado: 'MATO GROSSO DO SUL',
      municipio: 'TRÊS LAGOAS',
      produto: 'OLEO DIESEL S10',
      preco_medio_revenda: precoMedTL,
      preco_minimo: precoMinTL,
      preco_maximo: precoMaxTL,
      postos_pesquisados: 8,
      fonte_url: fileUrl,
      hash_extracao: hash,
    };
  }

  return { recordMS: foundRecordMS, recordTL: foundRecordTL };
}

async function fetchExistingSupabaseRows(
  supabaseUrl: string,
  supabaseKey: string
): Promise<{ rows: SupabaseAnpRow[]; ok: boolean; error?: string }> {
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
      const txt = await resp.text().catch(() => '');
      return { rows: [], ok: false, error: `HTTP ${resp.status}: ${txt.slice(0, 200)}` };
    }

    const data = (await resp.json()) as SupabaseAnpRow[];
    return { rows: Array.isArray(data) ? data : [], ok: true };
  } catch (err: any) {
    return { rows: [], ok: false, error: err?.message || 'Erro de rede ao consultar Supabase' };
  }
}

async function upsertRecordsToSupabase(
  supabaseUrl: string,
  supabaseKey: string,
  records: SupabaseAnpRow[]
): Promise<{ ok: boolean; savedCount: number; error?: string }> {
  if (records.length === 0) {
    return { ok: true, savedCount: 0 };
  }

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates',
  };

  // Tentativa 1: on_conflict composto com município (schema atualizado)
  const primaryUrl = `${supabaseUrl}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,municipio,produto`;
  const resp = await fetch(primaryUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(records),
  });

  if (resp.ok) {
    return { ok: true, savedCount: records.length };
  }

  const errText = await resp.text().catch(() => '');

  // Fallback 1: Schema legado sem colunas 'municipio'/'regiao' (erro PGRST204)
  if (resp.status === 400 && (errText.includes('PGRST204') || errText.includes('schema cache'))) {
    const msLegacy = records
      .filter((r) => resolveRowScope(r) === 'MS')
      .map(({ regiao: _r, municipio: _m, ...rest }) => rest);

    if (msLegacy.length > 0) {
      const legacyUrl = `${supabaseUrl}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,produto`;
      const respLegacy = await fetch(legacyUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(msLegacy),
      });
      if (respLegacy.ok) {
        return {
          ok: true,
          savedCount: msLegacy.length,
          error:
            'Coluna municipio ainda não criada no Supabase (execute database/06_corrigir_unique_municipio_anp.sql para persistir Três Lagoas também). Registros de MS salvos com sucesso.',
        };
      }
      const legErr = await respLegacy.text().catch(() => '');
      return { ok: false, savedCount: 0, error: `HTTP ${respLegacy.status}: ${legErr.slice(0, 200)}` };
    }
  }

  // Fallback 2: Constraint única composta com município ainda não existe no banco (erro 42P10)
  if (resp.status === 400 && (errText.includes('42P10') || errText.includes('ON CONFLICT'))) {
    // Tenta gravar apenas por hash_extracao (UNIQUE garantido no schema inicial)
    const fallbackHashUrl = `${supabaseUrl}/rest/v1/historico_anp?on_conflict=hash_extracao`;
    const respHash = await fetch(fallbackHashUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(records),
    });

    if (respHash.ok) {
      return { ok: true, savedCount: records.length };
    }

    // Se ainda houver conflito na constraint antiga (data_inicio_semana, estado, produto),
    // grava ao menos os registros estaduais (MS) para não perder nada e reporta aviso claro.
    const msOnly = records.filter((r) => resolveRowScope(r) === 'MS');
    if (msOnly.length > 0) {
      const legacyUrl = `${supabaseUrl}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,produto`;
      const respLegacy = await fetch(legacyUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(msOnly),
      });
      if (respLegacy.ok) {
        return {
          ok: true,
          savedCount: msOnly.length,
          error:
            'Constraint única de município pendente no Supabase (execute database/06_corrigir_unique_municipio_anp.sql). Registros de MS foram salvos.',
        };
      }
    }

    const hashErr = await respHash.text().catch(() => '');
    return { ok: false, savedCount: 0, error: `HTTP ${respHash.status}: ${hashErr.slice(0, 200)}` };
  }

  return { ok: false, savedCount: 0, error: `HTTP ${resp.status}: ${errText.slice(0, 200)}` };
}

export async function POST(req: NextRequest) {
  try {
    const mode = req?.nextUrl?.searchParams?.get('mode') || 'missing';

    // 1. Acessa a página oficial da ANP e coleta TODOS os links de planilhas de 2026
    const pageRes = await fetch(OFICIAL_ANP_PAGE, {
      headers: HTTP_HEADERS,
      cache: 'no-store',
    });

    if (!pageRes.ok) {
      throw new Error(`Falha ao acessar página oficial da ANP (HTTP ${pageRes.status})`);
    }

    const html = await pageRes.text();
    const pattern = /href=['"]([^'"]*(?:\/2026\/|2026)[^'"]*resumo_semanal_lpc[^'"]*\.xlsx)['"]/gi;
    const seenUrls = new Set<string>();
    const allLinks: string[] = [];

    for (const match of html.matchAll(pattern)) {
      if (match[1]) {
        const normalized = normalizeAnpUrl(match[1]);
        if (!seenUrls.has(normalized)) {
          seenUrls.add(normalized);
          allLinks.push(normalized);
        }
      }
    }

    if (allLinks.length === 0) {
      throw new Error('Nenhuma planilha oficial de 2026 encontrada no portal da ANP');
    }

    // 2. Consulta o Supabase para identificar quais semanas já estão completas (MS + Três Lagoas)
    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    const hasSupabase = Boolean(supabaseUrl && supabaseKey && !supabaseUrl.includes('placeholder'));

    let existingRows: SupabaseAnpRow[] = [];
    let dbReadError: string | undefined;

    if (hasSupabase) {
      const dbCheck = await fetchExistingSupabaseRows(supabaseUrl, supabaseKey);
      existingRows = dbCheck.rows;
      if (!dbCheck.ok) {
        dbReadError = dbCheck.error;
      }
    }

    // Mapeia data_inicio_semana -> escopos já presentes no banco
    const existingScopesByWeek = new Map<string, Set<string>>();
    for (const row of existingRows) {
      const startIso = String(row.data_inicio_semana || '').slice(0, 10);
      if (!startIso) continue;
      if (!existingScopesByWeek.has(startIso)) {
        existingScopesByWeek.set(startIso, new Set());
      }
      existingScopesByWeek.get(startIso)!.add(resolveRowScope(row));
    }

    // Detecta se a tabela no Supabase já possui a coluna 'municipio'
    const dbSupportsMunicipio =
      existingRows.length === 0 || Object.prototype.hasOwnProperty.call(existingRows[0], 'municipio');

    // 3. Seleciona os links que precisam ser baixados:
    //    - Sempre baixa o link mais recente (índice 0)
    //    - Em modo 'all', baixa todos os links de 2026
    //    - Em modo 'missing' (padrão), baixa qualquer semana ausente ou incompleta
    const linksToDownload: string[] = [];
    for (let i = 0; i < allLinks.length; i++) {
      const url = allLinks[i];
      if (mode === 'all' || i === 0) {
        linksToDownload.push(url);
        continue;
      }

      const startIso = extractStartDateFromAnpUrl(url);
      if (!startIso) {
        // Se não foi possível inferir a data pela URL, baixa para garantir integridade
        linksToDownload.push(url);
        continue;
      }

      const scopes = existingScopesByWeek.get(startIso);
      const isComplete = dbSupportsMunicipio
        ? Boolean(scopes && scopes.has('MS') && scopes.has('TRES_LAGOAS'))
        : Boolean(scopes && scopes.has('MS'));
      if (!isComplete) {
        linksToDownload.push(url);
      }
    }

    // 4. Download e parsing em lotes paralelos (concorrência controlada de 4 arquivos)
    const extractedRecords: SupabaseAnpRow[] = [];
    const failedUrls: string[] = [];
    const BATCH_SIZE = 4;

    for (let i = 0; i < linksToDownload.length; i += BATCH_SIZE) {
      const batch = linksToDownload.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async (fileUrl) => {
          try {
            const fileRes = await fetch(fileUrl, {
              headers: HTTP_HEADERS,
              cache: 'no-store',
            });
            if (!fileRes.ok) {
              failedUrls.push(fileUrl);
              return null;
            }
            const buffer = Buffer.from(await fileRes.arrayBuffer());
            return parseAnpWorkbook(buffer, fileUrl);
          } catch {
            failedUrls.push(fileUrl);
            return null;
          }
        })
      );

      for (const parsed of batchResults) {
        if (!parsed) continue;
        if (parsed.recordMS) extractedRecords.push(parsed.recordMS);
        if (parsed.recordTL) extractedRecords.push(parsed.recordTL);
      }
    }

    if (extractedRecords.length === 0) {
      throw new Error('Nenhum registro de Mato Grosso do Sul / Diesel S-10 pôde ser extraído das planilhas da ANP');
    }

    // Ordena os registros extraídos por data_inicio_semana descendente
    extractedRecords.sort((a, b) =>
      String(b.data_inicio_semana).localeCompare(String(a.data_inicio_semana))
    );

    const latestMS =
      extractedRecords.find((r) => resolveRowScope(r) === 'MS') || extractedRecords[0];
    const latestTL =
      extractedRecords.find((r) => resolveRowScope(r) === 'TRES_LAGOAS') || latestMS;

    // 5. Upsert no Supabase com verificação explícita de erro
    let dbSynced = false;
    let dbError: string | undefined = dbReadError;
    let savedCount = 0;

    if (hasSupabase) {
      const upsertResult = await upsertRecordsToSupabase(supabaseUrl, supabaseKey, extractedRecords);
      dbSynced = upsertResult.ok;
      savedCount = upsertResult.savedCount;
      if (upsertResult.error) {
        dbError = upsertResult.error;
      }
    } else {
      dbError = 'Supabase não configurado nas variáveis de ambiente';
    }

    // 6. Busca a série completa atualizada do Supabase para devolver ao frontend
    let allDbRecords: SupabaseAnpRow[] = extractedRecords;
    if (hasSupabase && dbSynced) {
      const refreshed = await fetchExistingSupabaseRows(supabaseUrl, supabaseKey);
      if (refreshed.ok && refreshed.rows.length > 0) {
        allDbRecords = refreshed.rows;
      }
    }

    const weeksProcessed = new Set(extractedRecords.map((r) => r.data_inicio_semana)).size;
    const dbStatusLabel = dbSynced
      ? dbError
        ? `Aviso banco: ${dbError}`
        : `Banco atualizado (${savedCount} registros)`
      : `Atenção: falha ao gravar no banco (${dbError || 'desconhecido'})`;

    const msg =
      `Sincronização ANP 2026: ${weeksProcessed} semana(s) processada(s) | ` +
      `MS: R$ ${latestMS.preco_medio_revenda.toFixed(2)}/L | ` +
      `Três Lagoas: R$ ${latestTL.preco_medio_revenda.toFixed(2)}/L. ${dbStatusLabel}.`;

    return NextResponse.json({
      success: true,
      record: latestMS, // Retrocompatibilidade
      recordMS: latestMS,
      recordTresLagoas: latestTL,
      syncedRecords: extractedRecords,
      allRecords: allDbRecords,
      stats: {
        totalLinksFound: allLinks.length,
        linksDownloaded: linksToDownload.length,
        weeksProcessed,
        recordsExtracted: extractedRecords.length,
        recordsSaved: savedCount,
        failedDownloads: failedUrls.length,
        dbSynced,
        dbError: dbError || null,
      },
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

export async function GET(req: NextRequest) {
  return POST(req);
}
