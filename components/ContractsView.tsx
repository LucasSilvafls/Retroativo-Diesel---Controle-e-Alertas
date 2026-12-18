'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  AnpScopeData,
  AuditRecord,
  Contract,
  TariffComputation,
  computeTariffMemory,
  formatBrl,
  formatContractVigency,
  formatIsoDateBr,
  formatSignedPct,
  getContractEffectiveAnpScope,
  isContractVigenciaAtiva,
  normalizeContract,
} from '@/lib/contracts-data';
import {
  FILTER_SPRING_TRANSITION,
  cardRevealVariants,
  getTableRowTransition,
  headerRevealVariants,
  tabContainerVariants,
  tableRowAnimate,
  tableRowInitial,
} from '@/lib/motion-presets';

interface ContractsViewProps {
  contracts: Contract[];
  activeContract: Contract;
  anp: AnpScopeData;
  baseAnpScope: AnpScopeData;
  calc: TariffComputation;
  auditRecords: AuditRecord[];
  isAdminUnlocked: boolean;
  pinConfigured: boolean;
  contractsMasked?: boolean;
  operatorName: string;
  onChangeOperatorName: (name: string) => void;
  onUnlockPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  onLockSession: () => Promise<void>;
  onSelectContract: (id: string) => void;
  onSaveContract: (updated: Contract) => Promise<boolean>;
  onCreateContract: (created: Contract, closeSourceId?: string) => Promise<boolean>;
  onDeleteContract: (id: string) => Promise<boolean>;
  onResetContracts: () => Promise<boolean>;
}

type PortfolioFilter = 'all' | 'active' | 'ended' | 'triggered';

interface ContractDraft {
  client: string;
  code: string;
  shortCode: string;
  phase: string;
  vigStart: string;
  vigEnd: string;
  isVigenciaAtiva: boolean;
  p0: string;
  p0Date: string;
  wPct: string;
  thPct: string;
  triggerType: 'BRUTO' | 'PONDERADO';
  prancha: string;
  plat: string;
  fleetCount: string;
  monthlyKmPrancha: string;
  monthlyKmPlat: string;
}

function contractToDraft(ct: Contract): ContractDraft {
  return {
    client: ct.client,
    code: ct.code,
    shortCode: ct.shortCode,
    phase: ct.phase,
    vigStart: ct.vigStart ?? '',
    vigEnd: ct.vigEnd ?? '',
    isVigenciaAtiva: ct.isVigenciaAtiva !== false,
    p0: ct.p0.toFixed(2),
    p0Date: ct.p0Date,
    wPct: (ct.w * 100).toFixed(2),
    thPct: (ct.th * 100).toFixed(2),
    triggerType: ct.triggerType === 'PONDERADO' ? 'PONDERADO' : 'BRUTO',
    prancha: ct.prancha.toFixed(2),
    plat: ct.plat.toFixed(2),
    fleetCount: String(ct.fleetCount ?? 18),
    monthlyKmPrancha: String(ct.monthlyKmPrancha ?? 42000),
    monthlyKmPlat: String(ct.monthlyKmPlat ?? 28000),
  };
}

function parseLocaleNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  return Number(cleaned);
}

function validateDraft(draft: ContractDraft): Partial<Record<keyof ContractDraft, string>> {
  const errors: Partial<Record<keyof ContractDraft, string>> = {};
  if (!draft.client.trim()) errors.client = 'Informe o nome do cliente.';
  if (!draft.code.trim()) errors.code = 'Informe o código do contrato.';
  if (!draft.phase.trim()) errors.phase = 'Informe o ciclo ou fase contratual.';

  const p0 = parseLocaleNumber(draft.p0);
  if (!Number.isFinite(p0) || p0 <= 0) {
    errors.p0 = 'Informe um preço base P0 maior que zero.';
  }

  const wPct = parseLocaleNumber(draft.wPct);
  if (!Number.isFinite(wPct) || wPct <= 0 || wPct > 100) {
    errors.wPct = 'Informe um peso entre 0,01% e 100%.';
  }

  const thPct = parseLocaleNumber(draft.thPct);
  if (!Number.isFinite(thPct) || thPct <= 0 || thPct > 100) {
    errors.thPct = 'Informe um gatilho entre 0,01% e 100%.';
  }

  const prancha = parseLocaleNumber(draft.prancha);
  if (!Number.isFinite(prancha) || prancha <= 0) {
    errors.prancha = 'Informe uma tarifa Prancha válida.';
  }

  const plat = parseLocaleNumber(draft.plat);
  if (!Number.isFinite(plat) || plat <= 0) {
    errors.plat = 'Informe uma tarifa Plataforma válida.';
  }

  if (draft.vigStart && draft.vigEnd && draft.vigEnd < draft.vigStart) {
    errors.vigEnd = 'O término não pode ser anterior ao início.';
  }

  return errors;
}

function draftToContract(draft: ContractDraft, base: Contract): Contract {
  const p0 = Math.max(0.01, parseLocaleNumber(draft.p0) || base.p0);
  const w = Math.max(0.0001, Math.min(1, (parseLocaleNumber(draft.wPct) || base.w * 100) / 100));
  const th = Math.max(0.0001, Math.min(1, (parseLocaleNumber(draft.thPct) || base.th * 100) / 100));
  const prancha = Math.max(0.01, parseLocaleNumber(draft.prancha) || base.prancha);
  const plat = Math.max(0.01, parseLocaleNumber(draft.plat) || base.plat);
  const fleetCount = Math.max(1, Math.round(parseLocaleNumber(draft.fleetCount) || base.fleetCount || 18));
  const monthlyKmPrancha = Math.max(0, Math.round(parseLocaleNumber(draft.monthlyKmPrancha) || 0));
  const monthlyKmPlat = Math.max(0, Math.round(parseLocaleNumber(draft.monthlyKmPlat) || 0));

  return normalizeContract({
    ...base,
    client: draft.client.trim(),
    code: draft.code.trim(),
    shortCode: draft.shortCode.trim() || draft.code.trim().slice(0, 14),
    phase: draft.phase.trim(),
    vigStart: draft.vigStart,
    vigEnd: draft.vigEnd,
    isVigenciaAtiva: draft.isVigenciaAtiva,
    p0: Number(p0.toFixed(4)),
    p0Date: draft.p0Date.trim() || base.p0Date,
    w: Number(w.toFixed(6)),
    th: Number(th.toFixed(6)),
    triggerType: draft.triggerType === 'PONDERADO' ? 'PONDERADO' : 'BRUTO',
    prancha: Number(prancha.toFixed(2)),
    plat: Number(plat.toFixed(2)),
    fleetCount,
    monthlyKmPrancha,
    monthlyKmPlat,
  });
}

