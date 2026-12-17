# 🛡️ Acompanhamento de Remediação — Auditoria de Segurança, Dados, LGPD e IA

**Projeto:** Retroativo Automático — Casagrande Gestão Contratual  
**Data de Abertura:** 17/12/2026  
**Escopo:** Remediação integral dos achados P0 (na ordem oficial apresentada) e falhas correlatas P1, P2 e P3 identificadas na auditoria técnica.  
**Status Geral:** ✅ 100% Concluído e Verificado (6/6 Tasks Aprovadas)

---

## 📊 Resumo de Progresso das Tasks

| Ordem | Task de Remediação | P0s e Falhas Relacionadas | Status | Verificação |
| :---: | :--- | :--- | :---: | :--- |
| **1** | **Task P0-1:** Trancar Endpoints Públicos, Eliminar PIN `'2026'`, Rate Limit, Sessão HttpOnly e Vazamento LGPD (`/api/alerts`) | Achados `1.2` (P0), `1.3` (P0), `5.1` (P0), `5.2-Cliente` (P2) | ✅ Concluído | `10/10` testes (`test_p0_1_security.ts` + `test_alerts_automation.ts`) + `tsc --noEmit` OK |
| **2** | **Task P0-2:** Fechar Escalonamento `ADMIN` no Supabase RLS, Views `security_invoker`, `search_path` e Locks Transacionais | Achados `2.1` (P0), `2.2` (P0), `2.3` (P1), `2.4-DB` (P1), `5.2-DB` (P2) | ✅ Concluído | `17/17` testes (`test_p0_2_database_rls.ts` + suítes anteriores) OK |
| **3** | **Task P0-3:** Reativar Verificação SSL/TLS no Robô Python, Anti-SSRF, Timeouts/Limites e Hardening CI/Scraper | Achados `3.1` (P0), `3.3` (P1), `3.4` (P2), `1.5-CI` (P2) | ✅ Concluído | `21/21` testes Node + `4/4` testes Python (`bot/test_extract_anp.py`) OK |
| **4** | **Task P0-4:** Extinguir Preços Sintéticos (`MS + R$ 0,02`) e Blindar Exportações `.xlsx` contra Formula/Header Injection e DoS | Achados `3.2` (P0), `1.4` (P1), `4.2` (P1) | ✅ Concluído | `24/24` testes Node + `7/7` estágios Python (`test_excel_extension.py`) OK |
| **5** | **Task P0-5:** Proteger Parâmetros de Contrato no Backend com PIN, Validação de Schema, Fonte Única e Trilha de Auditoria | Achados `1.1` (P0), `2.4-SplitBrain` (P1), `4.1` (P1), `6.2-Engine` (P1) | ✅ Concluído | `30/30` testes Node (`test_p0_5_contracts_pin.ts` + suítes anteriores) + `tsc --noEmit` OK |
| **6** | **Task P1–P3:** Hardening HTTP/CSP, Governança LGPD SMTP, Correção/Limpeza de Código Morto de IA, Dependências e Build Final | Achados `1.5-HTTP` (P2), `4.3` (P3), `5.2-SMTP` (P2), `5.3` (P2), `6.1` (P1), `6.2-DeadCode` (P1), `6.3` (P3) | ✅ Concluído | `41/41` testes Node + suítes Python + `npm run lint` + `npm run build` OK |

---

## 📋 Detalhamento Completo de Todos os Achados e Checklist de Correção

### 🔴 TASK 1 (Ordem P0-1): Endpoints Públicos, PIN Administrativo, Rate Limiting e Vazamento LGPD
- [x] **[P0 — Achado 1.2]** Remover fallback hardcoded `'2026'` e `'casagrande-alerts-local-secret'` em `lib/alertsServer.ts`; implementar modo *fail-closed* quando o PIN não estiver configurado (`lib/adminSecurity.ts`).
- [x] **[P0 — Achado 1.2]** Suportar verificação criptográfica via `scrypt` (`ALERT_ADMIN_PIN_HASH`) e comparação em tempo constante por digest SHA-256 (eliminando vazamento do comprimento do PIN), com segredo HMAC separado via HKDF (`ADMIN_SESSION_SECRET`).
- [x] **[P0 — Achado 1.2]** Emitir sessão administrativa via cookie `HttpOnly; Secure; SameSite=Strict` com suporte a revogação server-side (logout real por `jti`) e *rate limiting* / bloqueio temporário por IP (`429` + `Retry-After`) contra força bruta.
- [x] **[P0 — Achado 1.3]** Tornar `CRON_SECRET` obrigatório (*fail-closed*) em `app/api/cron/anp-sync/route.ts` com comparação em tempo constante; exigir autorização administrativa/cron em `app/api/sync-anp/route.ts`, remover mutação via `GET /api/sync-anp` (`405`) e impedir disparo SMTP `?notify=1` sem autorização.
- [x] **[P0 — Achado 5.1]** Fechar vazamento público LGPD em `GET /api/alerts`: ocultar `recipients` (nomes, e-mails, cargos), `history` e `smtpInfo` para requisições não autenticadas; restringir `POST /api/alerts/send` exclusivamente a destinatários cadastrados e ativos (bloqueando *open email relay*).
- [x] **[P2 — Achado 5.2 (Cliente)]** Eliminar cache de dados pessoais (`ALERTS_RECIPIENTS` e `ALERTS_HISTORY`) do `localStorage` do navegador em `components/AlertsView.tsx` e `lib/storage.ts` (com rotina ativa de expurgo `purgeSensitiveBrowserStorage`).
- [x] **Verificação Task 1:** Suíte automatizada `tests/test_p0_1_security.ts` + `tests/test_alerts_automation.ts` (`10/10` testes aprovados) e `tsc --noEmit` sem erros.

