import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test, beforeEach } from 'node:test';
import { NextRequest } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  authorizeAdminApiRequest,
  checkPinRateLimit,
  hashAdminPinScrypt,
  isAdminPinConfigured,
  issueAdminSessionToken,
  recordPinAttempt,
  resetRateLimitsForTesting,
  revokeAdminSessionToken,
  verifyAdminPinValue,
  verifyAdminSessionToken,
  verifyCronAuthorization,
} from '@/lib/adminSecurity';
import { GET as getAlerts, POST as postAlerts } from '@/app/api/alerts/route';
import { GET as getCronSync } from '@/app/api/cron/anp-sync/route';
import { GET as getSyncAnp, POST as postSyncAnp } from '@/app/api/sync-anp/route';

describe('Task P0-1 — Hardening de PIN, Sessão HttpOnly, Rate Limit, Cron e LGPD', () => {
  beforeEach(() => {
    resetRateLimitsForTesting();
    delete process.env.ALERT_ADMIN_PIN;
    delete process.env.ALERT_ADMIN_PIN_HASH;
    delete process.env.ADMIN_PIN;
    delete process.env.ADMIN_PIN_HASH;
    delete process.env.ADMIN_SESSION_SECRET;
    delete process.env.CRON_SECRET;
  });

  test('1. Fail-closed: rejeita PIN legado "2026" quando nenhuma variável de PIN está definida', async () => {
    assert.equal(isAdminPinConfigured(), false);
    assert.equal(verifyAdminPinValue('2026'), false);
    assert.equal(verifyAdminPinValue(''), false);

    const req = new NextRequest('http://localhost:3000/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', host: 'localhost:3000' },
      body: JSON.stringify({ action: 'verify-pin', pin: '2026' }),
    });
    const res = await postAlerts(req);
    assert.equal(res.status, 503);
  });

  test('2. Hash scrypt (ALERT_ADMIN_PIN_HASH) + segredo HMAC separado do PIN + cookie HttpOnly + logout', async () => {
    const strongPin = '948271';
    process.env.ALERT_ADMIN_PIN_HASH = hashAdminPinScrypt(strongPin);
    process.env.ADMIN_SESSION_SECRET = 'segredo-independente-de-sessao-256-bits-teste';

    assert.equal(isAdminPinConfigured(), true);
    assert.equal(verifyAdminPinValue('2026'), false);
    assert.equal(verifyAdminPinValue(strongPin), true);

    // Verifica que o token emitido NÃO é assinado usando o PIN como chave HMAC
    const issued = issueAdminSessionToken();
    const [payloadB64, sigB64] = issued.token.split('.');
    const forgedWithPin = crypto
      .createHmac('sha256', strongPin)
      .update(payloadB64)
      .digest('base64url');
    assert.notEqual(sigB64, forgedWithPin);
    assert.equal(verifyAdminSessionToken(issued.token).valid, true);

    // Fluxo HTTP POST verify-pin -> emite Set-Cookie HttpOnly; SameSite=strict
    const loginReq = new NextRequest('http://localhost:3000/api/alerts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ action: 'verify-pin', pin: strongPin }),
    });
    const loginRes = await postAlerts(loginReq);
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes(`${ADMIN_SESSION_COOKIE}=`));
    assert.ok(setCookie.toLowerCase().includes('httponly'));
    assert.ok(setCookie.toLowerCase().includes('samesite=strict'));

    // Revogação server-side imediata (logout)
    revokeAdminSessionToken(issued.token);
    assert.equal(verifyAdminSessionToken(issued.token).valid, false);
  });

  test('3. Anti-Brute-Force: bloqueia IP com HTTP 429 após 5 tentativas inválidas', async () => {
    process.env.ALERT_ADMIN_PIN_HASH = hashAdminPinScrypt('739182');
    const ip = '203.0.113.42';

    for (let i = 1; i <= 5; i++) {
      const req = new NextRequest('http://localhost:3000/api/alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': ip,
          host: 'localhost:3000',
        },
        body: JSON.stringify({ action: 'verify-pin', pin: `00000${i}` }),
      });
      const res = await postAlerts(req);
      if (i < 5) {
        assert.equal(res.status, 401);
      } else {
        assert.equal(res.status, 429);
        assert.ok(Number(res.headers.get('retry-after')) > 0);
      }
    }

    // Mesmo com o PIN correto na 6ª tentativa, o IP permanece bloqueado (429)
    assert.equal(checkPinRateLimit(ip).allowed, false);
    const blockedReq = new NextRequest('http://localhost:3000/api/alerts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': ip,
        host: 'localhost:3000',
      },
      body: JSON.stringify({ action: 'verify-pin', pin: '739182' }),
    });
    const blockedRes = await postAlerts(blockedReq);
    assert.equal(blockedRes.status, 429);

    // Outro IP não é afetado
    recordPinAttempt('198.51.100.10', true);
    assert.equal(checkPinRateLimit('198.51.100.10').allowed, true);
  });

  test('4. Proteção LGPD e CSRF em /api/alerts: GET público não vaza PII nem SMTP host', async () => {
    process.env.SMTP_HOST = 'smtp.interno.casagrande.com.br';
    process.env.SMTP_USER = 'alertas@casagrande.com.br';
    process.env.SMTP_PASS = 'segredo';

    const unauthReq = new NextRequest('http://localhost:3000/api/alerts', {
      method: 'GET',
    });
    const unauthRes = await getAlerts(unauthReq);
    const payload = await unauthRes.json();

    assert.equal(unauthRes.status, 200);
    assert.equal(payload.authenticated, false);
    assert.deepEqual(payload.recipients, []);
    assert.deepEqual(payload.history, []);
    assert.deepEqual(payload.smtpInfo, {});

    // Teste de bloqueio CSRF com Origin externo malicioso
    const csrfReq = new NextRequest('http://localhost:3000/api/alerts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'localhost:3000',
        origin: 'https://attacker.evil.example',
      },
      body: JSON.stringify({ action: 'delete-recipient', id: '123' }),
    });
    const csrfRes = await postAlerts(csrfReq);
    assert.equal(csrfRes.status, 403);
    assert.equal(authorizeAdminApiRequest(csrfReq).csrfBlocked, true);
  });

  test('5. Cron e Sync ANP trancados: CRON_SECRET fail-closed, GET /api/sync-anp 405 e POST 401 sem auth', async () => {
    // Sem CRON_SECRET configurado -> 503
    const cronReqNoEnv = new NextRequest('http://localhost:3000/api/cron/anp-sync');
    const cronResNoEnv = await getCronSync(cronReqNoEnv);
    assert.equal(cronResNoEnv.status, 503);

    // Com CRON_SECRET configurado, mas token errado -> 401
    process.env.CRON_SECRET = 'cron-secret-muito-forte-2026-casagrande';
    const cronReqBad = new NextRequest('http://localhost:3000/api/cron/anp-sync', {
      headers: { authorization: 'Bearer token-invalido' },
    });
    const cronResBad = await getCronSync(cronReqBad);
    assert.equal(cronResBad.status, 401);

    // Com token exato -> autorizado na camada de verificação
    const cronReqOk = new NextRequest('http://localhost:3000/api/cron/anp-sync', {
      headers: { authorization: 'Bearer cron-secret-muito-forte-2026-casagrande' },
    });
    assert.equal(verifyCronAuthorization(cronReqOk).authorized, true);

    // GET /api/sync-anp bloqueado contra mutação via GET (405)
    const getSyncRes = await getSyncAnp();
    assert.equal(getSyncRes.status, 405);

    // POST /api/sync-anp sem autenticação -> 401
    const postSyncReq = new NextRequest('http://localhost:3000/api/sync-anp?notify=1', {
      method: 'POST',
      headers: { host: 'localhost:3000' },
    });
    const postSyncRes = await postSyncAnp(postSyncReq);
    assert.equal(postSyncRes.status, 401);
  });
});
