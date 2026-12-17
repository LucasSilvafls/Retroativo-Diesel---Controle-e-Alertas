import crypto from 'crypto';
import * as XLSX from 'xlsx';
import type { SupabaseAnpRow } from './anpServerUtils';

export const ALLOWED_ANP_HOST = 'www.gov.br';
export const MAX_XLSX_BYTES = 10 * 1024 * 1024; // 10 MB teto anti-DoS

export function isTrustedAnpUrl(rawUrl: string, requireXlsx = false): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname.toLowerCase() !== ALLOWED_ANP_HOST) return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const decodedPath = decodeURIComponent(parsed.pathname);
    if (decodedPath.includes('..') || !decodedPath.startsWith('/anp/')) return false;
    if (requireXlsx && !decodedPath.toLowerCase().endsWith('.xlsx')) return false;
    return true;
  } catch {
    return false;
  }
}

export function isValidDieselPriceTriple(
  med: number,
  min: number,
  max: number
): boolean {
  if (!Number.isFinite(med) || !Number.isFinite(min) || !Number.isFinite(max)) {
    return false;
  }
  if (med < 2.0 || med > 25.0) return false;
  if (min < 1.5 || min > med + 0.001) return false;
  if (max < med - 0.001 || max > 35.0) return false;
  return true;
}

export function parseExcelDate(val: unknown): string {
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

export function parseAnpWorkbook(
  buffer: Buffer,
  fileUrl: string
): { recordMS: SupabaseAnpRow | null; recordTL: SupabaseAnpRow | null } {
  if (!buffer || buffer.length < 4 || buffer.length > MAX_XLSX_BYTES) {
    return { recordMS: null, recordTL: null };
  }
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    return { recordMS: null, recordTL: null };
  }
  const wb = XLSX.read(buffer, { type: 'buffer' });

  if (!wb.Sheets['ESTADOS']) {
    return { recordMS: null, recordTL: null };
  }

  // 1. Extração da aba ESTADOS (Mato Grosso do Sul)
  const rows: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets['ESTADOS'], { header: 1 });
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

        if (precoMed && dataIni && isValidDieselPriceTriple(precoMed, precoMin, precoMax)) {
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
    const rowsMuni: unknown[][] = XLSX.utils.sheet_to_json(sheetMunicipios, { header: 1 });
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

          if (precoMed && dataIni && isValidDieselPriceTriple(precoMed, precoMin, precoMax)) {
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

  // Integridade estrita: NÃO fabrica preços sintéticos caso o município de Três Lagoas não conste no boletim oficial da semana.
  return { recordMS: foundRecordMS, recordTL: foundRecordTL };
}