---

### 🔴 TASK 2 (Ordem P0-2): Supabase RLS, Escalonamento de Privilégio, Views e Integridade Transacional
- [x] **[P0 — Achado 2.1]** Corrigir `public.handle_novo_usuario()` para atribuir estaticamente `'ANALISTA'` (ignorando `raw_user_meta_data->>'perfil'`) e criar trigger `BEFORE UPDATE ON public.perfis_usuario` (`prevent_role_self_escalation`) impedindo auto-promoção da coluna `perfil`.
- [x] **[P0 — Achado 2.2]** Remover policy permissiva `FOR INSERT TO authenticated WITH CHECK (TRUE)` em `public.historico_anp` (restringindo escrita a `ADMIN`/`service_role`), definir policies explícitas para `alertas_destinatarios`, `alertas_historico` e nova tabela append-only `contratos_auditoria`, e priorizar `NEXT_PUBLIC_SUPABASE_ANON_KEY` em leituras públicas de `historico_anp`.
- [x] **[P1 — Achado 2.3]** Recriar views `vw_painel_gatilhos` e `vw_historico_reajustes_detalhado` com `WITH (security_invoker = true)`, revogar acesso `anon`, corrigir seleção determinística por `municipio` (`municipio_norm`) em `vw_painel_gatilhos` e definir `SET search_path = public, pg_temp` em todas as funções `SECURITY DEFINER`.
- [x] **[P1 — Achado 2.4 (Banco)]** Adicionar lock pessimista `FOR UPDATE` e validação de domínio (`0 < P1 <= 50`, `0.5 < fator <= 3.0`) em `fn_homologar_reajuste`; criar índice `UNIQUE` parcial `uk_alertas_idempotencia_semana` em `alertas_historico` contra *race condition* de disparos concorrentes; sanitizar erros internos PostgREST nas respostas HTTP `502`.
- [x] **[P2 — Achado 5.2 (Banco)]** Criar funções SQL de retenção/anonimização (`public.fn_anonimizar_alertas_antigos_lgpd`) e eliminação de titular (`public.fn_remover_titular_lgpd`) em `database/08_hardening_seguranca_lgpd.sql`.
- [x] **Verificação Task 2:** Migração `database/08_hardening_seguranca_lgpd.sql` criada, scripts `00`, `02`, `03`, `07` sincronizados e verificados por `tests/test_p0_2_database_rls.ts` (`7/7` asserções SQL/API aprovadas).

---

### 🔴 TASK 3 (Ordem P0-3): SSL/TLS no Robô Python, Anti-SSRF, Timeouts e Resiliência de Coleta
- [x] **[P0 — Achado 3.1]** Remover todas as 4 ocorrências de `ssl.CERT_NONE` e `check_hostname = False` em `bot/extract_anp.py`, exigindo verificação estrita de certificado TLS/CA (`ssl.CERT_REQUIRED`, `TLS >= 1.2`) tanto para `gov.br` quanto para o Supabase.
- [x] **[P1 — Achado 3.3]** Validar estritamente URLs extraídas em `app/api/sync-anp/route.ts` e `bot/extract_anp.py` (`https://www.gov.br/anp/...`, bloqueio de redirects externos via `SafeAnpRedirectHandler` e checagem pós-fetch), impor timeouts (`AbortSignal.timeout(15000)`), limite máximo de `10 MB` por download, *retry* com *exponential backoff* e validação de assinatura mágica ZIP (`PK`) antes do parsing.
- [x] **[P2 — Achado 3.4]** Remover `header_row = 10` fixo em `bot/extract_anp.py` (usando detecção dinâmica `_detect_header_row` nas primeiras 30 linhas), validar invariantes numéricos dos preços extraídos (`2.0 <= preco_medio <= 25.0` e `preco_minimo <= preco_medio <= preco_maximo`), dinamizar ano-alvo (`ANP_TARGET_YEAR` / `datetime.now().year`) e desacoplar horário do GitHub Actions (`30 12 * * 1,5`) em relação ao Vercel Cron.
- [x] **[P2 — Achado 1.5 (CI)]** Remover `eval $CMD` em `.github/workflows/anp-bot.yml`, validando `INPUT_MODE` com `case` estrito e executando `python bot/extract_anp.py "${ARGS[@]}"` com `permissions: contents: read`.
- [x] **Verificação Task 3:** Execução de `bot/test_extract_anp.py` (`4/4` OK) e `tests/test_p0_3_bot_ssrf.ts` (`4/4` OK, `21/21` no acumulado).

