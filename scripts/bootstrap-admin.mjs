#!/usr/bin/env node
/**
 * Bootstrap seguro do primeiro usuário ADMIN no Supabase Auth + public.perfis_usuario.
 *
 * Uso:
 *   node scripts/bootstrap-admin.mjs --email=admin@empresa.com.br --name="Nome Admin" --password="SenhaForte#2026"
 *
 * Requer NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (ou .env.local).
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(filename) {
  const fullPath = path.join(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

function parseArgs(argv) {
  const result = {};
  for (const arg of argv.slice(2)) {
    const match = arg.match(/^--([^=]+)=(.*)$/);
    if (match) {
      result[match[1]] = match[2];
    }
  }
  return result;
}

async function main() {
  const args = parseArgs(process.argv);
  const email = String(args.email || '').trim().toLowerCase();
  const name = String(args.name || 'Administrador').trim();
  const password = String(args.password || '');

  if (!email || !email.includes('@')) {
    console.error('Erro: informe --email=usuario@dominio.com');
    process.exitCode = 1;
    return;
  }
  if (password.length < 8) {
    console.error('Erro: informe --password com ao menos 8 caracteres.');
    process.exitCode = 1;
    return;
  }

  const rawSupabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!rawSupabaseUrl || !serviceRoleKey) {
    console.error('Erro: NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórias.');
    process.exitCode = 1;
    return;
  }

  let supabaseUrl = rawSupabaseUrl;
  try {
    supabaseUrl = new URL(rawSupabaseUrl).origin;
  } catch {
    console.error(`Erro: NEXT_PUBLIC_SUPABASE_URL inválida: ${rawSupabaseUrl}`);
    process.exitCode = 1;
    return;
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Verifica se o usuário já existe no Supabase Auth
  const { data: listData, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listError) {
    console.error('Erro ao listar usuários:', listError.message);
    process.exitCode = 1;
    return;
  }

  let user = listData.users.find((u) => (u.email || '').toLowerCase() === email);
  if (!user) {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { nome: name },
    });
    if (createError || !created.user) {
      console.error('Erro ao criar usuário:', createError?.message || 'desconhecido');
      process.exitCode = 1;
      return;
    }
    user = created.user;
    console.log(`Usuário criado no Supabase Auth: ${user.email} (${user.id})`);
  } else {
    const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      user_metadata: { nome: name },
    });
    if (updateErr) {
      console.error('Erro ao atualizar senha do usuário existente:', updateErr.message);
      process.exitCode = 1;
      return;
    }
    console.log(`Usuário existente atualizado no Supabase Auth: ${user.email} (${user.id})`);
  }

  const { error: profileError } = await admin.from('perfis_usuario').upsert(
    {
      id: user.id,
      nome: name,
      email,
      perfil: 'ADMIN',
      ativo: true,
      pode_exportar: true,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (profileError) {
    console.error('Erro ao configurar perfil ADMIN em perfis_usuario:', profileError.message);
    process.exitCode = 1;
    return;
  }

  console.log(`Perfil ADMIN ativado com sucesso para ${email}.`);
}

main().catch((err) => {
  console.error('Falha inesperada:', err);
  process.exit(1);
});
