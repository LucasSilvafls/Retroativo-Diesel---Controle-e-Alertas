import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import * as XLSX from 'xlsx';
import {
  isTrustedAnpUrl,
  isValidDieselPriceTriple,
  parseAnpWorkbook,
} from '@/lib/anpWorkbookParser';

describe('Task P0-3 — SSL/TLS Estrito, Anti-SSRF, Limites/Sanidade e Hardening CI', () => {
  test('1. bot/extract_anp.py não contém ssl.CERT_NONE nem check_hostname = False e exige CERT_REQUIRED', () => {
    const botSrc = fs.readFileSync(path.resolve(process.cwd(), 'bot/extract_anp.py'), 'utf8');
    assert.equal(botSrc.includes('CERT_NONE'), false, 'ssl.CERT_NONE ainda presente no bot!');
    assert.equal(
      /check_hostname\s*=\s*False/.test(botSrc),
      false,
      'check_hostname = False ainda presente no bot!'
    );
    assert.ok(botSrc.includes('ssl.CERT_REQUIRED'));
    assert.ok(botSrc.includes('SafeAnpRedirectHandler'));
    assert.equal(/header_row\s*=\s*10/.test(botSrc), false, 'header_row = 10 fixo ainda presente!');
  });

  test('2. .github/workflows/anp-bot.yml eliminou eval $CMD e valida argumentos via env', () => {
    const wfSrc = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/anp-bot.yml'),
      'utf8'
    );
    assert.equal(/\beval\s+\$/m.test(wfSrc), false, 'eval $CMD ainda presente no workflow!');
    assert.ok(wfSrc.includes('INPUT_MODE:'));
    assert.ok(wfSrc.includes('python bot/extract_anp.py "${ARGS[@]}"'));
  });

  test('3. Allowlist anti-SSRF em /api/sync-anp bloqueia origens externas, HTTP, portas e path traversal', () => {
    assert.ok(
      isTrustedAnpUrl(
        'https://www.gov.br/anp/pt-br/assuntos/precos/2026/resumo_semanal_lpc_2026.xlsx',
        true
      )
    );
    assert.equal(
      isTrustedAnpUrl('http://www.gov.br/anp/2026/resumo_semanal_lpc_2026.xlsx', true),
      false
    );
    assert.equal(isTrustedAnpUrl('http://169.254.169.254/latest/meta-data/', false), false);
    assert.equal(
      isTrustedAnpUrl('https://attacker.com/anp/2026/resumo_semanal_lpc_2026.xlsx', true),
      false
    );
    assert.equal(isTrustedAnpUrl('https://www.gov.br/anp/../../etc/passwd.xlsx', true), false);
    assert.equal(
      isTrustedAnpUrl('https://www.gov.br:8080/anp/2026/resumo_semanal_lpc_2026.xlsx', true),
      false
    );
  });

  test('4. Validação de sanidade de preços e assinatura ZIP/XLSX em parseAnpWorkbook', () => {
    assert.equal(isValidDieselPriceTriple(7.26, 6.21, 8.09), true);
    assert.equal(isValidDieselPriceTriple(-1.5, 6.0, 7.0), false);
    assert.equal(isValidDieselPriceTriple(0, 0, 0), false);
    assert.equal(isValidDieselPriceTriple(95.0, 6.0, 99.0), false);
    assert.equal(isValidDieselPriceTriple(7.0, 8.2, 8.5), false);

    // Rejeita buffer HTML / não-ZIP
    const fakeHtml = Buffer.from('<html>erro portal</html>', 'utf8');
    const parsedInvalid = parseAnpWorkbook(fakeHtml, 'https://www.gov.br/anp/fake.xlsx');
    assert.equal(parsedInvalid.recordMS, null);
    assert.equal(parsedInvalid.recordTL, null);

    // Rejeita planilha com preço corrompido (ex.: 999.99)
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['DATA INICIAL', 'DATA FINAL', 'REGIÃO', 'ESTADO', 'PRODUTO', 'POSTOS', 'UNID', 'PREÇO MÉDIO', 'DESVIO', 'PREÇO MÍNIMO', 'PREÇO MÁXIMO'],
      ['2026-03-22', '2026-03-28', 'CENTRO OESTE', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 25, 'R$/l', 999.99, 0.2, 6.1, 1005.0],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'ESTADOS');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const parsedCorrupt = parseAnpWorkbook(buf, 'https://www.gov.br/anp/corrupt.xlsx');
    assert.equal(parsedCorrupt.recordMS, null);
  });
});