---

### 🔴 TASK 4 (Ordem P0-4): Extinção de Preços Sintéticos (`MS + R$ 0,02`) e Segurança nas Exportações `.xlsx`
- [x] **[P0 — Achado 3.2]** Remover a fabricação silenciosa de preços de Três Lagoas (`MS + 0.02`) em `app/api/sync-anp/route.ts` e `bot/extract_anp.py` (retornando `null` + aviso explícito quando o município não constar no boletim oficial), e substituir os deltas sintéticos em `lib/excelExport.ts` e `engine/export_excel_openpyxl.py` pela série real de Três Lagoas.
- [x] **[P1 — Achado 1.4]** Exigir autorização administrativa nas rotas `/api/export-anp` e `/api/export-excel`, validar parâmetros (`ano`, `baseP0`, `threshold`, `cliente`, `fase` via `validateExportParameters`), sanitizar `Content-Disposition` (`sanitizeDownloadFilename`), limitar payload a 300 registros enviados via `stdin` (`--stdin-json`) e impor `timeout` de `12s` no subprocesso Python (`lib/exportPythonBridge.ts`).
- [x] **[P1 — Achado 4.2]** Implementar sanitização contra *Spreadsheet / CSV / XLSX Formula Injection* (`sanitizeSpreadsheetText` / `set_safe_text_cell` neutralizando prefixos `=`, `+`, `-`, `@` e forçando `data_type = 's'`) em `engine/export_excel_openpyxl.py`, `lib/export-xlsx.ts` e `lib/excelExport.ts`.
- [x] **Verificação Task 4:** Execução de `tests/test_excel_extension.py` (`7/7` estágios OK) e `tests/test_p0_4_integrity_exports.ts` (`24/24` testes Node acumulados OK).

---

### 🔴 TASK 5 (Ordem P0-5): Proteção de Parâmetros de Contrato no Backend com PIN, Fonte Única e Auditoria
- [x] **[P0 — Achado 1.1]** Criar API backend `app/api/contracts/route.ts` exigindo token/cookie administrativo validado por PIN no servidor para qualquer criação, edição, exclusão, restauração ou homologação contratual, com validação determinística de limites de negócio e gravação de trilha de auditoria (`operador`, `acao`, `ip`, `user_agent`, `valor_anterior`, `valor_novo`, `timestamp`).
- [x] **[P1 — Achado 2.4 (Split-Brain) & Achado 4.1]** Integrar `WorkspaceApp.tsx` e `ContractsView.tsx` à API `/api/contracts` (exigindo desbloqueio por PIN antes de mutações contratuais, sincronizando com o Supabase como fonte única compartilhada com o motor de alertas e removendo a exposição não autorizada de contratos no cliente).
- [x] **[P1 — Achado 6.2 (Engine)]** Alinhar `computeTariffMemory` (`lib/contracts-data.ts`) com o motor paramétrico oficial para suportar `triggerType` (`BRUTO` / `PONDERADO`) e `customMultiplier`, eliminando divergências matemáticas.
- [x] **Verificação Task 5:** Testes automatizados da API `/api/contracts` e do motor paramétrico (`tests/test_p0_5_contracts_pin.ts`) verificando bloqueio `401` sem PIN, rejeição `400` de parâmetros fora dos limites contratuais, registro de auditoria com IP/diff e paridade matemática `BRUTO`/`PONDERADO` (`30/30` testes aprovados).

---

