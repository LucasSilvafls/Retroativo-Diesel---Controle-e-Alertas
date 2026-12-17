import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import nextConfig from '@/next.config';
import {
  buildAlertEmailHtml,
  LGPD_EMAIL_GOVERNANCE_NOTE,
} from '@/lib/alertsServer';

describe('Task 6 (P1–P3) — Hardening HTTP/CSP, Governança LGPD SMTP, Limpeza de Código Morto e Dependências', () => {
  const rootDir = path.resolve(process.cwd());

  test('1. next.config.ts ativa ESLint/TypeScript no build, remove remotePatterns do AI Studio e injeta headers HTTP/CSP', async () => {
    assert.equal(nextConfig.eslint?.ignoreDuringBuilds, false);
    assert.equal(nextConfig.typescript?.ignoreBuildErrors, false);
    assert.equal(nextConfig.poweredByHeader, false);
    assert.equal(nextConfig.images?.remotePatterns, undefined);

    assert.equal(typeof nextConfig.headers, 'function');
    const headerRules = await nextConfig.headers!();
    assert.ok(Array.isArray(headerRules) && headerRules.length > 0);
    const map = new Map(headerRules[0].headers.map((h) => [h.key.toLowerCase(), h.value]));

    assert.equal(map.get('x-frame-options'), 'DENY');
    assert.equal(map.get('x-content-type-options'), 'nosniff');
    assert.equal(map.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(map.get('strict-transport-security')?.includes('max-age=63072000'));
    assert.ok(map.get('permissions-policy')?.includes('camera=()'));

    const csp = map.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("frame-ancestors 'none'"));
    assert.ok(csp.includes("object-src 'none'"));
  });

  test('2. buildAlertEmailHtml escapa HTML (anti-XSS) e inclui rodapé LGPD com finalidade e opt-out', () => {
    const html = buildAlertEmailHtml({
      assunto: 'Alerta <script>alert(1)</script>',
      cliente: 'Empresa & Cia',
      contratoCodigo: 'CT-01',
      pracaAnp: 'Três Lagoas / MS',
      mensagem: 'Gatilho atingido.',
      disparadoPor: 'Automação',
    });

    assert.equal(html.includes('<script>'), false);
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('LGPD'));
    assert.ok(html.includes('13.709/2018'));
    assert.ok(html.includes('opt-out'));
    assert.ok(LGPD_EMAIL_GOVERNANCE_NOTE.includes('descadastramento'));
  });

  test('3. package.json não contém dependências não utilizadas (@google/genai, firebase-tools)', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies?.['@google/genai'], undefined);
    assert.equal(pkg.devDependencies?.['@google/genai'], undefined);
    assert.equal(pkg.dependencies?.['firebase-tools'], undefined);
    assert.equal(pkg.devDependencies?.['firebase-tools'], undefined);
  });

  test('4. Os 13 componentes React órfãos e a duplicata engine/calc_engine.js foram eliminados', () => {
    const removedPaths = [
      'components/AnpChart.tsx',
      'components/AnpHistoryTable.tsx',
      'components/AnpScopeSwitcher.tsx',
      'components/AuditHistoryModal.tsx',
      'components/CalculationMemory.tsx',
      'components/ClientContractSwitcher.tsx',
      'components/ContractBanner.tsx',
      'components/ContractConfigModal.tsx',
      'components/Header.tsx',
      'components/HomologationModal.tsx',
      'components/KpiGrid.tsx',
      'components/RetroactiveCalculator.tsx',
      'components/SensitivityMatrix.tsx',
      'engine/calc_engine.js',
    ];

    for (const rel of removedPaths) {
      assert.equal(
        fs.existsSync(path.join(rootDir, rel)),
        false,
        `Arquivo morto ainda existe: ${rel}`
      );
    }
  });

  test('5. AlertsView possui AbortController e rollback otimista; .env.example e .gitignore documentam e protegem segredos', () => {
    const alertsSrc = fs.readFileSync(path.join(rootDir, 'components/AlertsView.tsx'), 'utf8');
    assert.ok(alertsSrc.includes('AbortController'));
    assert.ok(alertsSrc.includes('setRecipients(previousRecipients)'));
    assert.ok(alertsSrc.includes('Estado revertido.'));

    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf8');
    assert.ok(envExample.includes('ALERT_ADMIN_PIN_HASH='));
    assert.ok(envExample.includes('ADMIN_SESSION_SECRET='));
    assert.ok(envExample.includes('CRON_SECRET='));
    assert.ok(envExample.includes('CONTRACTS_REQUIRE_PIN_FOR_READ='));

    const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
    assert.ok(gitignore.includes('.vercel/'));
    assert.ok(gitignore.includes('.env*'));
    assert.ok(gitignore.includes('!.env.example'));
  });
});
