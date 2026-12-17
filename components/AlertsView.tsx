'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import type {
  AlertLogEntry,
  AlertRecipient,
  AlertType,
  AlertsStatusPayload,
} from '@/lib/alertsTypes';
import {
  AnpScopeData,
  Contract,
  TariffComputation,
  computeTariffMemory,
  formatBrl,
  formatDec,
  formatSignedPct,
  getContractEffectiveAnpScope,
  isContractVigenciaAtiva,
} from '@/lib/contracts-data';
import {
  cardRevealVariants,
  getTableRowTransition,
  headerRevealVariants,
  tabContainerVariants,
  tableRowAnimate,
  tableRowInitial,
} from '@/lib/motion-presets';
import { purgeSensitiveBrowserStorage } from '@/lib/storage';

interface AlertsViewProps {
  contracts: Contract[];
  activeContract: Contract;
  anp: AnpScopeData;
  baseAnpScope: AnpScopeData;
  calc: TariffComputation;
  onNotify: (msg: string) => void;
  onAuthChange?: (authenticated: boolean) => void;
}

// Sessão administrativa gerenciada exclusivamente por cookie HttpOnly no servidor

function buildDefaultAlertDraft(
  contract: Contract,
  anp: AnpScopeData,
  calc: TariffComputation,
  tipo: AlertType
): { subject: string; message: string } {
  if (tipo === 'GATILHO_CONTRATUAL') {
    return {
      subject: `[Gatilho Contratual] ${contract.client} · ${contract.shortCode} (${formatSignedPct(calc.grossPct, 2)})`,
      message: [
        `Prezado(a),`,
        ``,
        `O monitoramento oficial ANP (${anp.regionLabel}, coleta ${anp.collectionDate}) registrou variação acumulada de ${formatSignedPct(calc.grossPct, 2)} no Diesel S-10 frente à base contratual P0.`,
        ``,
        `• Contrato: ${contract.code} (${contract.phase})`,
        `• Preço Base P0: ${formatBrl(contract.p0)}/L (${contract.p0Date})`,
        `• Preço Atual ANP (P1): ${formatBrl(anp.p1)}/L`,
        `• Limiar do Gatilho: +${formatDec(calc.thPct, 1)}% (${formatBrl(calc.triggerPrice)}/L)`,
        `• Repasse Proporcional (Peso ${formatDec(contract.w * 100, 2)}%): ${formatSignedPct(calc.netPct, 2)} (Fator ×${formatDec(calc.mult, 4)})`,
        `• Tarifa Prancha: ${formatBrl(contract.prancha)}/km → ${formatBrl(calc.rp)}/km`,
        `• Tarifa Plataforma: ${formatBrl(contract.plat)}/km → ${formatBrl(calc.rl)}/km`,
      ].join('\n'),
    };
  }

  if (tipo === 'RESUMO_ANP') {
    return {
      subject: `[Boletim ANP] Diesel S-10 ${anp.shortLabel} · ${formatBrl(anp.p1)}/L (${anp.collectionDate})`,
      message: [
        `Boletim semanal oficial da ANP atualizado no sistema Retroativo Automático:`,
        ``,
        `• Praça: ${anp.sourceLabel}`,
        `• Coleta: ${anp.collectionDate}`,
        `• Preço Médio S-10: ${formatBrl(anp.p1)}/L`,
        `• Referência ${contract.shortCode}: P0 ${formatBrl(contract.p0)}/L | ΔD ${formatSignedPct(calc.grossPct, 2)}`,
      ].join('\n'),
    };
  }

  return {
    subject: `[Teste de Alerta] ${contract.shortCode} · ${anp.shortLabel}`,
    message: `Mensagem de teste de integração SMTP e registro de auditoria para o contrato ${contract.code} (${contract.client}).`,
  };
}

function formatDateTimeBr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return `${dt.toLocaleDateString('pt-BR')} ${dt.toTimeString().slice(0, 5)}`;
}

