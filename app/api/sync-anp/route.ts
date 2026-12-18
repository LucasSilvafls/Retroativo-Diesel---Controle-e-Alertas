import { NextRequest, NextResponse } from 'next/server';
import {
  checkActionCooldown,
  verifyCronAuthorization,
  verifySameOriginMutation,
} from '@/lib/adminSecurity';
import { evaluateAndDispatchAnpAlerts } from '@/lib/alertsAutomation';
import { recordSecurityAudit, requireAuthSession } from '@/lib/authServer';
import {
  SupabaseAnpRow,
  extractStartDateFromAnpUrl,
  resolveRowScope,
} from '@/lib/anpServerUtils';
import {
  ALLOWED_ANP_HOST,
  MAX_XLSX_BYTES,
  isTrustedAnpUrl,
  parseAnpWorkbook,
} from '@/lib/anpWorkbookParser';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

const OFICIAL_ANP_PAGE =
  'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas';

const HTTP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Casagrande-ANP/2.1',
};

async function fetchAnpWithRetry(
  url: string,
  requireXlsx: boolean,
  maxRetries = 3,
  timeoutMs = 15000
): Promise<Response> {
  if (!isTrustedAnpUrl(url, requireXlsx)) {
    throw new Error(`URL bloqueada por política anti-SSRF: ${url}`);
  }

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: HTTP_HEADERS,
        cache: 'no-store',
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.url && !isTrustedAnpUrl(res.url, requireXlsx)) {
        throw new Error(`Redirecionamento externo bloqueado por anti-SSRF: ${res.url}`);
      }

      if (res.ok) return res;
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        throw new Error(`HTTP ${res.status} definitivo ao consultar ANP.`);
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
      if (
        err instanceof Error &&
        (err.message.includes('anti-SSRF') || err.message.includes('definitivo'))
      ) {
        throw err;
      }
    }

    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Falha de rede ao consultar ANP');
}

function normalizeAnpUrl(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  let candidate: string;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    candidate = trimmed;
  } else if (trimmed.startsWith('/')) {
    candidate = `https://${ALLOWED_ANP_HOST}${trimmed}`;
  } else {
    candidate = `https://${ALLOWED_ANP_HOST}/${trimmed}`;
  }
  return isTrustedAnpUrl(candidate, true) ? candidate : null;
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
  const cronAuth = verifyCronAuthorization(req);

  if (!cronAuth.authorized) {
    if (!verifySameOriginMutation(req)) {
      return NextResponse.json(
        { success: false, error: 'Origem da requisição inválida (bloqueio CSRF).' },
        { status: 403 }
      );
    }

    const auth = await requireAuthSession(req, {
      allowedRoles: ['ADMIN', 'GESTOR'],
      resource: '/api/sync-anp',
    });
    if (!auth.ok) return auth.response;

    const cooldown = checkActionCooldown(`sync-anp:${auth.user.id}`, 15000);
    if (!cooldown.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Sincronização recém-executada. Aguarde ${cooldown.retryAfterSeconds}s antes de tentar novamente.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(cooldown.retryAfterSeconds) },
        }
      );
    }

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'SYNC_ANP',
      recurso: '/api/sync-anp',
      ip: auth.ip,
      userAgent: auth.userAgent,
    });
  }

  try {
    const rawMode = req?.nextUrl?.searchParams?.get('mode') || 'missing';
    const mode = rawMode === 'all' ? 'all' : 'missing';

    const targetYear =
      String(process.env.ANP_TARGET_YEAR || new Date().getFullYear()).replace(/\D/g, '') || '2026';

    // 1. Acessa a página oficial da ANP com timeout, retry e validação anti-SSRF
    const pageRes = await fetchAnpWithRetry(OFICIAL_ANP_PAGE, false);
    const html = await pageRes.text();
    const pattern = new RegExp(
      `href=['"]([^'"]*(?:\\/${targetYear}\\/|${targetYear})[^'"]*resumo_semanal_lpc[^'"]*\\.xlsx)['"]`,
      'gi'
    );
    const seenUrls = new Set<string>();
    const allLinks: string[] = [];

    for (const match of html.matchAll(pattern)) {
      if (match[1]) {
        const normalized = normalizeAnpUrl(match[1]);
        if (normalized && !seenUrls.has(normalized)) {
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
            const fileRes = await fetchAnpWithRetry(fileUrl, true);
            const contentLen = Number(fileRes.headers.get('content-length') || '0');
            if (contentLen > MAX_XLSX_BYTES) {
              failedUrls.push(fileUrl);
              return null;
            }
            const arrayBuf = await fileRes.arrayBuffer();
            if (arrayBuf.byteLength > MAX_XLSX_BYTES) {
              failedUrls.push(fileUrl);
              return null;
            }
            const buffer = Buffer.from(arrayBuf);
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
      extractedRecords.find((r) => resolveRowScope(r) === 'TRES_LAGOAS') || null;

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

    const tlLabel = latestTL
      ? `Três Lagoas: R$ ${latestTL.preco_medio_revenda.toFixed(2)}/L`
      : 'Três Lagoas: ausente no boletim oficial (nenhum preço estimado gravado)';
    const msg =
      `Sincronização ANP: ${weeksProcessed} semana(s) processada(s) | ` +
      `MS: R$ ${latestMS.preco_medio_revenda.toFixed(2)}/L | ` +
      `${tlLabel}. ${dbStatusLabel}.`;

    const shouldNotify =
      req?.nextUrl?.searchParams?.get('notify') === '1' ||
      req?.nextUrl?.searchParams?.get('notify') === 'true';

    let alertDispatch = undefined;
    if (shouldNotify) {
      alertDispatch = await evaluateAndDispatchAnpAlerts({
        anpRows: allDbRecords,
        sourceLabel: 'Sincronização ANP',
      });
    }

    return NextResponse.json({
      success: true,
      record: latestMS, // Retrocompatibilidade
      recordMS: latestMS,
      recordTresLagoas: latestTL,
      syncedRecords: extractedRecords,
      allRecords: allDbRecords,
      alertDispatch,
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
  } catch (err: unknown) {
    console.error('Erro na sincronização ANP:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Erro interno ao sincronizar com o portal oficial da ANP',
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: 'Método GET não permitido para sincronização com mutação. Utilize POST autenticado.',
    },
    {
      status: 405,
      headers: { Allow: 'POST' },
    }
  );
}
