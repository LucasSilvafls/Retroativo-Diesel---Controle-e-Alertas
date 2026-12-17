/**
 * Utilitários de segurança para exportação de planilhas (.xlsx / .csv) e cabeçalhos HTTP.
 * Previne Spreadsheet Formula Injection (CWE-1236) e HTTP Header Injection (CWE-113).
 */

const FORMULA_TRIGGER_REGEX = /^[\s\u0000-\u001f]*[=+\-@|]/;

/**
 * Neutraliza strings controladas por usuário ou API externa contra execução de fórmulas
 * no Microsoft Excel, LibreOffice Calc e Google Sheets (DDE / WEBSERVICE / HYPERLINK).
 */
export function sanitizeSpreadsheetText(input: unknown, maxLength = 500): string {
  if (input === null || input === undefined) return '';
  const cleaned = String(input)
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLength);
  if (!cleaned) return '';
  if (FORMULA_TRIGGER_REGEX.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

/**
 * Sanitiza nomes de arquivo para uso seguro em Content-Disposition (previne CRLF / quotes injection).
 */
export function sanitizeDownloadFilename(rawName: string, fallback = 'export.xlsx'): string {
  const safe = String(rawName || '')
    .replace(/[\r\n"\\/:*?<>|]+/g, '_')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 140);
  return safe || fallback;
}

export interface ValidatedExportParams {
  ok: boolean;
  error?: string;
  ano: string;
  baseP0: number;
  threshold: number;
  cliente: string;
  fase: string;
}

export function validateExportParameters(raw: {
  ano?: unknown;
  baseP0?: unknown;
  threshold?: unknown;
  cliente?: unknown;
  fase?: unknown;
}): ValidatedExportParams {
  const anoStr = raw.ano !== undefined && raw.ano !== null ? String(raw.ano).trim() : '2026';
  if (!/^20\d{2}$/.test(anoStr)) {
    return {
      ok: false,
      error: 'Parâmetro "ano" inválido. Informe um ano de 4 dígitos (ex: 2026).',
      ano: '2026',
      baseP0: 5.96,
      threshold: 8.0,
      cliente: 'CASAGRANDE',
      fase: 'Vigente',
    };
  }

  const baseP0 =
    raw.baseP0 !== undefined && raw.baseP0 !== null && raw.baseP0 !== ''
      ? Number(raw.baseP0)
      : 5.96;
  if (!Number.isFinite(baseP0) || baseP0 < 0.5 || baseP0 > 50) {
    return {
      ok: false,
      error: 'Parâmetro "baseP0" fora dos limites permitidos (0,50 a 50,00 R$/L).',
      ano: anoStr,
      baseP0: 5.96,
      threshold: 8.0,
      cliente: 'CASAGRANDE',
      fase: 'Vigente',
    };
  }

  const threshold =
    raw.threshold !== undefined && raw.threshold !== null && raw.threshold !== ''
      ? Number(raw.threshold)
      : 8.0;
  if (!Number.isFinite(threshold) || threshold < 0.1 || threshold > 100) {
    return {
      ok: false,
      error: 'Parâmetro "threshold" fora dos limites permitidos (0,1% a 100%).',
      ano: anoStr,
      baseP0,
      threshold: 8.0,
      cliente: 'CASAGRANDE',
      fase: 'Vigente',
    };
  }

  const clienteRaw = String(raw.cliente ?? 'CASAGRANDE').trim() || 'CASAGRANDE';
  const faseRaw = String(raw.fase ?? 'Vigente').trim() || 'Vigente';

  return {
    ok: true,
    ano: anoStr,
    baseP0: Number(baseP0.toFixed(4)),
    threshold: Number(threshold.toFixed(4)),
    cliente: clienteRaw.slice(0, 120),
    fase: faseRaw.slice(0, 120),
  };
}