export function AlertsView({
  contracts,
  activeContract,
  anp,
  baseAnpScope,
  calc,
  onNotify,
  onAuthChange,
}: AlertsViewProps) {
  const prefersReduced = useReducedMotion();
  const baseId = useId();

  // Server status
  const [loading, setLoading] = useState(true);
  const [supabaseTablesReady, setSupabaseTablesReady] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(false);

  // Admin PIN unlock state (mantido via cookie HttpOnly no servidor)
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  // Recipients & History
  const [recipients, setRecipients] = useState<AlertRecipient[]>([]);
  const [history, setHistory] = useState<AlertLogEntry[]>([]);

  // Add recipient form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newTriggerOpt, setNewTriggerOpt] = useState(true);
  const [newWeeklyOpt, setNewWeeklyOpt] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [addingRecipient, setAddingRecipient] = useState(false);

  // Dispatch composer
  const [alertType, setAlertType] = useState<AlertType>(
    calc.trig ? 'GATILHO_CONTRATUAL' : 'RESUMO_ANP'
  );
  const defaultDraft = useMemo(
    () => buildDefaultAlertDraft(activeContract, anp, calc, alertType),
    [activeContract, anp, calc, alertType]
  );
  const composerKey = `${activeContract.id}|${anp.key}|${alertType}`;
  const [composerOverride, setComposerOverride] = useState<{
    key: string;
    subject: string;
    message: string;
  } | null>(null);
  const subject =
    composerOverride?.key === composerKey ? composerOverride.subject : defaultDraft.subject;
  const message =
    composerOverride?.key === composerKey ? composerOverride.message : defaultDraft.message;

  const [senderName, setSenderName] = useState('Gestão Contratual (GC)');
  const [deselectedEmails, setDeselectedEmails] = useState<string[]>([]);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [runningAutoCheck, setRunningAutoCheck] = useState(false);

  const selectedEmails = useMemo(
    () =>
      recipients
        .filter((r) => r.ativo && !deselectedEmails.includes(r.email))
        .map((r) => r.email),
    [recipients, deselectedEmails]
  );

  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const statusAbortRef = useRef<AbortController | null>(null);

  const applyAlertsPayload = useCallback((data: AlertsStatusPayload) => {
    const authenticated = Boolean(data.authenticated);
    setIsUnlocked(authenticated);
    onAuthChange?.(authenticated);
    setSupabaseTablesReady(Boolean(data.supabaseTablesReady));
    setSmtpConfigured(Boolean(data.smtpConfigured));
    setPinConfigured(Boolean(data.pinConfigured));

    if (authenticated && data.supabaseTablesReady) {
      setRecipients(data.recipients || []);
      setHistory(data.history || []);
    } else if (!authenticated) {
      setRecipients([]);
      setHistory([]);
    }
  }, [onAuthChange]);

  const loadAlertsStatus = useCallback(async () => {
    statusAbortRef.current?.abort();
    const controller = new AbortController();
    statusAbortRef.current = controller;
    setLoading(true);
    try {
      const res = await fetch('/api/alerts', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      const data = (await res.json()) as AlertsStatusPayload;
      if (!controller.signal.aborted) {
        applyAlertsPayload(data);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [applyAlertsPayload]);

  // Initial hydration + expurgo LGPD de PII legada em localStorage/sessionStorage
  useEffect(() => {
    purgeSensitiveBrowserStorage();
    const controller = new AbortController();
    statusAbortRef.current = controller;

    fetch('/api/alerts', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((res) => res.json() as Promise<AlertsStatusPayload>)
      .then((data) => {
        if (!controller.signal.aborted) {
          applyAlertsPayload(data);
        }
      })
      .catch(() => {
        // Falha silenciosa de rede inicial
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [applyAlertsPayload]);

  const triggeredContracts = useMemo(() => {
    return contracts
      .filter((ct) => isContractVigenciaAtiva(ct))
      .map((ct) => {
        const effective = getContractEffectiveAnpScope(baseAnpScope, ct);
        const itemCalc = computeTariffMemory(ct, effective.p1);
        return { ct, effective, itemCalc };
      })
      .filter((item) => item.itemCalc.trig);
  }, [contracts, baseAnpScope]);

  const handleUnlockPin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Informe o PIN administrativo.');
      pinInputRef.current?.focus();
      return;
    }
    setVerifyingPin(true);
    setPinError(null);
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify-pin', pin: pinInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setPinError(data?.error || 'PIN administrativo incorreto.');
        pinInputRef.current?.focus();
        return;
      }
      setIsUnlocked(true);
      setPinInput('');
      await loadAlertsStatus();
      onNotify('Painel de alertas desbloqueado.');
    } catch {
      setPinError('Erro ao validar PIN no servidor.');
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleLockSession = async () => {
    try {
      await fetch('/api/alerts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // Ignora erro de rede local ao bloquear UI
    }
    setIsUnlocked(false);
    onAuthChange?.(false);
    setRecipients([]);
    setHistory([]);
    onNotify('Sessão administrativa encerrada.');
  };

  const handleTokenExpired = () => {
    setIsUnlocked(false);
    onAuthChange?.(false);
    setRecipients([]);
    setHistory([]);
    onNotify('Sessão expirada. Informe o PIN administrativo novamente.');
  };

  const handleAddRecipient = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isUnlocked) return;

    const trimmedName = newName.trim();
    const trimmedEmail = newEmail.trim().toLowerCase();
    if (!trimmedName) {
      setFormError('Informe o nome do destinatário.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Informe um e-mail válido (ex: nome@empresa.com.br).');
      return;
    }

    setAddingRecipient(true);
    setFormError(null);
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-recipient',
          nome: trimmedName,
          email: trimmedEmail,
          cargo: newRole.trim() || null,
          receber_gatilho: newTriggerOpt,
          receber_resumo_semanal: newWeeklyOpt,
        }),
      });

      if (res.status === 401) {
        handleTokenExpired();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFormError(data?.error || 'Não foi possível adicionar o destinatário.');
        return;
      }

      if (data.supabaseTablesReady && data.recipient) {
        setRecipients((prev) => [data.recipient as AlertRecipient, ...prev]);
      } else {
        if (recipients.some((r) => r.email.toLowerCase() === trimmedEmail)) {
          setFormError('Este e-mail já está cadastrado na lista.');
          return;
        }
        const localRec: AlertRecipient = {
          id: `local-${Date.now().toString(36)}`,
          nome: trimmedName,
          email: trimmedEmail,
          cargo: newRole.trim() || null,
          receber_gatilho: newTriggerOpt,
          receber_resumo_semanal: newWeeklyOpt,
          ativo: true,
          criado_em: new Date().toISOString(),
        };
        setRecipients((prev) => [localRec, ...prev]);
      }

      setNewName('');
      setNewEmail('');
      setNewRole('');
      onNotify(`Destinatário ${trimmedEmail} adicionado.`);
    } catch {
      setFormError('Falha ao comunicar com a API de alertas.');
    } finally {
      setAddingRecipient(false);
    }
  };

  const handleToggleRecipient = async (
    rec: AlertRecipient,
    field: 'ativo' | 'receber_gatilho' | 'receber_resumo_semanal'
  ) => {
    if (!isUnlocked) return;
    const nextValue = !rec[field];
    const previousRecipients = recipients;

    setRecipients((prev) =>
      prev.map((item) => (item.id === rec.id ? { ...item, [field]: nextValue } : item))
    );

    if (rec.id.startsWith('local-') || !supabaseTablesReady) {
      return;
    }

    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle-recipient',
          id: rec.id,
          [field]: nextValue,
        }),
      });
      if (res.status === 401) {
        handleTokenExpired();
        return;
      }
      if (!res.ok) {
        setRecipients(previousRecipients);
        onNotify('Falha ao atualizar destinatário no banco. Estado revertido.');
      }
    } catch {
      setRecipients(previousRecipients);
      onNotify('Erro de conexão ao atualizar destinatário. Estado revertido.');
    }
  };

  const handleDeleteRecipient = async (rec: AlertRecipient) => {
    if (!isUnlocked) return;
    const previousRecipients = recipients;

    setRecipients((prev) => prev.filter((item) => item.id !== rec.id));

    if (!rec.id.startsWith('local-') && supabaseTablesReady) {
      try {
        const res = await fetch('/api/alerts', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete-recipient',
            id: rec.id,
          }),
        });
        if (res.status === 401) {
          handleTokenExpired();
          return;
        }
        if (!res.ok) {
          setRecipients(previousRecipients);
          onNotify('Falha ao remover destinatário no banco. Estado revertido.');
          return;
        }
      } catch {
        setRecipients(previousRecipients);
        onNotify('Erro de conexão ao remover destinatário. Estado revertido.');
        return;
      }
    }

    onNotify(`Destinatário ${rec.email} removido.`);
  };

  const handleSendAlert = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isUnlocked) return;
    if (selectedEmails.length === 0) {
      onNotify('Selecione pelo menos um destinatário ativo.');
      return;
    }

    setSendingAlert(true);
    try {
      const res = await fetch('/api/alerts/send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: alertType,
          contratoCodigo: activeContract.code,
          cliente: activeContract.client,
          pracaAnp: anp.regionLabel,
          assunto: subject,
          mensagem: message,
          disparadoPor: senderName.trim() || 'Gestão Contratual',
          recipientEmails: selectedEmails,
          details: {
            p0: activeContract.p0,
            p1: anp.p1,
            grossPct: Number(calc.grossPct.toFixed(2)),
            netPct: Number(calc.netPct.toFixed(2)),
            trig: calc.trig,
          },
        }),
      });

      if (res.status === 401) {
        handleTokenExpired();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (data?.log) {
        setHistory((prev) => [data.log as AlertLogEntry, ...prev]);
      }

      if (!res.ok || !data?.success) {
        onNotify(data?.error || 'Falha ao disparar alerta.');
        return;
      }

      onNotify(data.message || 'Alerta processado com sucesso.');
    } catch {
      onNotify('Não foi possível conectar ao endpoint de envio.');
    } finally {
      setSendingAlert(false);
    }
  };

  const handleRunAutoCheck = async () => {
    if (!isUnlocked || runningAutoCheck) return;
    setRunningAutoCheck(true);
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run-auto-check' }),
      });

      if (res.status === 401) {
        handleTokenExpired();
        return;
      }

      const data = await res.json().catch(() => ({}));
      const summary = data?.summary;
      if (!res.ok || !data?.success || !summary) {
        onNotify(data?.error || 'Falha ao executar rotina automática.');
        return;
      }

      const newLogs = Array.isArray(summary.dispatchedLogs)
        ? (summary.dispatchedLogs as AlertLogEntry[])
        : [];
      if (newLogs.length > 0) {
        setHistory((prev) => [...newLogs, ...prev]);
      }

      if (summary.skippedReason) {
        onNotify(summary.skippedReason);
      } else if (newLogs.length > 0) {
        onNotify(
          `Rotina automática: ${newLogs.length} alerta(s) processado(s) para ${summary.contractsEvaluated} contrato(s).`
        );
      } else if (Array.isArray(summary.skippedDuplicates) && summary.skippedDuplicates.length > 0) {
        onNotify(
          `Rotina automática: semana já notificada (${summary.skippedDuplicates.length} duplicidade(s) evitada(s)).`
        );
      } else {
        onNotify(
          `Rotina automática concluída (${summary.contractsEvaluated} contrato(s) avaliado(s)).`
        );
      }
    } catch {
      onNotify('Não foi possível executar a avaliação automática.');
    } finally {
      setRunningAutoCheck(false);
    }
  };

  const inputClass =
    'w-full h-9 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#848f89] focus:outline-2 focus:outline-[#167a45] focus:border-transparent transition-colors disabled:opacity-55';

  return (
    <motion.div
      variants={tabContainerVariants}
      initial={prefersReduced ? false : 'hidden'}
      animate="visible"
      className="space-y-6"
    >
      {/* Header */}
      <motion.div
        variants={headerRevealVariants}
        className="flex flex-col xl:flex-row xl:items-start justify-between gap-4 pb-5 border-b border-[#eaeeec] dark:border-[#1f2623]"
      >
        <div className="space-y-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="font-[family-name:var(--font-display)] text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-[#111614] dark:text-[#f1f5f3] [text-wrap:balance]">
              Alertas por e-mail e gatilhos
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium ${
                isUnlocked
                  ? 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                  : 'bg-[#eef2ef] dark:bg-[#1b221e] text-[#56615b] dark:text-[#93a098]'
              }`}
            >
              {isUnlocked ? (
                <Unlock className="w-3 h-3" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              <span>
                {isUnlocked ? 'Administração desbloqueada' : 'Somente leitura (PIN necessário)'}
              </span>
            </span>
          </div>
          <p className="text-[14px] leading-[21px] text-[#56615b] dark:text-[#93a098]">
            Gerencie destinatários autorizados, desbloqueie ações críticas via PIN administrativo e dispare notificações de gatilho contratual via SMTP com auditoria no Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAlertsStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[12.5px] font-medium text-[#111614] dark:text-[#f1f5f3] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar status</span>
          </button>

          {isUnlocked && (
            <button
              type="button"
              onClick={() => void handleRunAutoCheck()}
              disabled={runningAutoCheck}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#9fd4b6] dark:border-[#24593d] bg-[#e8f5ee] dark:bg-[#152d21] hover:opacity-90 text-[12.5px] font-medium text-[#167a45] dark:text-[#22a861] cursor-pointer disabled:opacity-60"
            >
              <Clock className={`w-3.5 h-3.5 ${runningAutoCheck ? 'animate-spin' : ''}`} />
              <span>{runningAutoCheck ? 'Avaliando...' : 'Avaliar rotina automática'}</span>
            </button>
          )}

          {isUnlocked && (
            <button
              type="button"
              onClick={handleLockSession}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[12.5px] font-medium text-[#56615b] dark:text-[#a8b5ae] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Bloquear sessão</span>
            </button>
          )}
        </div>
      </motion.div>

      {/* PIN Unlock Card (when locked) */}
      {!isUnlocked && (
        <motion.section
          variants={cardRevealVariants}
          aria-labelledby={`${baseId}-pin-heading`}
          className="rounded-xl border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#121715] p-5 sm:p-6"
        >
          <form
            onSubmit={handleUnlockPin}
            className="flex flex-col md:flex-row md:items-end justify-between gap-4"
          >
            <div className="space-y-1 max-w-xl">
              <div className="inline-flex items-center gap-2 text-[14.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                <KeyRound className="w-4 h-4 text-[#167a45] dark:text-[#22a861]" />
                <h2 id={`${baseId}-pin-heading`}>
                  Desbloqueio administrativo por PIN
                </h2>
              </div>
              <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
                Informe o PIN administrativo para visualizar/gerenciar destinatários e disparar e-mails de alerta.{' '}
                {!pinConfigured && (
                  <span className="text-[#c4242a] dark:text-[#f05252] font-medium">
                    (Bloqueado em modo seguro: configure ALERT_ADMIN_PIN_HASH ou ALERT_ADMIN_PIN no servidor para habilitar o acesso).
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-start gap-2 shrink-0">
              <div>
                <label htmlFor={`${baseId}-pin`} className="sr-only">
                  PIN administrativo
                </label>
                <div className="relative">
                  <input
                    ref={pinInputRef}
                    id={`${baseId}-pin`}
                    name="pin"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="current-password"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      if (pinError) setPinError(null);
                    }}
                    aria-invalid={Boolean(pinError)}
                    aria-describedby={pinError ? `${baseId}-pin-err` : undefined}
                    placeholder="PIN administrativo"
                    className="h-9 w-48 pl-3 pr-9 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] font-mono text-[13px] focus:outline-2 focus:outline-[#167a45]"
                  />
                  <button
                    type="button"
                    aria-pressed={showPin}
                    aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68736d] hover:text-[#111614] dark:hover:text-white cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {pinError && (
                  <p
                    id={`${baseId}-pin-err`}
                    role="alert"
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    {pinError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={verifyingPin || !pinConfigured}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{verifyingPin ? 'Validando...' : 'Desbloquear'}</span>
              </button>
            </div>
          </form>
        </motion.section>
      )}

      {/* Triggered Contracts Quick Banner */}
      {triggeredContracts.length > 0 && (
        <motion.section
          variants={cardRevealVariants}
          aria-labelledby={`${baseId}-triggers-heading`}
          className="rounded-xl border border-[#f2c6c7] dark:border-[#4b2326] bg-[#fff7f7] dark:bg-[#1e1213] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#c4242a] dark:text-[#f05252]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h2 id={`${baseId}-triggers-heading`}>
              Contratos em vigência com gatilho atingido ({anp.shortLabel})
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {triggeredContracts.map(({ ct, effective, itemCalc }) => (
              <div
                key={ct.id}
                className="rounded-lg border border-[#efd7d8] dark:border-[#3d2123] bg-white dark:bg-[#141917] px-3.5 py-2.5 flex items-center justify-between gap-3 tabular-nums-strict"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#111614] dark:text-[#f1f5f3] truncate">
                    {ct.client} · {ct.shortCode}
                  </div>
                  <div className="text-[11.5px] font-mono text-[#56615b] dark:text-[#93a098]">
                    P0 {formatBrl(ct.p0)} → {formatBrl(effective.p1)} ({formatSignedPct(itemCalc.grossPct, 2)}) · Repasse {formatSignedPct(itemCalc.netPct, 2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextKey = `${activeContract.id}|${anp.key}|GATILHO_CONTRATUAL`;
                    setAlertType('GATILHO_CONTRATUAL');
                    const d = buildDefaultAlertDraft(ct, effective, itemCalc, 'GATILHO_CONTRATUAL');
                    setComposerOverride({
                      key: nextKey,
                      subject: d.subject,
                      message: d.message,
                    });
                    onNotify(`Modelo preenchido para ${ct.shortCode}.`);
                  }}
                  className="shrink-0 h-7 px-2.5 rounded-md bg-[#fdecec] dark:bg-[#2c1618] text-[#c4242a] dark:text-[#f05252] text-[11.5px] font-medium hover:opacity-90 cursor-pointer"
                >
                  Usar no envio
                </button>
              </div>
            ))}
          </div>
        </motion.section>
      )}

      {/* Main 2-column Workspace: Recipients + SMTP Dispatch Composer */}
      <motion.div
        variants={cardRevealVariants}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5"
      >
        {/* Left: Recipients Management */}
        <section
          aria-labelledby={`${baseId}-recipients-heading`}
          className="lg:col-span-6 rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#eaeeec] dark:border-[#1f2623]">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#167a45] dark:text-[#22a861]" />
              <h2
                id={`${baseId}-recipients-heading`}
                className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
              >
                Destinatários de alerta ({recipients.length})
              </h2>
            </div>
            <span className="text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
              {recipients.filter((r) => r.ativo).length} ativo(s)
            </span>
          </div>

          <form onSubmit={handleAddRecipient} noValidate className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor={`${baseId}-rec-name`}
                  className="block text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Nome completo
                </label>
                <input
                  id={`${baseId}-rec-name`}
                  type="text"
                  disabled={!isUnlocked}
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Ex: Diretoria Operacional"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-rec-email`}
                  className="block text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  E-mail corporativo
                </label>
                <input
                  id={`${baseId}-rec-email`}
                  type="email"
                  disabled={!isUnlocked}
                  value={newEmail}
                  onChange={(e) => {
                    setNewEmail(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="gestao@casagrande.com.br"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#3b4540] dark:text-[#b7c4bd]">
                <input
                  id={`${baseId}-rec-role`}
                  type="text"
                  disabled={!isUnlocked}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Cargo / Área (opcional)"
                  aria-label="Cargo ou área"
                  className="h-8 w-44 px-2.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[12px] disabled:opacity-55"
                />
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isUnlocked}
                    checked={newTriggerOpt}
                    onChange={(e) => setNewTriggerOpt(e.target.checked)}
                    className="accent-[#167a45]"
                  />
                  <span>Gatilho</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isUnlocked}
                    checked={newWeeklyOpt}
                    onChange={(e) => setNewWeeklyOpt(e.target.checked)}
                    className="accent-[#167a45]"
                  />
                  <span>Resumo ANP</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={!isUnlocked || addingRecipient}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[12.5px] font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingRecipient ? 'Adicionando...' : 'Adicionar'}</span>
              </button>
            </div>

            {formError && (
              <p role="alert" className="text-[12px] text-[#c4242a] dark:text-[#f05252]">
                Erro: {formError}
              </p>
            )}
          </form>

          {/* Recipients List */}
          <div className="space-y-2 pt-2">
            {recipients.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#d0d7d3] dark:border-[#2a332f] p-5 text-center text-[12.5px] text-[#68736d] dark:text-[#84928a]">
                Nenhum destinatário cadastrado ainda. Desbloqueie com o PIN para adicionar e-mails.
              </div>
            ) : (
              recipients.map((rec) => (
                <div
                  key={rec.id}
                  className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                    rec.ativo
                      ? 'border-[#e3e8e5] dark:border-[#222a26] bg-[#f8faf9] dark:bg-[#151c19]'
                      : 'border-[#eaeeec] dark:border-[#1c2320] bg-white dark:bg-[#111513] opacity-65'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-[#111614] dark:text-[#f1f5f3] truncate">
                        {rec.nome}
                      </span>
                      {rec.cargo && (
                        <span className="text-[11px] text-[#68736d] dark:text-[#84928a] truncate">
                          · {rec.cargo}
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] font-mono text-[#56615b] dark:text-[#93a098] truncate">
                      {rec.email}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => void handleToggleRecipient(rec, 'receber_gatilho')}
                      className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer disabled:cursor-not-allowed ${
                        rec.receber_gatilho
                          ? 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                          : 'bg-[#eef2ef] dark:bg-[#1d2521] text-[#68736d] dark:text-[#84928a]'
                      }`}
                    >
                      Gatilho
                    </button>
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => void handleToggleRecipient(rec, 'receber_resumo_semanal')}
                      className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer disabled:cursor-not-allowed ${
                        rec.receber_resumo_semanal
                          ? 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                          : 'bg-[#eef2ef] dark:bg-[#1d2521] text-[#68736d] dark:text-[#84928a]'
                      }`}
                    >
                      Resumo ANP
                    </button>
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => void handleToggleRecipient(rec, 'ativo')}
                      className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer disabled:cursor-not-allowed ${
                        rec.ativo
                          ? 'bg-[#167a45] dark:bg-[#1f9656] text-white'
                          : 'bg-[#e3e8e5] dark:bg-[#242e29] text-[#56615b] dark:text-[#93a098]'
                      }`}
                    >
                      {rec.ativo ? 'Ativo' : 'Pausado'}
                    </button>
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      aria-label={`Remover ${rec.email}`}
                      onClick={() => void handleDeleteRecipient(rec)}
                      className="h-6 w-6 inline-flex items-center justify-center rounded text-[#c4242a] dark:text-[#f05252] hover:bg-[#fdecec] dark:hover:bg-[#2c1618] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: SMTP Dispatch Composer */}
        <section
          aria-labelledby={`${baseId}-dispatch-heading`}
          className="lg:col-span-6 rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#eaeeec] dark:border-[#1f2623]">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-[#167a45] dark:text-[#22a861]" />
              <h2
                id={`${baseId}-dispatch-heading`}
                className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
              >
                Disparo de notificação SMTP
              </h2>
            </div>
            <span className="text-[11.5px] font-mono text-[#56615b] dark:text-[#93a098]">
              {activeContract.shortCode} · {anp.shortLabel}
            </span>
          </div>

          <form onSubmit={handleSendAlert} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`${baseId}-send-type`}
                  className="block text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Tipo de notificação
                </label>
                <select
                  id={`${baseId}-send-type`}
                  disabled={!isUnlocked}
                  value={alertType}
                  onChange={(e) => setAlertType(e.target.value as AlertType)}
                  className={inputClass}
                >
                  <option value="GATILHO_CONTRATUAL">Alerta de gatilho contratual</option>
                  <option value="RESUMO_ANP">Boletim semanal ANP</option>
                  <option value="TESTE_MANUAL">Envio de teste / auditoria</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-send-operator`}
                  className="block text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Remetente / Operador
                </label>
                <input
                  id={`${baseId}-send-operator`}
                  type="text"
                  disabled={!isUnlocked}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-send-subject`}
                className="block text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
              >
                Assunto do e-mail
              </label>
              <input
                id={`${baseId}-send-subject`}
                type="text"
                required
                disabled={!isUnlocked}
                value={subject}
                onChange={(e) =>
                  setComposerOverride({
                    key: composerKey,
                    subject: e.target.value,
                    message,
                  })
                }
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-send-body`}
                className="block text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
              >
                Conteúdo do boletim
              </label>
              <textarea
                id={`${baseId}-send-body`}
                rows={6}
                required
                disabled={!isUnlocked}
                value={message}
                onChange={(e) =>
                  setComposerOverride({
                    key: composerKey,
                    subject,
                    message: e.target.value,
                  })
                }
                className="w-full p-2.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[12.5px] leading-relaxed font-mono focus:outline-2 focus:outline-[#167a45] disabled:opacity-55"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd]">
                  Destinatários selecionados ({selectedEmails.length})
                </span>
                {recipients.some((r) => r.ativo) && (
                  <button
                    type="button"
                    disabled={!isUnlocked}
                    onClick={() => setDeselectedEmails([])}
                    className="text-[11.5px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Selecionar todos ativos
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recipients
                  .filter((r) => r.ativo)
                  .map((r) => {
                    const checked = selectedEmails.includes(r.email);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={!isUnlocked}
                        aria-pressed={checked}
                        onClick={() =>
                          setDeselectedEmails((prev) =>
                            prev.includes(r.email)
                              ? prev.filter((item) => item !== r.email)
                              : [...prev, r.email]
                          )
                        }
                        className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11.5px] font-mono border transition-colors cursor-pointer disabled:opacity-50 ${
                          checked
                            ? 'bg-[#e8f5ee] dark:bg-[#152d21] border-[#9fd4b6] dark:border-[#24593d] text-[#167a45] dark:text-[#22a861]'
                            : 'bg-[#f8faf9] dark:bg-[#151c19] border-[#d0d7d3] dark:border-[#2a332f] text-[#56615b] dark:text-[#93a098]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                        <span>{r.email}</span>
                      </button>
                    );
                  })}
                {recipients.filter((r) => r.ativo).length === 0 && (
                  <span className="text-[12px] text-[#68736d] dark:text-[#84928a]">
                    Cadastre e ative ao menos um destinatário à esquerda.
                  </span>
                )}
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <span className="text-[11.5px] text-[#68736d] dark:text-[#84928a]">
                {smtpConfigured
                  ? 'Envio real habilitado via SMTP.'
                  : 'Sem SMTP no .env: disparo será gravado como simulação.'}
              </span>
              <button
                type="submit"
                disabled={!isUnlocked || sendingAlert || selectedEmails.length === 0}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13px] font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingAlert ? 'Enviando...' : 'Disparar alerta'}</span>
              </button>
            </div>
          </form>
        </section>
      </motion.div>

      {/* Alert History Table */}
      <motion.section
        variants={cardRevealVariants}
        aria-labelledby={`${baseId}-history-heading`}
        className="rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id={`${baseId}-history-heading`}
              className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
            >
              Histórico de alertas disparados ({history.length})
            </h2>
            <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
              Log cronológico de envios SMTP, testes e simulações registradas.
            </p>
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby={`${baseId}-history-heading`}
          className="overflow-x-auto rounded-lg border border-[#eaeeec] dark:border-[#1f2623] focus-visible:outline-2 focus-visible:outline-[#167a45]"
        >
          <table className="w-full min-w-[720px] text-left border-collapse text-[13px] tabular-nums-strict">
            <thead>
              <tr className="bg-[#f8faf9] dark:bg-[#151c19] border-b border-[#e3e8e5] dark:border-[#222a26] text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#56615b] dark:text-[#89968f]">
                <th className="py-2.5 px-3.5">Data / Hora</th>
                <th className="py-2.5 px-3.5">Tipo</th>
                <th className="py-2.5 px-3.5">Contrato · Praça</th>
                <th className="py-2.5 px-3.5">Assunto</th>
                <th className="py-2.5 px-3.5 text-right">Dest.</th>
                <th className="py-2.5 px-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff2f0] dark:divide-[#1c2320]">
              {history.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-6 px-3.5 text-center text-[#68736d] dark:text-[#84928a]"
                  >
                    Nenhum alerta disparado até o momento.
                  </td>
                </tr>
              ) : (
                history.map((log, idx) => (
                  <motion.tr
                    key={log.id}
                    initial={prefersReduced ? false : tableRowInitial}
                    animate={tableRowAnimate}
                    transition={getTableRowTransition(idx, 0.04)}
                    className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                  >
                    <td className="py-2.5 px-3.5 font-mono text-[#56615b] dark:text-[#93a098] whitespace-nowrap">
                      {formatDateTimeBr(log.criado_em)}
                    </td>
                    <td className="py-2.5 px-3.5 text-[12px] font-medium text-[#111614] dark:text-[#e1e8e4] whitespace-nowrap">
                      <div>
                        {log.tipo === 'GATILHO_CONTRATUAL'
                          ? 'Gatilho'
                          : log.tipo === 'RESUMO_ANP'
                            ? 'Resumo ANP'
                            : 'Teste'}
                      </div>
                      {log.disparado_por && (
                        <div className="text-[11px] font-normal text-[#68736d] dark:text-[#84928a]">
                          {log.disparado_por}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-[12px] text-[#3b4540] dark:text-[#b7c4bd]">
                      {log.contrato_codigo || '—'} · {log.praca_anp || '—'}
                    </td>
                    <td className="py-2.5 px-3.5 text-[#111614] dark:text-[#f1f5f3] max-w-[280px] truncate">
                      {log.assunto}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono">
                      {log.total_destinatarios || log.destinatarios?.length || 0}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      {log.status === 'ENVIADO' && (
                        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#167a45] dark:text-[#22a861]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Enviado
                        </span>
                      )}
                      {log.status === 'SIMULADO_SEM_SMTP' && (
                        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#b45309] dark:text-[#fbbf24]">
                          Simulado
                        </span>
                      )}
                      {log.status === 'ERRO' && (
                        <span
                          title={log.mensagem_erro || 'Erro no envio'}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#c4242a] dark:text-[#f05252]"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Erro
                        </span>
                      )}
                    </td>
                  </motion.tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </motion.section>
    </motion.div>
  );
}