### 🟠 TASK 6: Hardening HTTP/CSP, Governança LGPD SMTP, Limpeza de Código Morto de IA e Validação Global
- [x] **[P2 — Achado 1.5 (HTTP)]** Configurar headers de segurança HTTP (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `poweredByHeader: false`) em `next.config.ts`.
- [x] **[P1 — Achado 6.1]** Habilitar `eslint.ignoreDuringBuilds: false`, remover `remotePatterns` residuais do AI Studio em `next.config.ts` e corrigir `bot/upload_handler.py` para usar `SupabaseSync` e métodos reais existentes (`OfficialANPParser` + parser CSV stdlib).
- [x] **[P1 — Achado 6.2 (Dead Code) & P3 — Achado 6.3]** Remover os 13 componentes React órfãos sem uso em `components/`, a duplicata `engine/calc_engine.js` (unificando `engine/test_calc_engine.mjs` com `engine/calc_engine.ts`) e as dependências não utilizadas (`@google/genai`, `firebase-tools`) em `package.json`.
- [x] **[P2 — Achado 5.2 (SMTP) & 5.3]** Adicionar nota de finalidade/governança LGPD e instrução de *opt-out* (`LGPD_EMAIL_GOVERNANCE_NOTE`) nos e-mails gerados por `buildAlertEmailHtml` e texto puro (`lib/alertsServer.ts`), e atualizar `.gitignore` / `.env.example`.
- [x] **[P3 — Achado 4.3]** Implementar rollback de estado em falhas de API nas ações otimistas (`setRecipients(previousRecipients)`) e `AbortController` em `components/AlertsView.tsx`.
- [x] **Verificação Final Global:** Todas as suítes TypeScript/Node (`41/41` testes em 8 suítes), Python (`bot/test_extract_anp.py` `5/5`, `tests/test_excel_extension.py` `7/7`, `engine/test_calc_engine.py` `9/9`, `tests/test_e2e_homologacao.py`), `npm run lint` (`0` erros/avisos) e `npm run build` de produção (`Next.js 15.5.29` com ESLint + TypeScript estritos) executados e aprovados.

---

## ✅ Parecer Final de Conformidade Pós-Remediação

1. **Superfície de Ataque, Autenticação & PIN Contratual (Task 1 & Task 5):** `100% Remediado` — Eliminados todos os segredos hardcoded (`'2026'`, `'casagrande-alerts-local-secret'`), implantado modo *fail-closed*, hashing `scrypt`, sessão HMAC separada via HKDF em cookie `HttpOnly; Secure; SameSite=Strict`, *rate limiting* anti-força bruta (`429`), bloqueio CSRF e autorização obrigatória por PIN no backend para contratos, alertas, sincronização ANP e exportações `.xlsx`, com trilha de auditoria imutável (`operador`, `ip_origem`, `user_agent`, `valores_anteriores`, `valores_novos`, `criado_em`).
2. **Banco de Dados, RLS & Integridade Transacional (Task 2):** `100% Remediado` — Bloqueado escalonamento de privilégio para `ADMIN` via `raw_user_meta_data` e auto-update em `perfis_usuario`, fechada escrita aberta em `historico_anp`, aplicado `WITH (security_invoker = true)` + `REVOKE anon` + filtro municipal determinístico nas views, `SET search_path = public, pg_temp` em todas as funções `SECURITY DEFINER`, `FOR UPDATE` em `fn_homologar_reajuste` e índice único de idempotência semanal em `alertas_historico`.
3. **Robô Extrator ANP & Integridade de Preços (Task 3 & Task 4):** `100% Remediado` — Reativada validação estrita TLS/CA (`ssl.CERT_REQUIRED`, `TLS >= 1.2`), implementada allowlist anti-SSRF (`https://www.gov.br/anp/...` + bloqueio de redirects), teto de `10 MB`, *retry* com *backoff*, detecção dinâmica de cabeçalho, extinção total de preços sintéticos (`MS + R$ 0,02`) e eliminação de `eval $CMD` no GitHub Actions.
4. **Frontend TypeScript, Exportações & Código Gerado por IA (Task 4, Task 5 & Task 6):** `100% Remediado` — Carteira comercial estática removida do bundle cliente, neutralização anti-*Formula Injection* (`CWE-1236`) e anti-*Header Injection* (`CWE-113`) em todas as exportações `.xlsx`, unificação matemática do motor `BRUTO`/`PONDERADO`, headers HTTP/CSP configurados, `upload_handler.py` corrigido e 14 arquivos mortos + 2 dependências órfãs removidos.
5. **Privacidade & Governança LGPD (Task 1, Task 2 & Task 6):** `100% Remediado` — Fechado vazamento público de PII em `/api/alerts`, bloqueado *open email relay*, expurgado cache de PII/contratos do `localStorage`, incluída nota de governança/opt-out LGPD nos alertas SMTP e disponibilizadas rotinas SQL de retenção/anonimização (`fn_anonimizar_alertas_antigos_lgpd`) e exclusão de titular (`fn_remover_titular_lgpd`).