export function ContractsView({
  contracts,
  activeContract,
  anp,
  baseAnpScope,
  calc,
  auditRecords,
  isAdminUnlocked,
  pinConfigured,
  contractsMasked = false,
  operatorName,
  onChangeOperatorName,
  onUnlockPin,
  onLockSession,
  onSelectContract,
  onSaveContract,
  onCreateContract,
  onDeleteContract,
  onResetContracts,
}: ContractsViewProps) {
  const prefersReduced = useReducedMotion();
  const baseId = useId();

  // PIN unlock form state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  // Portfolio filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [portfolioFilter, setPortfolioFilter] = useState<PortfolioFilter>('all');
  const [onlyActiveContractAudit, setOnlyActiveContractAudit] = useState(false);

  // Inline Editor state for activeContract (reset cleanly when activeContract snapshot changes)
  const activeSignature = useMemo(
    () =>
      [
        activeContract.id,
        activeContract.client,
        activeContract.code,
        activeContract.shortCode,
        activeContract.phase,
        activeContract.vigStart ?? '',
        activeContract.vigEnd ?? '',
        activeContract.isVigenciaAtiva !== false ? '1' : '0',
        activeContract.p0,
        activeContract.p0Date,
        activeContract.w,
        activeContract.th,
        activeContract.triggerType ?? 'BRUTO',
        activeContract.prancha,
        activeContract.plat,
        activeContract.fleetCount ?? 18,
        activeContract.monthlyKmPrancha ?? 42000,
        activeContract.monthlyKmPlat ?? 28000,
      ].join('|'),
    [activeContract]
  );

  const [draftState, setDraftState] = useState<{
    signature: string;
    draft: ContractDraft;
  }>(() => ({
    signature: activeSignature,
    draft: contractToDraft(activeContract),
  }));
  const [touchedFields, setTouchedFields] = useState<Set<keyof ContractDraft>>(new Set());
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [editorSavedFlash, setEditorSavedFlash] = useState(false);
  const [editorDiscardedFlash, setEditorDiscardedFlash] = useState(false);

  const draft =
    draftState.signature === activeSignature
      ? draftState.draft
      : contractToDraft(activeContract);

  const draftErrors = useMemo(() => validateDraft(draft), [draft]);

  const isDirty = useMemo(() => {
    const clean = contractToDraft(activeContract);
    return (Object.keys(clean) as (keyof ContractDraft)[]).some(
      (key) => clean[key] !== draft[key]
    );
  }, [activeContract, draft]);

  // Dialog refs (native <dialog> with showModal)
  const createDialogRef = useRef<HTMLDialogElement | null>(null);
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);

  // Create / Phase modal state
  const [createMode, setCreateMode] = useState<'new' | 'phase'>('new');
  const [createClosePrevious, setCreateClosePrevious] = useState(true);
  const [createDraft, setCreateDraft] = useState<ContractDraft>(() =>
    contractToDraft(activeContract)
  );
  const [createTouched, setCreateTouched] = useState<Set<keyof ContractDraft>>(new Set());
  const [createSubmitted, setCreateSubmitted] = useState(false);

  // Confirmation dialog state (delete or reset)
  const [confirmAction, setConfirmAction] = useState<
    | { type: 'delete'; contract: Contract }
    | { type: 'reset' }
    | null
  >(null);

  const createErrors = useMemo(() => validateDraft(createDraft), [createDraft]);

  const contractSummaries = useMemo(() => {
    return contracts.map((ct) => {
      const effective = getContractEffectiveAnpScope(baseAnpScope, ct);
      const itemCalc = computeTariffMemory(ct, effective.p1);
      const active = isContractVigenciaAtiva(ct);
      return { ct, effective, itemCalc, active };
    });
  }, [contracts, baseAnpScope]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contractSummaries.filter(({ ct, itemCalc, active }) => {
      if (portfolioFilter === 'active' && !active) return false;
      if (portfolioFilter === 'ended' && active) return false;
      if (portfolioFilter === 'triggered' && !itemCalc.trig) return false;
      if (q) {
        const hay = `${ct.client} ${ct.code} ${ct.shortCode} ${ct.phase}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractSummaries, portfolioFilter, searchQuery]);

  const visibleAuditRecords = useMemo(() => {
    if (!onlyActiveContractAudit) return auditRecords;
    return auditRecords.filter(
      (r) => r.contractCode === activeContract.code || r.contractCode === activeContract.shortCode
    );
  }, [auditRecords, onlyActiveContractAudit, activeContract.code, activeContract.shortCode]);

  const counts = useMemo(() => {
    const active = contractSummaries.filter((s) => s.active).length;
    const ended = contractSummaries.length - active;
    const triggered = contractSummaries.filter((s) => s.itemCalc.trig).length;
    return { all: contractSummaries.length, active, ended, triggered };
  }, [contractSummaries]);

  const handleFieldChange = <K extends keyof ContractDraft>(
    key: K,
    value: ContractDraft[K]
  ) => {
    setDraftState((prev) => {
      const base =
        prev.signature === activeSignature ? prev.draft : contractToDraft(activeContract);
      return {
        signature: activeSignature,
        draft: { ...base, [key]: value },
      };
    });
  };

  const handleFieldBlur = (key: keyof ContractDraft) => {
    setTouchedFields((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const shouldShowError = (key: keyof ContractDraft): boolean =>
    Boolean(draftErrors[key] && (submitAttempted || touchedFields.has(key)));

  const handleUnlockSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Informe o PIN administrativo para autorizar alterações.');
      pinInputRef.current?.focus();
      return;
    }
    setVerifyingPin(true);
    setPinError(null);
    try {
      const result = await onUnlockPin(pinInput.trim());
      if (!result.ok) {
        setPinError(result.error || 'PIN administrativo incorreto.');
        pinInputRef.current?.focus();
        return;
      }
      setPinInput('');
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleSaveSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isAdminUnlocked) {
      pinInputRef.current?.focus();
      return;
    }
    setSubmitAttempted(true);
    const errorKeys = Object.keys(draftErrors) as (keyof ContractDraft)[];
    if (errorKeys.length > 0) {
      const firstId = `${baseId}-edit-${errorKeys[0]}`;
      document.getElementById(firstId)?.focus();
      return;
    }
    const nextContract = draftToContract(draft, activeContract);
    setIsMutating(true);
    try {
      const ok = await onSaveContract(nextContract);
      if (ok) {
        setEditorSavedFlash(true);
        setTimeout(() => setEditorSavedFlash(false), 2500);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const openCreateModal = (mode: 'new' | 'phase') => {
    if (!isAdminUnlocked) {
      pinInputRef.current?.focus();
      return;
    }
    setCreateMode(mode);
    setCreateTouched(new Set());
    setCreateSubmitted(false);
    setCreateClosePrevious(mode === 'phase');

    if (mode === 'phase') {
      const todayIso = new Date().toISOString().slice(0, 10);
      setCreateDraft({
        ...contractToDraft(activeContract),
        code: `${activeContract.code.replace(/\s*\(Fase.*\)$/i, '')} (Nova Fase)`,
        phase: `Nova Fase (${formatIsoDateBr(todayIso) || '2026'})`,
        vigStart: todayIso,
        vigEnd: '',
        isVigenciaAtiva: true,
        p0: anp.p1.toFixed(2),
        p0Date: anp.collectionDate,
        prancha: calc.rp.toFixed(2),
        plat: calc.rl.toFixed(2),
      });
    } else {
      setCreateDraft({
        client: '',
        code: '',
        shortCode: '',
        phase: 'Ciclo Anual 2026',
        vigStart: '2026-01-01',
        vigEnd: '',
        isVigenciaAtiva: true,
        p0: '6.00',
        p0Date: '01/01/2026',
        wPct: '37.02',
        thPct: '8.00',
        triggerType: 'BRUTO',
        prancha: '8.80',
        plat: '6.20',
        fleetCount: '18',
        monthlyKmPrancha: '40000',
        monthlyKmPlat: '25000',
      });
    }
    createDialogRef.current?.showModal();
  };

  const handleDuplicateContract = async (source: Contract) => {
    if (!isAdminUnlocked) {
      pinInputRef.current?.focus();
      return;
    }
    const slug = `${source.shortCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const duplicated = normalizeContract({
      ...source,
      id: `ct-${slug}`,
      code: `${source.code} (Cópia)`,
      shortCode: `${source.shortCode} · Cópia`,
      phase: `${source.phase} (Cópia)`,
    });
    setIsMutating(true);
    try {
      await onCreateContract(duplicated);
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isAdminUnlocked) return;
    setCreateSubmitted(true);
    const errorKeys = Object.keys(createErrors) as (keyof ContractDraft)[];
    if (errorKeys.length > 0) {
      const firstId = `${baseId}-create-${errorKeys[0]}`;
      document.getElementById(firstId)?.focus();
      return;
    }

    const baseTemplate: Contract = {
      ...activeContract,
      id: `ct-${Date.now().toString(36)}`,
    };
    const created = draftToContract(createDraft, baseTemplate);
    setIsMutating(true);
    try {
      const ok = await onCreateContract(
        created,
        createMode === 'phase' && createClosePrevious ? activeContract.id : undefined
      );
      if (ok) {
        createDialogRef.current?.close();
      }
    } finally {
      setIsMutating(false);
    }
  };

  const openDeleteConfirm = (ct: Contract) => {
    if (!isAdminUnlocked) {
      pinInputRef.current?.focus();
      return;
    }
    setConfirmAction({ type: 'delete', contract: ct });
    confirmDialogRef.current?.showModal();
  };

  const openResetConfirm = () => {
    if (!isAdminUnlocked) {
      pinInputRef.current?.focus();
      return;
    }
    setConfirmAction({ type: 'reset' });
    confirmDialogRef.current?.showModal();
  };

  const handleConfirmAction = async () => {
    if (!confirmAction || !isAdminUnlocked) return;
    setIsMutating(true);
    try {
      const ok =
        confirmAction.type === 'delete'
          ? await onDeleteContract(confirmAction.contract.id)
          : await onResetContracts();
      if (ok) {
        setConfirmAction(null);
        confirmDialogRef.current?.close();
      }
    } finally {
      setIsMutating(false);
    }
  };

  const inputClass =
    'w-full h-9 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#848f89] focus:outline-2 focus:outline-[#167a45] focus:border-transparent transition-colors';

  const errorInputClass =
    'w-full h-9 px-3 rounded-lg border border-[#c4242a] dark:border-[#f05252] bg-[#fff5f5] dark:bg-[#2a1617] text-[13px] text-[#111614] dark:text-[#f1f5f3] focus:outline-2 focus:outline-[#c4242a] focus:border-transparent transition-colors';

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
              Contratos e histórico de homologações
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#e8f5ee] dark:bg-[#152d21] text-[11.5px] font-medium text-[#167a45] dark:text-[#22a861] tabular-nums-strict">
              {counts.active} em vigência · {counts.all} no portfólio
            </span>
          </div>
          <p className="text-[14px] leading-[21px] text-[#56615b] dark:text-[#93a098]">
            Gerencie parâmetros contratuais (P0, peso do diesel, limiar e tarifas por km), abra novas fases de vigência e efetive viradas de base com registro em dossiê.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!isAdminUnlocked || isMutating}
            onClick={openResetConfirm}
            title={
              isAdminUnlocked
                ? 'Restaurar carteira contratual padrão'
                : 'Desbloqueie com o PIN administrativo para restaurar contratos'
            }
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[#56615b] dark:text-[#a8b5ae] text-[12.5px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar padrão</span>
          </button>

          <button
            type="button"
            disabled={!isAdminUnlocked || isMutating}
            onClick={() => openCreateModal('phase')}
            title={
              isAdminUnlocked
                ? 'Abrir nova fase contratual'
                : 'Desbloqueie com o PIN administrativo para abrir nova fase'
            }
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[#111614] dark:text-[#f1f5f3] text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Layers className="w-3.5 h-3.5 text-[#167a45] dark:text-[#22a861]" />
            <span>Nova fase</span>
          </button>

          <button
            type="button"
            disabled={!isAdminUnlocked || isMutating}
            onClick={() => openCreateModal('new')}
            title={
              isAdminUnlocked
                ? 'Cadastrar novo contrato'
                : 'Desbloqueie com o PIN administrativo para criar contrato'
            }
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer shadow-xs disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>Novo contrato</span>
          </button>
        </div>
      </motion.div>

      {/* PIN Governance & Audit Authorization Bar */}
      <motion.section
        variants={cardRevealVariants}
        aria-label="Autorização administrativa por PIN para parâmetros contratuais"
        className={`rounded-xl border p-4 sm:px-5 sm:py-4 transition-colors ${
          isAdminUnlocked
            ? 'border-[#b9dfc9] dark:border-[#1e4630] bg-[#f4fbf7] dark:bg-[#122119]'
            : 'border-[#e3e8e5] dark:border-[#242d29] bg-[#f8faf9] dark:bg-[#151c19]'
        }`}
      >
        {isAdminUnlocked ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4.5 h-4.5 text-[#167a45] dark:text-[#22a861] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-[13.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                  Sessão 2FA autenticada · Trilha de auditoria ativa
                </div>
                <p className="text-[12px] text-[#56615b] dark:text-[#93a098]">
                  Toda alteração grava automaticamente o usuário autenticado, IP de origem, timestamp, parâmetros anteriores e novos no servidor.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <label
                  htmlFor={`${baseId}-audit-operator`}
                  className="text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] whitespace-nowrap"
                >
                  Responsável:
                </label>
                <input
                  id={`${baseId}-audit-operator`}
                  type="text"
                  maxLength={80}
                  value={operatorName}
                  onChange={(e) => onChangeOperatorName(e.target.value)}
                  placeholder="Gestão Contratual"
                  className="h-8.5 w-48 px-2.5 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[12.5px] text-[#111614] dark:text-[#f1f5f3] focus:outline-2 focus:outline-[#167a45]"
                />
              </div>

              <button
                type="button"
                onClick={() => void onLockSession()}
                className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f2f5f3] dark:hover:bg-[#1f2824] text-[12px] font-medium text-[#3b4540] dark:text-[#c7d3cc] cursor-pointer transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Bloquear sessão</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 max-w-2xl">
              <KeyRound className="w-4.5 h-4.5 text-[#167a45] dark:text-[#22a861] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                    Parâmetros protegidos por PIN administrativo no servidor
                  </span>
                  {contractsMasked && (
                    <span className="px-2 py-0.5 rounded-full bg-[#fef3c7] dark:bg-[#2b2212] text-[#b45309] dark:text-[#fbbf24] text-[11px] font-medium">
                      Identificadores confidenciais mascarados
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[#56615b] dark:text-[#93a098]">
                  {pinConfigured
                    ? 'A consulta permanece disponível, mas alterações em P0, peso do diesel, limiares e tarifas exigem validação criptográfica do PIN com proteção anti-força bruta.'
                    : 'Modo fail-closed ativo: configure ALERT_ADMIN_PIN_HASH (scrypt) ou ALERT_ADMIN_PIN nas variáveis de ambiente do servidor para habilitar alterações.'}
                </p>
                {pinError && (
                  <p
                    role="alert"
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#c4242a] dark:text-[#f05252]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{pinError}</span>
                  </p>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => void handleUnlockSubmit(e)}
              className="flex flex-wrap items-center gap-2 shrink-0"
            >
              <label htmlFor={`${baseId}-contracts-pin`} className="sr-only">
                PIN administrativo de contratos
              </label>
              <div className="relative">
                <input
                  ref={pinInputRef}
                  id={`${baseId}-contracts-pin`}
                  type={showPin ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (pinError) setPinError(null);
                  }}
                  disabled={!pinConfigured || verifyingPin}
                  placeholder={pinConfigured ? 'Digite o PIN...' : 'PIN não configurado'}
                  className="h-9 w-44 pl-3 pr-8 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px] font-mono text-[#111614] dark:text-[#f1f5f3] placeholder:font-sans placeholder:text-[#848f89] focus:outline-2 focus:outline-[#167a45] disabled:opacity-55"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68736d] dark:text-[#89968f] hover:text-[#111614] dark:hover:text-[#f1f5f3] cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={!pinConfigured || verifyingPin}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[12.5px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{verifyingPin ? 'Validando...' : 'Desbloquear edição'}</span>
              </button>
            </form>
          </div>
        )}
      </motion.section>

      {/* Portfolio Filter + Cards */}
      <motion.section
        variants={cardRevealVariants}
        aria-labelledby={`${baseId}-portfolio-heading`}
        className="space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2
              id={`${baseId}-portfolio-heading`}
              className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
            >
              Portfólio de contratos e fases
            </h2>
            <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
              Clique em um card para torná-lo ativo no workspace e editar seus parâmetros.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <search className="relative">
              <label htmlFor={`${baseId}-search`} className="sr-only">
                Buscar contrato por cliente, código ou fase
              </label>
              <Search className="w-3.5 h-3.5 text-[#7c8882] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id={`${baseId}-search`}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar cliente ou contrato..."
                className="h-8.5 w-56 pl-8 pr-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] text-[12.5px] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#848f89] focus:outline-2 focus:outline-[#167a45]"
              />
            </search>

            <LayoutGroup id="contracts-portfolio-filter">
              <div
                className="inline-flex p-1 rounded-lg bg-[#eaeeec] dark:bg-[#18201c]"
                role="group"
                aria-label="Filtrar contratos por situação"
              >
                {(
                  [
                    { key: 'all', label: `Todos (${counts.all})` },
                    { key: 'active', label: `Vigentes (${counts.active})` },
                    { key: 'triggered', label: `Com gatilho (${counts.triggered})` },
                    { key: 'ended', label: `Encerrados (${counts.ended})` },
                  ] as const
                ).map((opt) => {
                  const active = portfolioFilter === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPortfolioFilter(opt.key)}
                      className={`relative h-7 px-2.5 rounded-md text-[12px] font-medium whitespace-nowrap tabular-nums-strict transition-colors cursor-pointer ${
                        active
                          ? 'text-[#111614] dark:text-[#f1f5f3]'
                          : 'text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="contractsPortfolioFilterPill"
                          transition={
                            prefersReduced
                              ? { duration: 0.01 }
                              : FILTER_SPRING_TRANSITION
                          }
                          className="absolute inset-0 rounded-md bg-white dark:bg-[#242e29] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>
          </div>
        </div>

        {filteredContracts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d0d7d3] dark:border-[#2a332f] bg-[#f8faf9] dark:bg-[#151c19] p-6 text-center text-[13px] text-[#56615b] dark:text-[#93a098]">
            Nenhum contrato corresponde ao filtro atual.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredContracts.map(({ ct, effective, itemCalc, active }) => {
              const isSelected = ct.id === activeContract.id;
              return (
                <div
                  key={ct.id}
                  className={`group rounded-xl border p-4 transition-all duration-150 ${
                    isSelected
                      ? 'border-[#167a45] dark:border-[#22a861] bg-[#f5fbf7] dark:bg-[#132019] ring-1 ring-[#167a45]/25 dark:ring-[#22a861]/25'
                      : 'border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] hover:border-[#c3d0c8] dark:hover:border-[#313e37]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectContract(ct.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#167a45] rounded"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14.5px] font-semibold text-[#111614] dark:text-[#f1f5f3] truncate">
                          {ct.client}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#167a45] dark:bg-[#1f9656] text-white text-[10.5px] font-medium">
                            <Check className="w-3 h-3" />
                            Ativo
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] truncate">
                        {ct.phase}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
                        <span className="font-mono">{ct.code}</span>
                        <span>·</span>
                        <span>{formatContractVigency(ct)}</span>
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 text-[11.5px] font-medium whitespace-nowrap ${
                          active
                            ? 'text-[#167a45] dark:text-[#22a861]'
                            : 'text-[#b45309] dark:text-[#f59e0b]'
                        }`}
                      >
                        {active ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{active ? 'Em vigência' : 'Encerrado'}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-medium tabular-nums-strict ${
                          itemCalc.trig
                            ? 'bg-[#fdecec] dark:bg-[#2c1618] text-[#c4242a] dark:text-[#f05252]'
                            : 'bg-[#eef2ef] dark:bg-[#1b221e] text-[#56615b] dark:text-[#93a098]'
                        }`}
                      >
                        {itemCalc.trig ? 'Gatilho ' : 'ΔD '}
                        {formatSignedPct(itemCalc.grossPct, 1)}
                      </span>
                    </div>
                  </div>

                  {/* Mini Metrics Strip */}
                  <div className="mt-3.5 pt-3 border-t border-[#eaeeec] dark:border-[#1f2623] grid grid-cols-4 gap-2 text-[11.5px] tabular-nums-strict">
                    <div>
                      <span className="block text-[#68736d] dark:text-[#84928a]">Base P0</span>
                      <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        {formatBrl(ct.p0)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#68736d] dark:text-[#84928a]">
                        P1 ({effective.shortLabel.split(' ')[0]})
                      </span>
                      <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        {formatBrl(effective.p1)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#68736d] dark:text-[#84928a]">Prancha</span>
                      <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        {formatBrl(ct.prancha)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#68736d] dark:text-[#84928a]">Plataforma</span>
                      <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        {formatBrl(ct.plat)}
                      </span>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="mt-3 pt-2.5 border-t border-[#eff2f0] dark:border-[#1d2420] flex items-center gap-1.5">
                    {!isSelected && (
                      <button
                        type="button"
                        onClick={() => onSelectContract(ct.id)}
                        className="h-7 px-2.5 rounded-md bg-[#eef3f0] dark:bg-[#1b2420] hover:bg-[#e1ebe5] dark:hover:bg-[#24302b] text-[11.5px] font-medium text-[#111614] dark:text-[#f1f5f3] transition-colors cursor-pointer"
                      >
                        Selecionar
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!isAdminUnlocked || isMutating}
                      onClick={() => void handleDuplicateContract(ct)}
                      title={
                        isAdminUnlocked
                          ? 'Duplicar contrato'
                          : 'Desbloqueie com o PIN administrativo para duplicar'
                      }
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11.5px] font-medium text-[#56615b] dark:text-[#93a098] hover:bg-[#f2f5f3] dark:hover:bg-[#1c2420] hover:text-[#111614] dark:hover:text-[#f1f5f3] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Duplicar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* Active Contract Parameter Editor (full width) */}
      <motion.section
        variants={cardRevealVariants}
        aria-labelledby={`${baseId}-editor-heading`}
      >
        <form
          onSubmit={handleSaveSubmit}
          noValidate
          aria-labelledby={`${baseId}-editor-heading`}
          className="w-full rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#eaeeec] dark:border-[#1f2623]">
            <div>
              <h2
                id={`${baseId}-editor-heading`}
                className="font-[family-name:var(--font-display)] text-[16px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
              >
                Parâmetros de {activeContract.shortCode}
              </h2>
              <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
                Ajuste datas de vigência, preço base P0, peso contratual, gatilho e tarifas por km.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isDirty && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fef3c7] dark:bg-[#2b2212] text-[#b45309] dark:text-[#fbbf24] text-[11.5px] font-medium">
                  Alterações não salvas
                </span>
              )}
              {contracts.length > 1 && (
                <button
                  type="button"
                  disabled={!isAdminUnlocked || isMutating}
                  onClick={() => openDeleteConfirm(activeContract)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#efd7d8] dark:border-[#4b2326] text-[#c4242a] dark:text-[#f05252] hover:bg-[#fdecec] dark:hover:bg-[#2c1618] text-[12px] font-medium cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir contrato</span>
                </button>
              )}
            </div>
          </div>

          {/* Fieldset 1: Identificação e Vigência */}
          <fieldset
            disabled={!isAdminUnlocked || isMutating}
            className="space-y-3.5 disabled:opacity-75"
          >
            <legend className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#56615b] dark:text-[#89968f] mb-1">
              Identificação e vigência
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor={`${baseId}-edit-client`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Cliente <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-client`}
                  name="client"
                  type="text"
                  required
                  value={draft.client}
                  onChange={(e) => handleFieldChange('client', e.target.value)}
                  onBlur={() => handleFieldBlur('client')}
                  aria-invalid={shouldShowError('client')}
                  aria-describedby={
                    shouldShowError('client') ? `${baseId}-err-client` : undefined
                  }
                  className={shouldShowError('client') ? errorInputClass : inputClass}
                />
                {shouldShowError('client') && (
                  <p
                    id={`${baseId}-err-client`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.client}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-code`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Código do contrato <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-code`}
                  name="code"
                  type="text"
                  required
                  value={draft.code}
                  onChange={(e) => handleFieldChange('code', e.target.value)}
                  onBlur={() => handleFieldBlur('code')}
                  aria-invalid={shouldShowError('code')}
                  aria-describedby={
                    shouldShowError('code') ? `${baseId}-err-code` : undefined
                  }
                  className={`${shouldShowError('code') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('code') && (
                  <p
                    id={`${baseId}-err-code`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.code}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-shortCode`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Identificador curto
                </label>
                <input
                  id={`${baseId}-edit-shortCode`}
                  name="shortCode"
                  type="text"
                  value={draft.shortCode}
                  onChange={(e) => handleFieldChange('shortCode', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-phase`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Fase / Ciclo <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-phase`}
                  name="phase"
                  type="text"
                  required
                  value={draft.phase}
                  onChange={(e) => handleFieldChange('phase', e.target.value)}
                  onBlur={() => handleFieldBlur('phase')}
                  aria-invalid={shouldShowError('phase')}
                  aria-describedby={
                    shouldShowError('phase') ? `${baseId}-err-phase` : undefined
                  }
                  className={shouldShowError('phase') ? errorInputClass : inputClass}
                />
                {shouldShowError('phase') && (
                  <p
                    id={`${baseId}-err-phase`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.phase}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-vigStart`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Início da vigência
                </label>
                <input
                  id={`${baseId}-edit-vigStart`}
                  name="vigStart"
                  type="date"
                  value={draft.vigStart}
                  onChange={(e) => handleFieldChange('vigStart', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-vigEnd`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Término da vigência (opcional)
                </label>
                <input
                  id={`${baseId}-edit-vigEnd`}
                  name="vigEnd"
                  type="date"
                  value={draft.vigEnd}
                  onChange={(e) => handleFieldChange('vigEnd', e.target.value)}
                  onBlur={() => handleFieldBlur('vigEnd')}
                  aria-invalid={shouldShowError('vigEnd')}
                  aria-describedby={
                    shouldShowError('vigEnd') ? `${baseId}-err-vigEnd` : undefined
                  }
                  className={`${shouldShowError('vigEnd') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('vigEnd') && (
                  <p
                    id={`${baseId}-err-vigEnd`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.vigEnd}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-1 flex items-center gap-2.5">
              <input
                id={`${baseId}-edit-active`}
                name="isVigenciaAtiva"
                type="checkbox"
                checked={draft.isVigenciaAtiva}
                onChange={(e) => handleFieldChange('isVigenciaAtiva', e.target.checked)}
                className="w-4 h-4 rounded accent-[#167a45] cursor-pointer"
              />
              <label
                htmlFor={`${baseId}-edit-active`}
                className="text-[13px] font-medium text-[#111614] dark:text-[#f1f5f3] cursor-pointer"
              >
                Contrato em vigência ativa (contabilizar alertas e gatilhos no painel)
              </label>
            </div>
          </fieldset>

          {/* Fieldset 2: Paramétrico Diesel & Gatilho */}
          <fieldset
            disabled={!isAdminUnlocked || isMutating}
            className="pt-4 border-t border-[#eff2f0] dark:border-[#1f2623] space-y-3.5 disabled:opacity-75"
          >
            <legend className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#56615b] dark:text-[#89968f] mb-1">
              Paramétrico diesel e gatilho
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div>
                <label
                  htmlFor={`${baseId}-edit-p0`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Preço Base P0 (R$/L) <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-p0`}
                  name="p0"
                  type="text"
                  inputMode="decimal"
                  required
                  value={draft.p0}
                  onChange={(e) => handleFieldChange('p0', e.target.value)}
                  onBlur={() => handleFieldBlur('p0')}
                  aria-invalid={shouldShowError('p0')}
                  aria-describedby={shouldShowError('p0') ? `${baseId}-err-p0` : undefined}
                  className={`${shouldShowError('p0') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('p0') && (
                  <p
                    id={`${baseId}-err-p0`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.p0}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-p0Date`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Data-base P0
                </label>
                <input
                  id={`${baseId}-edit-p0Date`}
                  name="p0Date"
                  type="text"
                  placeholder="30/06/2025"
                  value={draft.p0Date}
                  onChange={(e) => handleFieldChange('p0Date', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-wPct`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Peso Diesel (%) <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-wPct`}
                  name="wPct"
                  type="text"
                  inputMode="decimal"
                  required
                  value={draft.wPct}
                  onChange={(e) => handleFieldChange('wPct', e.target.value)}
                  onBlur={() => handleFieldBlur('wPct')}
                  aria-invalid={shouldShowError('wPct')}
                  aria-describedby={
                    shouldShowError('wPct') ? `${baseId}-err-wPct` : undefined
                  }
                  className={`${shouldShowError('wPct') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('wPct') && (
                  <p
                    id={`${baseId}-err-wPct`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.wPct}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-thPct`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Limiar Gatilho (%) <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-thPct`}
                  name="thPct"
                  type="text"
                  inputMode="decimal"
                  required
                  value={draft.thPct}
                  onChange={(e) => handleFieldChange('thPct', e.target.value)}
                  onBlur={() => handleFieldBlur('thPct')}
                  aria-invalid={shouldShowError('thPct')}
                  aria-describedby={
                    shouldShowError('thPct') ? `${baseId}-err-thPct` : undefined
                  }
                  className={`${shouldShowError('thPct') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('thPct') && (
                  <p
                    id={`${baseId}-err-thPct`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.thPct}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-triggerType`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Critério de Gatilho
                </label>
                <select
                  id={`${baseId}-edit-triggerType`}
                  name="triggerType"
                  value={draft.triggerType}
                  onChange={(e) =>
                    handleFieldChange(
                      'triggerType',
                      e.target.value === 'PONDERADO' ? 'PONDERADO' : 'BRUTO'
                    )
                  }
                  className={inputClass}
                >
                  <option value="BRUTO">Variação Bruta (ΔD)</option>
                  <option value="PONDERADO">Impacto Ponderado (ΔD × Peso)</option>
                </select>
              </div>
            </div>
          </fieldset>

          {/* Fieldset 3: Tarifas e Frota */}
          <fieldset
            disabled={!isAdminUnlocked || isMutating}
            className="pt-4 border-t border-[#eff2f0] dark:border-[#1f2623] space-y-3.5 disabled:opacity-75"
          >
            <legend className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#56615b] dark:text-[#89968f] mb-1">
              Tarifas vigentes e projeção de frota
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div>
                <label
                  htmlFor={`${baseId}-edit-prancha`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Prancha (R$/km) <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-prancha`}
                  name="prancha"
                  type="text"
                  inputMode="decimal"
                  required
                  value={draft.prancha}
                  onChange={(e) => handleFieldChange('prancha', e.target.value)}
                  onBlur={() => handleFieldBlur('prancha')}
                  aria-invalid={shouldShowError('prancha')}
                  aria-describedby={
                    shouldShowError('prancha') ? `${baseId}-err-prancha` : undefined
                  }
                  className={`${shouldShowError('prancha') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('prancha') && (
                  <p
                    id={`${baseId}-err-prancha`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.prancha}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-plat`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Plataforma (R$/km) <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-edit-plat`}
                  name="plat"
                  type="text"
                  inputMode="decimal"
                  required
                  value={draft.plat}
                  onChange={(e) => handleFieldChange('plat', e.target.value)}
                  onBlur={() => handleFieldBlur('plat')}
                  aria-invalid={shouldShowError('plat')}
                  aria-describedby={
                    shouldShowError('plat') ? `${baseId}-err-plat` : undefined
                  }
                  className={`${shouldShowError('plat') ? errorInputClass : inputClass} font-mono`}
                />
                {shouldShowError('plat') && (
                  <p
                    id={`${baseId}-err-plat`}
                    className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]"
                  >
                    Erro: {draftErrors.plat}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-fleetCount`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  Conjuntos
                </label>
                <input
                  id={`${baseId}-edit-fleetCount`}
                  name="fleetCount"
                  type="text"
                  inputMode="numeric"
                  value={draft.fleetCount}
                  onChange={(e) => handleFieldChange('fleetCount', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-monthlyKmPrancha`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  KM/mês Prancha
                </label>
                <input
                  id={`${baseId}-edit-monthlyKmPrancha`}
                  name="monthlyKmPrancha"
                  type="text"
                  inputMode="numeric"
                  value={draft.monthlyKmPrancha}
                  onChange={(e) => handleFieldChange('monthlyKmPrancha', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-edit-monthlyKmPlat`}
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd] mb-1"
                >
                  KM/mês Plat.
                </label>
                <input
                  id={`${baseId}-edit-monthlyKmPlat`}
                  name="monthlyKmPlat"
                  type="text"
                  inputMode="numeric"
                  value={draft.monthlyKmPlat}
                  onChange={(e) => handleFieldChange('monthlyKmPlat', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
          </fieldset>

          {/* Form Footer */}
          <div className="pt-4 border-t border-[#eaeeec] dark:border-[#1f2623] flex flex-wrap items-center justify-between gap-3">
            <div role="status" aria-live="polite" className="text-[12.5px]">
              {editorSavedFlash ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#167a45] dark:text-[#22a861]">
                  <CheckCircle2 className="w-4 h-4" />
                  Parâmetros validados, salvos e auditados no servidor.
                </span>
              ) : editorDiscardedFlash ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#b45309] dark:text-[#fbbf24]">
                  Alterações não salvas descartadas.
                </span>
              ) : !isAdminUnlocked ? (
                <span className="inline-flex items-center gap-1.5 text-[#b45309] dark:text-[#fbbf24] font-medium">
                  <Lock className="w-3.5 h-3.5" />
                  Desbloqueie a sessão com o PIN administrativo para editar e salvar parâmetros.
                </span>
              ) : (
                <span className="text-[#68736d] dark:text-[#84928a]">
                  Os cálculos da Memória, Alertas e Dossiê A4 atualizam após validação no servidor.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isDirty || !isAdminUnlocked || isMutating}
                onClick={() => {
                  setDraftState({
                    signature: activeSignature,
                    draft: contractToDraft(activeContract),
                  });
                  setTouchedFields(new Set());
                  setSubmitAttempted(false);
                  setEditorSavedFlash(false);
                  setEditorDiscardedFlash(true);
                  setTimeout(() => setEditorDiscardedFlash(false), 2000);
                }}
                className="h-9 px-3.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[13px] font-medium text-[#56615b] dark:text-[#a8b5ae] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                Descartar alterações
              </button>
              <button
                type="submit"
                disabled={!isAdminUnlocked || isMutating}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13px] font-medium cursor-pointer transition-colors shadow-xs disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isMutating ? 'Salvando...' : 'Salvar parâmetros'}</span>
              </button>
            </div>
          </div>
        </form>
      </motion.section>

      {/* Audit / Homologation History Table */}
      <motion.section
        variants={cardRevealVariants}
        aria-labelledby={`${baseId}-audit-heading`}
        className="rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id={`${baseId}-audit-heading`}
              className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
            >
              Histórico de repactuações e homologações
            </h2>
            <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
              Registro cronológico incluído automaticamente no Dossiê A4 e na exportação .xlsx.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-[#eaeeec] dark:bg-[#18201c]">
            <button
              type="button"
              aria-pressed={!onlyActiveContractAudit}
              onClick={() => setOnlyActiveContractAudit(false)}
              className={`h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                !onlyActiveContractAudit
                  ? 'bg-white dark:bg-[#242e29] text-[#111614] dark:text-[#f1f5f3] shadow-xs'
                  : 'text-[#56615b] dark:text-[#93a098]'
              }`}
            >
              Todos ({auditRecords.length})
            </button>
            <button
              type="button"
              aria-pressed={onlyActiveContractAudit}
              onClick={() => setOnlyActiveContractAudit(true)}
              className={`h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                onlyActiveContractAudit
                  ? 'bg-white dark:bg-[#242e29] text-[#111614] dark:text-[#f1f5f3] shadow-xs'
                  : 'text-[#56615b] dark:text-[#93a098]'
              }`}
            >
              {activeContract.shortCode}
            </button>
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby={`${baseId}-audit-heading`}
          className="overflow-x-auto rounded-lg border border-[#eaeeec] dark:border-[#1f2623] focus-visible:outline-2 focus-visible:outline-[#167a45]"
        >
          <table className="w-full min-w-[680px] text-left border-collapse text-[13px] tabular-nums-strict">
            <thead>
              <tr className="bg-[#f8faf9] dark:bg-[#151c19] border-b border-[#e3e8e5] dark:border-[#222a26] text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#56615b] dark:text-[#89968f]">
                <th className="py-2.5 px-3.5">Protocolo</th>
                <th className="py-2.5 px-3.5">Data eficácia</th>
                <th className="py-2.5 px-3.5">Contrato</th>
                <th className="py-2.5 px-3.5">Responsável</th>
                <th className="py-2.5 px-3.5 text-right">P0 Anterior → Novo</th>
                <th className="py-2.5 px-3.5 text-right">Repasse</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff2f0] dark:divide-[#1c2320]">
              {visibleAuditRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-6 px-3.5 text-center text-[#68736d] dark:text-[#84928a]"
                  >
                    Nenhuma homologação registrada para este filtro.
                  </td>
                </tr>
              ) : (
                visibleAuditRecords.map((rec, idx) => (
                  <motion.tr
                    key={rec.id}
                    initial={prefersReduced ? false : tableRowInitial}
                    animate={tableRowAnimate}
                    transition={getTableRowTransition(idx, 0.04)}
                    className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                  >
                    <td className="py-2.5 px-3.5 font-mono font-medium text-[#111614] dark:text-[#f1f5f3]">
                      {rec.id}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-[#56615b] dark:text-[#93a098]">
                      {rec.date}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-[#111614] dark:text-[#e1e8e4]">
                      {rec.contractCode}
                    </td>
                    <td className="py-2.5 px-3.5 text-[#3b4540] dark:text-[#b7c4bd]">
                      {rec.op}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono text-[#111614] dark:text-[#f1f5f3]">
                      {formatBrl(rec.from)} → {formatBrl(rec.to)}
                    </td>
                    <td
                      className={`py-2.5 px-3.5 text-right font-mono font-semibold ${
                        rec.net >= 0
                          ? 'text-[#167a45] dark:text-[#22a861]'
                          : 'text-[#c4242a] dark:text-[#f05252]'
                      }`}
                    >
                      {formatSignedPct(rec.net, 2)}
                    </td>
                  </motion.tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </motion.section>

      {/* Native <dialog>: Create Contract / New Phase */}
      <dialog
        ref={createDialogRef}
        aria-labelledby={`${baseId}-create-dialog-title`}
        className="m-auto w-[min(640px,calc(100vw-2rem))] max-h-[90vh] rounded-2xl border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#121715] text-[#111614] dark:text-[#f1f5f3] p-0 shadow-2xl overflow-hidden"
      >
        <form onSubmit={handleCreateSubmit} noValidate className="flex flex-col max-h-[90vh]">
          <div className="px-5 py-4 border-b border-[#eaeeec] dark:border-[#1f2623] flex items-center justify-between gap-3">
            <div>
              <h1
                id={`${baseId}-create-dialog-title`}
                className="font-[family-name:var(--font-display)] text-[17px] font-semibold"
              >
                {createMode === 'phase'
                  ? `Abrir nova fase · ${activeContract.client}`
                  : 'Cadastrar novo contrato'}
              </h1>
              <p className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
                {createMode === 'phase'
                  ? 'Cria um novo ciclo de vigência partindo das tarifas recalculadas atuais.'
                  : 'Adicione um contrato ou operação dedicada para monitoramento no painel.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
              aria-label="Fechar diálogo"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            {createMode === 'phase' && (
              <div className="p-3 rounded-lg bg-[#f6f8f7] dark:bg-[#171e1b] border border-[#e3e8e5] dark:border-[#222a26] flex items-start gap-2.5">
                <input
                  id={`${baseId}-create-close-prev`}
                  type="checkbox"
                  checked={createClosePrevious}
                  onChange={(e) => setCreateClosePrevious(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-[#167a45] cursor-pointer"
                />
                <label
                  htmlFor={`${baseId}-create-close-prev`}
                  className="text-[12.5px] text-[#3b4540] dark:text-[#b7c4bd] cursor-pointer"
                >
                  Encerrar automaticamente a vigência da fase atual ({activeContract.phase}) na véspera da nova fase.
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor={`${baseId}-create-client`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Cliente <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-create-client`}
                  type="text"
                  required
                  autoFocus
                  value={createDraft.client}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, client: e.target.value }))
                  }
                  onBlur={() => setCreateTouched((s) => new Set(s).add('client'))}
                  className={
                    createErrors.client && (createSubmitted || createTouched.has('client'))
                      ? errorInputClass
                      : inputClass
                  }
                />
                {createErrors.client && (createSubmitted || createTouched.has('client')) && (
                  <p className="mt-1 text-[11.5px] text-[#c4242a] dark:text-[#f05252]">
                    Erro: {createErrors.client}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-code`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Código do contrato <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-create-code`}
                  type="text"
                  required
                  value={createDraft.code}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, code: e.target.value }))
                  }
                  onBlur={() => setCreateTouched((s) => new Set(s).add('code'))}
                  className={`${
                    createErrors.code && (createSubmitted || createTouched.has('code'))
                      ? errorInputClass
                      : inputClass
                  } font-mono`}
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor={`${baseId}-create-phase`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Nome da fase / ciclo <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-create-phase`}
                  type="text"
                  required
                  value={createDraft.phase}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, phase: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-vigStart`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Início vigência
                </label>
                <input
                  id={`${baseId}-create-vigStart`}
                  type="date"
                  value={createDraft.vigStart}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, vigStart: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-p0`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Preço Base P0 (R$/L) <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${baseId}-create-p0`}
                  type="text"
                  inputMode="decimal"
                  required
                  value={createDraft.p0}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, p0: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-wPct`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Peso Diesel (%)
                </label>
                <input
                  id={`${baseId}-create-wPct`}
                  type="text"
                  inputMode="decimal"
                  value={createDraft.wPct}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, wPct: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-thPct`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Gatilho (%)
                </label>
                <input
                  id={`${baseId}-create-thPct`}
                  type="text"
                  inputMode="decimal"
                  value={createDraft.thPct}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, thPct: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-prancha`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Tarifa Prancha (R$/km)
                </label>
                <input
                  id={`${baseId}-create-prancha`}
                  type="text"
                  inputMode="decimal"
                  value={createDraft.prancha}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, prancha: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-create-plat`}
                  className="block text-[12.5px] font-medium mb-1"
                >
                  Tarifa Plataforma (R$/km)
                </label>
                <input
                  id={`${baseId}-create-plat`}
                  type="text"
                  inputMode="decimal"
                  value={createDraft.plat}
                  onChange={(e) =>
                    setCreateDraft((p) => ({ ...p, plat: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-[#eaeeec] dark:border-[#1f2623] bg-[#f8faf9] dark:bg-[#151c19] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
              className="h-9 px-3.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] text-[13px] font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13px] font-medium cursor-pointer"
            >
              {createMode === 'phase' ? 'Criar nova fase' : 'Criar contrato'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Confirm Delete or Reset */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby={`${baseId}-confirm-dialog-title`}
        className="m-auto w-[min(420px,calc(100vw-2rem))] rounded-2xl border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#121715] text-[#111614] dark:text-[#f1f5f3] p-5 shadow-2xl space-y-4"
      >
        <div className="space-y-1.5">
          <h1
            id={`${baseId}-confirm-dialog-title`}
            className="font-[family-name:var(--font-display)] text-[16px] font-semibold"
          >
            {confirmAction?.type === 'delete'
              ? 'Excluir contrato?'
              : 'Restaurar contratos padrão?'}
          </h1>
          <p className="text-[13px] text-[#56615b] dark:text-[#93a098]">
            {confirmAction?.type === 'delete'
              ? `O contrato "${confirmAction.contract.code}" será removido do portfólio local. Caso seja um contrato padrão, você poderá recuperá-lo clicando em "Restaurar padrão".`
              : 'As alterações locais de parâmetros e exclusões serão substituídas pelos contratos padrão do sistema.'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => {
              setConfirmAction(null);
              confirmDialogRef.current?.close();
            }}
            className="h-9 px-3.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] text-[13px] font-medium cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmAction}
            className="h-9 px-4 rounded-lg bg-[#c4242a] hover:bg-[#a81d22] text-white text-[13px] font-medium cursor-pointer"
          >
            Confirmar
          </button>
        </div>
      </dialog>
    </motion.div>
  );
}
