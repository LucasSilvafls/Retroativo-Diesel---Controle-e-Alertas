#!/usr/bin/env node
/**
 * Gerador local de segredos criptográficos para .env.local e Vercel.
 * Uso:
 *   node scripts/generate-env-secrets.mjs <SEU_PIN_FORTE>
 */
import crypto from 'node:crypto';
import readline from 'node:readline';

function buildScryptPinHash(pin) {
  const normalized = String(pin || '').trim();
  if (normalized.length < 6) {
    console.error('Erro: escolha um PIN administrativo com pelo menos 6 caracteres/dígitos.');
    process.exit(1);
  }
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(normalized, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

function printSecrets(pin) {
  const pinHash = buildScryptPinHash(pin);
  const sessionSecret = crypto.randomBytes(32).toString('hex');
  const cronSecret = crypto.randomBytes(32).toString('hex');

  console.log('\n# Copie e cole no seu .env.local (local) e nas variáveis da Vercel (Production/Preview):');
  console.log(`ALERT_ADMIN_PIN_HASH=${pinHash}`);
  console.log(`ADMIN_SESSION_SECRET=${sessionSecret}`);
  console.log(`CRON_SECRET=${cronSecret}\n`);
}

const argPin = process.argv[2];
if (argPin) {
  printSecrets(argPin);
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question('Digite o novo PIN administrativo (mín. 6 caracteres): ', (answer) => {
    rl.close();
    printSecrets(answer);
  });
}
