'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import type { UserRole } from '@/lib/sessionCrypto';
import { STORAGE_KEYS, getStoredItem, setStoredItem } from '@/lib/storage';

interface ManagedUser {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  role: UserRole;
  ativo: boolean;
  canExport: boolean;
  ultimoLoginEm: string | null;
  criadoEm?: string | null;
}

interface SecurityAuditItem {
  id: string;
  email: string | null;
  perfil: string | null;
  acao: string;
  recurso: string | null;
  ip_origem: string | null;
  criado_em: string;
  detalhes: Record<string, unknown>;
}

function formatDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return `${dt.toLocaleDateString('pt-BR')} ${dt.toTimeString().slice(0, 5)}`;
}

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const arr = new Uint8Array(14);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

export default function AdminAcessosPage() {
  const [tab, setTab] = useState<'users' | 'audit'>('users');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [logs, setLogs] = useState<SecurityAuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create user form
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [cargo, setCargo] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('GESTOR');
  const [canExport, setCanExport] = useState(true);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true);
  const [creating, setCreating] = useState(false);

  // Audit filters
  const [filterEmail, setFilterEmail] = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const stored = getStoredItem<'dark' | 'light' | null>(STORAGE_KEYS.THEME, null);
      const nextDark =
        stored === 'dark' ||
        (stored !== 'light' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      setIsDark(nextDark);
      document.documentElement.classList.toggle('dark', nextDark);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      setStoredItem(STORAGE_KEYS.THEME, next ? 'dark' : 'light');
      return next;
    });
  };

  const fetchAdminData = useCallback(async (signal?: AbortSignal) => {
    try {
      const [uRes, aRes] = await Promise.all([
        fetch('/api/admin/users', { cache: 'no-store', credentials: 'same-origin', signal }),
        fetch('/api/admin/audit?limit=150', { cache: 'no-store', credentials: 'same-origin', signal }),
      ]);
      const uData = await uRes.json().catch(() => ({}));
      const aData = await aRes.json().catch(() => ({}));
      if (signal?.aborted) return;
      if (uRes.ok && Array.isArray(uData.users)) {
        setUsers(uData.users);
      }
      if (aRes.ok && Array.isArray(aData.logs)) {
        setLogs(aData.logs);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    await fetchAdminData();
  }, [fetchAdminData]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAdminData(controller.signal);
    return () => controller.abort();
  }, [fetchAdminData]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome,
          email,
          cargo,
          password,
          role,
          canExport: role === 'AUDITOR' ? false : canExport,
          sendWelcomeEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'err', text: data?.error || 'Falha ao cadastrar usuário.' });
        return;
      }

      setNome('');
      setEmail('');
      setCargo('');
      setPassword('');
      setRole('GESTOR');
      setCanExport(true);
      setFeedback({
        type: 'ok',
        text: `Usuário ${data.user.email} criado (${data.user.role}). ${
          data.welcomeEmailSent ? 'Convite enviado por e-mail.' : 'Repasse a senha inicial com segurança.'
        }`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Erro de comunicação ao criar usuário.' });
    } finally {
      setCreating(false);
    }
  };

  const handlePatchUser = async (
    id: string,
    patch: Partial<{ role: UserRole; ativo: boolean; canExport: boolean; newPassword: string }>
  ) => {
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'err', text: data?.error || 'Falha ao atualizar usuário.' });
        return;
      }
      setFeedback({ type: 'ok', text: `Permissões de ${data.user.email} atualizadas.` });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Erro de comunicação ao atualizar usuário.' });
    }
  };

  const filteredLogs = logs.filter((log) => {
    if (filterEmail && !(log.email || '').toLowerCase().includes(filterEmail.toLowerCase())) {
      return false;
    }
    if (filterAction && !log.acao.toUpperCase().includes(filterAction.toUpperCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#f4f6f5] dark:bg-[#0b0e0d] text-[#111614] dark:text-[#f1f5f3]">
      <header className="border-b border-[#e3e8e5] dark:border-[#1f2623] bg-white/80 dark:bg-[#121715]/80 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-[22px] w-auto" />
            <span className="text-[#cbd3ce] dark:text-[#2a332f]">/</span>
            <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#167a45] dark:text-[#22a861]" />
              Gestão de Acessos &amp; Auditoria
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
              title={isDark ? 'Modo claro' : 'Modo escuro'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] text-[#56615b] dark:text-[#a8b5ae] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] text-[12.5px] font-medium hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#167a45] hover:bg-[#13683b] text-white text-[12.5px] font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar ao Painel</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-[13px] ${
              feedback.type === 'ok'
                ? 'bg-[#f4fbf7] dark:bg-[#122119] border-[#b9dfc9] dark:border-[#1e4630] text-[#167a45] dark:text-[#6ee7b7]'
                : 'bg-[#fff5f5] dark:bg-[#2a1617] border-[#f5c2c4] dark:border-[#5c2629] text-[#b42318] dark:text-[#fca5a5]'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="inline-flex p-1 rounded-xl bg-[#e4eae6] dark:bg-[#171f1b]">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-2 h-8.5 px-4 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
              tab === 'users'
                ? 'bg-white dark:bg-[#232d28] text-[#111614] dark:text-[#f1f5f3] shadow-xs'
                : 'text-[#56615b] dark:text-[#93a098]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Usuários ({users.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-2 h-8.5 px-4 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
              tab === 'audit'
                ? 'bg-white dark:bg-[#232d28] text-[#111614] dark:text-[#f1f5f3] shadow-xs'
                : 'text-[#56615b] dark:text-[#93a098]'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Trilha de Auditoria ({logs.length})</span>
          </button>
        </div>

        {tab === 'users' ? (
          <div className="space-y-6">
            {/* Invite / Create Form */}
            <section className="rounded-2xl border border-[#e3e8e5] dark:border-[#1f2623] bg-white dark:bg-[#121715] p-5 sm:p-6">
              <div className="mb-4">
                <h2 className="font-[family-name:var(--font-display)] text-[17px] font-semibold">
                  Convidar / Cadastrar Usuário Interno
                </h2>
                <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
                  Todo usuário autenticado passa obrigatoriamente por senha + código de 6 dígitos enviado ao e-mail cadastrado.
                </p>
              </div>

              <form onSubmit={handleCreateUser} className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12px] font-medium mb-1">Nome completo</label>
                  <input
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex.: Maria Silva"
                    className="w-full h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">E-mail corporativo</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="maria@empresa.com.br"
                    className="w-full h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">Cargo (opcional)</label>
                  <input
                    type="text"
                    value={cargo}
                    onChange={(e) => setCargo(e.target.value)}
                    placeholder="Ex.: Gestão Contratual"
                    className="w-full h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[12px] font-medium">Senha inicial (mín. 8 chars)</label>
                    <button
                      type="button"
                      onClick={() => setPassword(generateStrongPassword())}
                      className="text-[11.5px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer"
                    >
                      Gerar forte
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Senha inicial segura"
                    className="w-full h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] font-mono text-[12.5px]"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium mb-1">Perfil de Acesso</label>
                  <select
                    value={role}
                    onChange={(e) => {
                      const next = e.target.value as UserRole;
                      setRole(next);
                      if (next === 'AUDITOR') setCanExport(false);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px]"
                  >
                    <option value="ADMIN">ADMIN (Total + Gestão de Usuários)</option>
                    <option value="GESTOR">GESTOR (Contratos, Tarifas e Alertas)</option>
                    <option value="AUDITOR">AUDITOR (Dados sensíveis travados/mascarados)</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2">
                  <label className="inline-flex items-center gap-2 text-[12.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={role === 'AUDITOR'}
                      checked={role === 'AUDITOR' ? false : canExport}
                      onChange={(e) => setCanExport(e.target.checked)}
                    />
                    <span className={role === 'AUDITOR' ? 'opacity-50' : ''}>
                      Permitir exportação Excel (.xlsx)
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-[12.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendWelcomeEmail}
                      onChange={(e) => setSendWelcomeEmail(e.target.checked)}
                    />
                    <span>Enviar e-mail de convite (SMTP)</span>
                  </label>
                </div>

                <div className="md:col-span-3 flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#167a45] hover:bg-[#13683b] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60"
                  >
                    {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>Cadastrar usuário</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Users Table */}
            <section className="rounded-2xl border border-[#e3e8e5] dark:border-[#1f2623] bg-white dark:bg-[#121715] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#eaeeec] dark:border-[#1f2623]">
                <h2 className="font-[family-name:var(--font-display)] text-[16px] font-semibold">
                  Usuários Cadastrados
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[#f8faf9] dark:bg-[#151c19] text-[11.5px] uppercase tracking-wider text-[#56615b] dark:text-[#89968f]">
                    <tr>
                      <th className="px-4 py-3">Usuário</th>
                      <th className="px-4 py-3">Perfil</th>
                      <th className="px-4 py-3">Exportação</th>
                      <th className="px-4 py-3">Último Login 2FA</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaeeec] dark:divide-[#1f2623]">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium">{u.nome}</div>
                          <div className="text-[12px] text-[#56615b] dark:text-[#89968f] font-mono">
                            {u.email}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={u.role}
                            onChange={(e) =>
                              void handlePatchUser(u.id, { role: e.target.value as UserRole })
                            }
                            className="h-8 px-2 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[12px] font-medium"
                          >
                            <option value="ADMIN">ADMIN</option>
                            <option value="GESTOR">GESTOR</option>
                            <option value="AUDITOR">AUDITOR</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          {u.role === 'AUDITOR' ? (
                            <span className="text-[12px] text-[#c4242a] dark:text-[#f05252] font-medium">
                              Bloqueada (Auditor)
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void handlePatchUser(u.id, { canExport: !u.canExport })
                              }
                              className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer ${
                                u.canExport
                                  ? 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                                  : 'bg-[#f1f5f3] dark:bg-[#1c2320] text-[#56615b] dark:text-[#93a098]'
                              }`}
                            >
                              {u.canExport ? 'Liberada' : 'Bloqueada'}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[#56615b] dark:text-[#93a098]">
                          {formatDateTimeBr(u.ultimoLoginEm)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium ${
                              u.ativo
                                ? 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                                : 'bg-[#fee2e2] dark:bg-[#3a191b] text-[#b42318] dark:text-[#fca5a5]'
                            }`}
                          >
                            {u.ativo ? 'Ativo' : 'Desativado'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              const nextPw = window.prompt(
                                `Digite a nova senha para ${u.email} (mínimo 8 caracteres):`
                              );
                              if (nextPw && nextPw.length >= 8) {
                                void handlePatchUser(u.id, { newPassword: nextPw });
                              }
                            }}
                            className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] text-[12px] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Senha</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePatchUser(u.id, { ativo: !u.ativo })}
                            className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] text-[12px] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] cursor-pointer"
                          >
                            {u.ativo ? (
                              <>
                                <UserX className="w-3.5 h-3.5 text-[#c4242a]" />
                                <span>Desativar</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-[#167a45]" />
                                <span>Reativar</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!loading && users.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[#68736d]">
                          Nenhum usuário encontrado em <code>perfis_usuario</code>.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : (
          <section className="rounded-2xl border border-[#e3e8e5] dark:border-[#1f2623] bg-white dark:bg-[#121715] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#eaeeec] dark:border-[#1f2623] flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={filterEmail}
                onChange={(e) => setFilterEmail(e.target.value)}
                placeholder="Filtrar por e-mail..."
                className="h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px] w-60"
              />
              <input
                type="text"
                value={filterAction}
                onChange={(e) => setFilterAction(e.target.value)}
                placeholder="Filtrar ação (ex: OTP, EXPORT, DENIED)..."
                className="h-9 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px] w-72"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="bg-[#f8faf9] dark:bg-[#151c19] text-[11px] uppercase tracking-wider text-[#56615b] dark:text-[#89968f]">
                  <tr>
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Usuário</th>
                    <th className="px-4 py-3">Perfil</th>
                    <th className="px-4 py-3">Ação</th>
                    <th className="px-4 py-3">Recurso</th>
                    <th className="px-4 py-3">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eaeeec] dark:divide-[#1f2623]">
                  {filteredLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        {formatDateTimeBr(log.criado_em)}
                      </td>
                      <td className="px-4 py-2.5 font-mono">{log.email || '—'}</td>
                      <td className="px-4 py-2.5">{log.perfil || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                            log.acao.includes('DENIED') || log.acao.includes('FALHA') || log.acao.includes('BLOQUEADO')
                              ? 'bg-[#fee2e2] dark:bg-[#3a191b] text-[#b42318] dark:text-[#fca5a5]'
                              : log.acao.includes('EXPORT') || log.acao.includes('DELETE')
                                ? 'bg-[#fef3c7] dark:bg-[#2f2411] text-[#b45309] dark:text-[#f59e0b]'
                                : 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                          }`}
                        >
                          {log.acao}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#56615b] dark:text-[#93a098]">
                        {log.recurso || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#56615b] dark:text-[#93a098]">
                        {log.ip_origem || '—'}
                      </td>
                    </tr>
                  ))}
                  {!loading && filteredLogs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#68736d]">
                        Nenhum evento de auditoria encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
