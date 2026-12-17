import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

const DB_DIR = path.resolve(process.cwd(), 'database');

function readExecutableSql(filename: string): string {
  return fs
    .readFileSync(path.join(DB_DIR, filename), 'utf8')
    .replace(/--.*$/gm, '');
}

describe('Task P0-2 — Hardening de Supabase RLS, Views security_invoker, Locks e LGPD SQL', () => {
  const sqlFiles = fs.readdirSync(DB_DIR).filter((f) => f.endsWith('.sql'));

  test('1. Nenhum arquivo SQL confia em raw_user_meta_data->>perfil nem permite INSERT aberto em historico_anp', () => {
    assert.ok(sqlFiles.length >= 8);
    for (const file of sqlFiles) {
      const content = readExecutableSql(file);
      assert.equal(
        /raw_user_meta_data\s*->>\s*'perfil'/i.test(content),
        false,
        `Escalonamento de privilégio detectado em ${file}`
      );
      assert.equal(
        /ON\s+public\.historico_anp\s+FOR\s+INSERT\s+TO\s+authenticated\s+WITH\s+CHECK\s*\(\s*TRUE\s*\)/i.test(
          content
        ),
        false,
        `Policy permissiva de escrita em historico_anp detectada em ${file}`
      );
    }
  });

  test('2. Trigger prevent_role_self_escalation bloqueia auto-promoção para ADMIN em perfis_usuario', () => {
    for (const file of ['02_rls_politicas.sql', '08_hardening_seguranca_lgpd.sql', '00_migracao_completa.sql']) {
      const sql = readExecutableSql(file);
      assert.ok(sql.includes('prevent_role_self_escalation'), `Ausente em ${file}`);
      assert.ok(
        /BEFORE\s+UPDATE\s+ON\s+public\.perfis_usuario/i.test(sql),
        `Trigger BEFORE UPDATE ausente em ${file}`
      );
    }
  });

  test('3. Todas as funções SECURITY DEFINER possuem SET search_path = public, pg_temp', () => {
    for (const file of ['02_rls_politicas.sql', '03_views_e_funcoes.sql', '08_hardening_seguranca_lgpd.sql', '00_migracao_completa.sql']) {
      const sql = readExecutableSql(file);
      const secDefCount = (sql.match(/SECURITY\s+DEFINER/gi) || []).length;
      const searchPathCount = (sql.match(/SET\s+search_path\s*=\s*public,\s*pg_temp/gi) || []).length;
      assert.ok(secDefCount > 0, `Esperava funções SECURITY DEFINER em ${file}`);
      assert.ok(
        searchPathCount >= secDefCount,
        `Nem todas as funções SECURITY DEFINER em ${file} fixam search_path (${searchPathCount} vs ${secDefCount})`
      );
    }
  });

  test('4. Views analíticas possuem WITH (security_invoker = true), REVOKE anon e desambiguação municipal', () => {
    for (const file of ['03_views_e_funcoes.sql', '00_migracao_completa.sql']) {
      const sql = readExecutableSql(file);
      const invokerMatches = sql.match(/WITH\s*\(\s*security_invoker\s*=\s*true\s*\)/gi) || [];
      assert.equal(invokerMatches.length, 2, `As 2 views devem usar security_invoker em ${file}`);
      assert.ok(sql.includes('REVOKE ALL ON public.vw_painel_gatilhos FROM anon;'));
      assert.ok(sql.includes('REVOKE ALL ON public.vw_historico_reajustes_detalhado FROM anon;'));
      assert.ok(sql.includes('municipio_norm'), `Falta ordenação determinística por município em ${file}`);
    }
  });

  test('5. fn_homologar_reajuste usa FOR UPDATE, valida limites de P1/fator e arredonda tarifas em 2 casas', () => {
    for (const file of ['03_views_e_funcoes.sql', '00_migracao_completa.sql']) {
      const sql = readExecutableSql(file);
      const forUpdateMatches = sql.match(/FOR\s+UPDATE/gi) || [];
      assert.ok(forUpdateMatches.length >= 2, `Falta lock FOR UPDATE em contratos/serviços em ${file}`);
      assert.ok(sql.includes('p_p1_homologado <= 0 OR p_p1_homologado > 50'));
      assert.ok(sql.includes('ROUND(tarifa_vigente * v_fator, 2)'));
    }
  });

  test('6. Migração 08 cria contratos_auditoria append-only, índice único de alertas e funções LGPD', () => {
    const sql08 = readExecutableSql('08_hardening_seguranca_lgpd.sql');
    assert.ok(sql08.includes('CREATE TABLE IF NOT EXISTS public.contratos_auditoria'));
    assert.ok(sql08.includes('uk_alertas_idempotencia_semana'));
    assert.ok(sql08.includes('fn_anonimizar_alertas_antigos_lgpd'));
    assert.ok(sql08.includes('fn_remover_titular_lgpd'));
    assert.ok(sql08.includes('chk_contratos_limites_negocio'));
  });

  test('7. Rota /api/anp-history prioriza ANON_KEY (menor privilégio) e não expõe texto bruto de erro PostgREST', () => {
    const routeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/anp-history/route.ts'),
      'utf8'
    );
    assert.ok(
      routeSrc.includes(
        'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY'
      )
    );
    assert.equal(routeSrc.includes('errText.slice(0, 200)}`'), false);
  });
});
