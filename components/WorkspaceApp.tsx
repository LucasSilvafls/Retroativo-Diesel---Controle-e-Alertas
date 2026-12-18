'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  WorkspaceView,
  computeTariffMemory,
  formatBrl,
  formatContractVigency,
  formatIsoDateBr,
  getContractEffectiveAnpScope,
  isContractVigenciaAtiva,
  type AnpScopeKey,
  type AuditRecord,
  type Contract,
} from '@/lib/contracts-data';
import type { UserRole } from '@/lib/sessionCrypto';
import { ALL_INITIAL_ANP_HISTORY } from '@/lib/anpHistoryData';
import { mapSupabaseRowToAnpRecord, type SupabaseAnpRow } from '@/lib/anpServerUtils';
import { mergeAndSortAnpRecords } from '@/lib/anpUtils';
import { exportContractWorkbook } from '@/lib/export-xlsx';
import { EASE_OUT_SMOOTH } from '@/lib/motion-presets';
import {
  STORAGE_KEYS,
  getStoredItem,
  purgeSensitiveBrowserStorage,
  sanitizeStoredAnpData,
  setStoredItem,
} from '@/lib/storage';
import type { AnpPriceRecord } from '@/lib/types';
import {
  anpScopeToKey,
  buildDynamicAnpScopeMap,
  keyToAnpScope,
} from '@/lib/ui-adapters';
import { AlertsView } from './AlertsView';
import { AnimatedNumber } from './AnimatedNumber';
import { BrandLogo } from './BrandLogo';
import { ContractsView } from './ContractsView';
import { MemoriaView } from './MemoriaView';
import { AnpHistoryView } from './AnpHistoryView';
import { PrintDossier } from './PrintDossier';
import { RestrictedBanner } from './RestrictedBanner';

interface SessionUserInfo {
  id: string;
  email: string;
  nome: string;
  role: UserRole;
  canExport: boolean;
}

const NAV_ITEMS: {
  id: WorkspaceView;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'memoria', label: 'Memória e Tarifas', icon: LayoutDashboard },
  { id: 'anp', label: 'Série Histórica ANP', icon: TrendingUp },
  { id: 'contratos', label: 'Contratos e Histórico', icon: SlidersHorizontal },
  { id: 'alertas', label: 'Alertas por E-mail', icon: Bell },
];

export function WorkspaceApp() {
  const router = useRouter();
  const prefersReduced = useReducedMotion();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [scope, setScope] = useState<AnpScopeKey>('TL');
  const [view, setView] = useState<WorkspaceView>('memoria');
  const [anpRecords, setAnpRecords] = useState<AnpPriceRecord[]>(ALL_INITIAL_ANP_HISTORY);
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>([]);

  const [loadingAuth, setLoadingAuth] = useState(true);
  const [currentUser, setCurrentUser] = useState<SessionUserInfo | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(false);
  const [contractsMasked, setContractsMasked] = useState(true);
  const [operatorName, setOperatorName] = useState('Gestão Contratual');
  const initialViewSetRef = useRef(false);

  const [isDark, setIsDark] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncNote, setLastSyncNote] = useState('Coleta 31/10/2026 · Base oficial');

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 3000);
  }, []);

  const refreshContractsFromServer = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/contracts', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal,
      });
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      if (!res.ok) return;
      const payload = await res.json();
      if (!payload?.success || signal?.aborted) return;

      const role = (payload.role || payload.user?.role || 'AUDITOR') as UserRole;
      const canEdit = Boolean(payload.canEdit ?? role !== 'AUDITOR');
      const canExport = role === 'AUDITOR' ? false : Boolean(payload.canExport);

      if (payload.user) {
        setCurrentUser({
          id: payload.user.id,
          email: payload.user.email,
          nome: payload.user.nome,
          role,
          canExport,
        });
        setOperatorName(payload.user.nome || payload.user.email);
      }

      if (!initialViewSetRef.current) {
        initialViewSetRef.current = true;
        if (role === 'AUDITOR') {
          setView('anp');
        }
      }

      setIsAdminUnlocked(canEdit);
      setPinConfigured(false);
      setContractsMasked(Boolean(payload.masked || role === 'AUDITOR'));

      if (Array.isArray(payload.contracts) && payload.contracts.length > 0) {
        const fetchedContracts = payload.contracts as Contract[];
        setContracts(fetchedContracts);
        setSelectedId((prevId) => {
          const params = new URLSearchParams(window.location.search);
          const queryContractId = params.get('contract');
          if (queryContractId && fetchedContracts.some((c) => c.id === queryContractId)) {
            return queryContractId;
          }
          if (fetchedContracts.some((c) => c.id === prevId)) {
            return prevId;
          }
          const storedActiveId = getStoredItem<string>(
            STORAGE_KEYS.ACTIVE_CONTRACT_ID,
            fetchedContracts[0].id
          );
          return fetchedContracts.some((c) => c.id === storedActiveId)
            ? storedActiveId
            : fetchedContracts[0].id;
        });
      }

      if (Array.isArray(payload.auditRecords)) {
        setAuditRecords(payload.auditRecords as AuditRecord[]);
      }
    } catch {
      // Mantém estado atual caso offline
    } finally {
      if (!signal?.aborted) {
        setLoadingAuth(false);
      }
    }
  }, [router]);

  // Hydrate theme, server contracts (/api/contracts), ANP localStorage + live Supabase /api/anp-history
  useEffect(() => {
    let active = true;
    const contractsController = new AbortController();

    const rafId = window.requestAnimationFrame(() => {
      try {
        // 0. Expurga dados sensíveis/legados do Web Storage (LGPD + Single Source of Truth)
        purgeSensitiveBrowserStorage();

        // 1. Theme
        const storedTheme = getStoredItem<'dark' | 'light' | null>(STORAGE_KEYS.THEME, null);
        const prefersDark =
          storedTheme === 'dark' ||
          (!storedTheme &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches);
        setIsDark(prefersDark);
        document.documentElement.classList.toggle('dark', prefersDark);

        // 2. ANP Scope (supporting optional URL query params)
        const params = new URLSearchParams(window.location.search);
        const queryScope = params.get('scope');
        if (queryScope === 'TL' || queryScope === 'MS') {
          setScope(queryScope);
        } else {
          const storedScope = getStoredItem(STORAGE_KEYS.ANP_SCOPE, 'TRES_LAGOAS');
          setScope(anpScopeToKey(storedScope));
        }

        // 3. ANP Records (localStorage sanitized + merged)
        const storedAnp = getStoredItem<AnpPriceRecord[]>(
          STORAGE_KEYS.ANP_DATA,
          ALL_INITIAL_ANP_HISTORY
        );
        const sanitizedAnp = mergeAndSortAnpRecords(
          sanitizeStoredAnpData(storedAnp),
          ALL_INITIAL_ANP_HISTORY
        );
        setAnpRecords(sanitizedAnp);
        setStoredItem(STORAGE_KEYS.ANP_DATA, sanitizedAnp);

        // 4. Hidratação canônica de contratos e trilha de auditoria no backend
        void refreshContractsFromServer(contractsController.signal);

        // 5. Live hydration from Supabase /api/anp-history
        fetch('/api/anp-history', { cache: 'no-store' })
          .then((res) => (res.ok ? res.json() : null))
          .then((payload) => {
            if (
              !active ||
              !payload?.success ||
              !Array.isArray(payload.records) ||
              payload.records.length === 0
            ) {
              return;
            }
            const dbMapped = (payload.records as SupabaseAnpRow[]).map((row) =>
              mapSupabaseRowToAnpRecord(row, 5.96, 0.08)
            );
            setAnpRecords((prev) => {
              const merged = mergeAndSortAnpRecords(dbMapped, prev);
              setStoredItem(STORAGE_KEYS.ANP_DATA, merged);
              return merged;
            });
            setLastSyncNote('Sincronizado com Supabase · Oficial');
          })
          .catch(() => {
            // Silently keep local fallback cache when offline or unconfigured
          });
      } catch {
        // Fallback safely to defaults if storage is unavailable
      }
    });

    return () => {
      active = false;
      contractsController.abort();
      window.cancelAnimationFrame(rafId);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [refreshContractsFromServer]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      setStoredItem(STORAGE_KEYS.THEME, next ? 'dark' : 'light');
      return next;
    });
  };

  const anpScopeMap = useMemo(
    () => buildDynamicAnpScopeMap(anpRecords),
    [anpRecords]
  );

  const isAuditor = currentUser?.role === 'AUDITOR' || contractsMasked;
  const canExportExcel = Boolean(currentUser && currentUser.role !== 'AUDITOR' && currentUser.canExport);

  const fallbackRestrictedContract: Contract = useMemo(
    () => ({
      id: 'loading-restricted',
      code: 'CT-BLOQUEADO-01',
      shortCode: 'SIGIL-01',
      client: 'Carregando sessão...',
      phase: 'Acesso Restrito',
      vig: 'Acesso Restrito',
      p0: 0,
      p0Date: 'Bloqueado',
      w: 0,
      th: 0,
      prancha: 0,
      plat: 0,
      isRestricted: true,
    }),
    []
  );

  const activeContract = useMemo(
    () =>
      contracts.find((c) => c.id === selectedId) ??
      contracts[0] ??
      fallbackRestrictedContract,
    [contracts, selectedId, fallbackRestrictedContract]
  );

  const activeAnp = useMemo(
    () => getContractEffectiveAnpScope(anpScopeMap[scope], activeContract),
    [anpScopeMap, scope, activeContract]
  );

  const calc = useMemo(
    () => computeTariffMemory(activeContract, activeAnp.p1),
    [activeContract, activeAnp.p1]
  );

  const activeTriggeredCount = useMemo(() => {
    const baseScope = anpScopeMap[scope];
    let count = 0;
    for (const ct of contracts) {
      if (!isContractVigenciaAtiva(ct)) continue;
      const effectiveAnp = getContractEffectiveAnpScope(baseScope, ct);
      const itemCalc = computeTariffMemory(ct, effectiveAnp.p1);
      if (itemCalc.trig) count += 1;
    }
    return count;
  }, [anpScopeMap, contracts, scope]);

  const handleSelectContract = (id: string) => {
    setSelectedId(id);
    setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, id);
    notify('Contrato ativo alterado.');
  };

  const handleUnlockContractsPin = useCallback(
    async (): Promise<{ ok: boolean; error?: string }> => {
      return { ok: false, error: 'Autenticação gerenciada exclusivamente por login 2FA.' };
    },
    []
  );

  const handleLockAdminSession = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Ignora erro local de rede
    }
    router.replace('/login');
    router.refresh();
  }, [router]);

  const handleAlertsAuthChange = useCallback(
    (authenticated: boolean) => {
      setIsAdminUnlocked((prev) => {
        if (prev !== authenticated) {
          void refreshContractsFromServer();
        }
        return authenticated;
      });
    },
    [refreshContractsFromServer]
  );

  const handleSaveContract = async (updated: Contract): Promise<boolean> => {
    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          contract: updated,
          operador: operatorName.trim() || 'Gestão Contratual',
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setIsAdminUnlocked(false);
        notify(data?.error || 'Sessão expirada. Informe o PIN administrativo.');
        return false;
      }

      if (!res.ok || !data?.success) {
        notify(data?.error || 'Não foi possível salvar os parâmetros contratuais.');
        return false;
      }

      if (Array.isArray(data.contracts) && data.contracts.length > 0) {
        setContracts(data.contracts as Contract[]);
      }
      if (data.auditRecord) {
        setAuditRecords((prev) => [data.auditRecord as AuditRecord, ...prev]);
      }
      notify(`Parâmetros de ${updated.shortCode} salvos e auditados no servidor.`);
      return true;
    } catch {
      notify('Erro de comunicação com a API de contratos.');
      return false;
    }
  };

  const handleCreateContract = async (
    created: Contract,
    closeSourceId?: string
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          contract: created,
          closeSourceId,
          operador: operatorName.trim() || 'Gestão Contratual',
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setIsAdminUnlocked(false);
        notify(data?.error || 'Sessão expirada. Informe o PIN administrativo.');
        return false;
      }

      if (!res.ok || !data?.success) {
        notify(data?.error || 'Não foi possível criar o contrato no servidor.');
        return false;
      }

      if (Array.isArray(data.contracts) && data.contracts.length > 0) {
        setContracts(data.contracts as Contract[]);
      }
      if (data.auditRecord) {
        setAuditRecords((prev) => [data.auditRecord as AuditRecord, ...prev]);
      }
      const nextId = (data.contract as Contract | undefined)?.id || created.id;
      setSelectedId(nextId);
      setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, nextId);
      notify(`Contrato ${created.shortCode} adicionado e auditado.`);
      return true;
    } catch {
      notify('Erro de comunicação com a API de contratos.');
      return false;
    }
  };

  const handleDeleteContract = async (id: string): Promise<boolean> => {
    if (contracts.length <= 1) {
      notify('É necessário manter ao menos 1 contrato no portfólio.');
      return false;
    }
    const target = contracts.find((c) => c.id === id);

    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          id,
          operador: operatorName.trim() || 'Gestão Contratual',
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setIsAdminUnlocked(false);
        notify(data?.error || 'Sessão expirada. Informe o PIN administrativo.');
        return false;
      }

      if (!res.ok || !data?.success || !Array.isArray(data.contracts)) {
        notify(data?.error || 'Não foi possível excluir o contrato.');
        return false;
      }

      const nextList = data.contracts as Contract[];
      setContracts(nextList);
      if (data.auditRecord) {
        setAuditRecords((prev) => [data.auditRecord as AuditRecord, ...prev]);
      }
      if (selectedId === id && nextList[0]?.id) {
        setSelectedId(nextList[0].id);
        setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, nextList[0].id);
      }
      notify(`Contrato ${target?.shortCode || ''} excluído e registrado em auditoria.`);
      return true;
    } catch {
      notify('Erro de comunicação com a API de contratos.');
      return false;
    }
  };

  const handleResetContracts = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          operador: operatorName.trim() || 'Gestão Contratual',
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setIsAdminUnlocked(false);
        notify(data?.error || 'Sessão expirada. Informe o PIN administrativo.');
        return false;
      }

      if (!res.ok || !data?.success || !Array.isArray(data.contracts)) {
        notify(data?.error || 'Não foi possível restaurar o portfólio padrão.');
        return false;
      }

      const nextList = data.contracts as Contract[];
      setContracts(nextList);
      if (data.auditRecord) {
        setAuditRecords((prev) => [data.auditRecord as AuditRecord, ...prev]);
      }
      const firstId = nextList[0]?.id || '';
      if (firstId) {
        setSelectedId(firstId);
        setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, firstId);
      }
      notify('Carteira de contratos restaurada e auditada no servidor.');
      return true;
    } catch {
      notify('Erro de comunicação com a API de contratos.');
      return false;
    }
  };

  const handleChangeScope = (nextScope: AnpScopeKey) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setStoredItem(STORAGE_KEYS.ANP_SCOPE, keyToAnpScope(nextScope));
    notify(`Praça ANP alterada para ${anpScopeMap[nextScope].shortLabel}.`);
  };

  const handleExportXlsx = () => {
    if (!canExportExcel || isAuditor) {
      notify('Exportação de planilhas bloqueada para o seu perfil de acesso.');
      return;
    }
    try {
      const filename = exportContractWorkbook(
        activeContract,
        activeAnp,
        calc,
        auditRecords
      );
      notify(`Planilha exportada: ${filename}`);
    } catch {
      notify('Não foi possível gerar a planilha .xlsx neste navegador.');
    }
  };

  const handleSyncAnp = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await fetch('/api/sync-anp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseP0: activeContract.p0,
          triggerThreshold: activeContract.th,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        notify(`Falha na sincronização: ${data?.error || `HTTP ${res.status}`}`);
        return;
      }

      const incomingRows: SupabaseAnpRow[] =
        Array.isArray(data.allRecords) && data.allRecords.length > 0
          ? data.allRecords
          : Array.isArray(data.syncedRecords) && data.syncedRecords.length > 0
            ? data.syncedRecords
            : [data.recordMS, data.recordTresLagoas, data.recordTL].filter(Boolean);

      if (incomingRows.length > 0) {
        const mapped = incomingRows.map((row) =>
          mapSupabaseRowToAnpRecord(row, activeContract.p0, activeContract.th)
        );
        setAnpRecords((prev) => {
          const merged = mergeAndSortAnpRecords(mapped, prev);
          setStoredItem(STORAGE_KEYS.ANP_DATA, merged);
          return merged;
        });
      }

      const latestScopeRow: SupabaseAnpRow | undefined =
        scope === 'MS'
          ? data.recordMS || incomingRows[0]
          : data.recordTresLagoas || data.recordMS || incomingRows[0];
      const syncedCollectionBr = latestScopeRow?.data_fim_semana
        ? formatIsoDateBr(String(latestScopeRow.data_fim_semana).slice(0, 10))
        : '';

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      setLastSyncNote(
        `Coleta ${syncedCollectionBr || activeAnp.collectionDate} · Sincronizado às ${hh}:${mm}`
      );
      notify(data.message || 'Boletim oficial da ANP sincronizado com o Supabase.');
    } catch {
      notify('Não foi possível conectar à API de sincronização ANP.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSelectView = (nextView: WorkspaceView) => {
    setView(nextView);
    setSidebarOpen(false);
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#f4f6f5] dark:bg-[#0b0e0d] text-[#111614] dark:text-[#f1f5f3] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#167a45] dark:text-[#22a861]" />
        <p className="text-[13px] text-[#56615b] dark:text-[#93a098]">
          Verificando sessão autenticada e permissões...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6f5] dark:bg-[#0b0e0d] text-[#111614] dark:text-[#f1f5f3] transition-colors duration-200">
      {/* Main Interactive Workspace (hidden during native A4 printing) */}
      <div className="no-print min-h-screen lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
        {/* Mobile Sidebar Backdrop */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] lg:hidden"
            />
          )}
        </AnimatePresence>

        {/* L-FRAME SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-[264px] lg:w-auto lg:sticky lg:top-0 lg:h-screen flex flex-col px-3.5 py-4 bg-[#f4f6f5] dark:bg-[#0b0e0d] border-r lg:border-r-0 border-[#e3e8e5] dark:border-[#1c2320] transition-transform duration-200 ease-out lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0 shadow-2xl lg:shadow-none' : '-translate-x-full'
          }`}
        >
          {/* Brand Row */}
          <div className="px-2 pb-4 flex items-center justify-between gap-2">
            <BrandLogo className="h-[24px] w-auto" />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Fechar menu lateral"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] text-[#56615b] dark:text-[#93a098] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Contract Picker */}
          <div className="mx-1 mb-5 p-3 rounded-xl bg-white/75 dark:bg-[#131917] border border-[#e3e8e5] dark:border-[#1f2623]">
            {isAuditor ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#b45309] dark:text-[#f59e0b]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Contratos Travados</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#56615b] dark:text-[#89968f]">
                  Tarifas, P0, gatilhos e valores contratuais estão mascarados para o perfil Auditor.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="sideContract"
                    className="block text-[11.5px] font-medium text-[#56615b] dark:text-[#89968f]"
                  >
                    Contrato ativo
                  </label>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
                      isContractVigenciaAtiva(activeContract)
                        ? 'text-[#167a45] dark:text-[#22a861]'
                        : 'text-[#848f89] dark:text-[#78857e]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full ${
                        isContractVigenciaAtiva(activeContract)
                          ? 'bg-[#167a45] dark:bg-[#22a861]'
                          : 'bg-[#9aa59f] dark:bg-[#5e6b64]'
                      }`}
                    />
                    <span>
                      {isContractVigenciaAtiva(activeContract)
                        ? 'Em vigência'
                        : 'Encerrado'}
                    </span>
                  </span>
                </div>
                <div className="relative">
                  <select
                    id="sideContract"
                    value={activeContract.id}
                    onChange={(e) => handleSelectContract(e.target.value)}
                    className="w-full h-8.5 pl-2.5 pr-8 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13px] font-medium text-[#111614] dark:text-[#f1f5f3] appearance-none cursor-pointer focus:outline-2 focus:outline-[#167a45]"
                  >
                    {contracts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.client.split(' ')[0]} · {c.phase}
                        {isContractVigenciaAtiva(c) ? '' : ' (Encerrado)'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#56615b] dark:text-[#89968f] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px] text-[#56615b] dark:text-[#89968f] tabular-nums-strict">
                  <span className="font-mono truncate">{activeContract.shortCode}</span>
                  <span className="font-mono whitespace-nowrap">
                    P0:{' '}
                    <AnimatedNumber
                      value={activeContract.p0}
                      formatter={formatBrl}
                    />
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#68736d] dark:text-[#7d8a83] truncate tabular-nums-strict">
                  {formatContractVigency(activeContract)}
                </div>
              </>
            )}
          </div>

          {/* Navigation */}
          <div className="px-2.5 mb-1.5 text-[11.5px] font-medium text-[#68736d] dark:text-[#78857e]">
            Gestão tarifária
          </div>
          <nav className="flex flex-col gap-1" aria-label="Navegação principal">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleSelectView(item.id)}
                  className={`relative w-full h-9.5 px-2.5 rounded-lg flex items-center gap-2.5 text-[13.5px] text-left whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#167a45] ${
                    isActive
                      ? 'text-[#111614] dark:text-[#f1f5f3] font-medium'
                      : 'text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3] hover:bg-white/60 dark:hover:bg-[#151c19]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebarActiveNav"
                      transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                      className="absolute inset-0 rounded-lg bg-[#e3eae6] dark:bg-[#1c2621]"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-[#167a45] dark:text-[#22a861]'
                        : 'text-[#68736d] dark:text-[#7f8c85]'
                    }`}
                  />
                  <span className="relative z-10 flex-1 truncate">
                    {item.label}
                  </span>
                  {item.id === 'alertas' && activeTriggeredCount > 0 && (
                    <span className="relative z-10 font-mono text-[11px] font-semibold text-[#c4242a] dark:text-[#f05252] tabular-nums-strict">
                      {activeTriggeredCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Sidebar Footer */}
          <div className="mt-auto pt-4 px-1 space-y-2.5">
            {currentUser?.role === 'ADMIN' && (
              <Link
                href="/admin/acessos"
                className="w-full h-9 px-3 rounded-xl border border-[#b9dfc9] dark:border-[#1e4630] bg-[#f4fbf7] dark:bg-[#122119] hover:bg-[#e8f5ee] dark:hover:bg-[#162d21] text-[12.5px] font-medium text-[#167a45] dark:text-[#22a861] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Gestão de Acessos</span>
              </Link>
            )}

            <div className="p-3 rounded-xl bg-white/65 dark:bg-[#131917] border border-[#e3e8e5] dark:border-[#1f2623] text-[12px] tabular-nums-strict">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#111614] dark:text-[#f1f5f3]">
                  Boletim ANP
                </span>
                {!isAuditor && (
                  <button
                    type="button"
                    onClick={() => void handleSyncAnp()}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`}
                    />
                    <span>{isSyncing ? 'Verificando' : 'Sincronizar'}</span>
                  </button>
                )}
              </div>
              <div className="mt-1 text-[11.5px] text-[#56615b] dark:text-[#89968f]">
                {lastSyncNote}
              </div>
            </div>

            {currentUser && (
              <div className="p-3 rounded-xl bg-white/85 dark:bg-[#131917] border border-[#e3e8e5] dark:border-[#1f2623] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-[#111614] dark:text-[#f1f5f3] truncate">
                      {currentUser.nome}
                    </div>
                    <div className="text-[11px] font-mono text-[#56615b] dark:text-[#89968f] truncate">
                      {currentUser.email}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                      currentUser.role === 'ADMIN'
                        ? 'bg-[#e8f5ee] dark:bg-[#152d21] text-[#167a45] dark:text-[#22a861]'
                        : currentUser.role === 'GESTOR'
                          ? 'bg-[#e0f2fe] dark:bg-[#13293a] text-[#0369a1] dark:text-[#38bdf8]'
                          : 'bg-[#fef3c7] dark:bg-[#2f2411] text-[#b45309] dark:text-[#f59e0b]'
                    }`}
                  >
                    {currentUser.role}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLockAdminSession()}
                  className="w-full h-8 px-2.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#fff5f5] dark:hover:bg-[#2a1617] hover:text-[#c4242a] dark:hover:text-[#fca5a5] text-[12px] font-medium text-[#56615b] dark:text-[#93a098] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Encerrar sessão</span>
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT WORK COLUMN */}
        <div className="min-w-0 flex flex-col min-h-screen">
          {/* L-FRAME TOP BAR */}
          <header className="min-h-[54px] px-3 sm:px-5 lg:pl-3 lg:pr-5 py-2 flex flex-wrap items-center justify-between gap-3 bg-[#f4f6f5] dark:bg-[#0b0e0d]">
            <div className="flex items-center gap-2.5 min-w-0 text-[13px] text-[#56615b] dark:text-[#93a098]">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Abrir menu lateral"
                className="lg:hidden inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] text-[#111614] dark:text-[#f1f5f3] text-[12.5px] font-medium cursor-pointer"
              >
                <Menu className="w-4 h-4" />
                <span>Menu</span>
              </button>
              <span className="font-medium text-[#111614] dark:text-[#f1f5f3] truncate">
                {activeContract.client}
              </span>
              <span aria-hidden="true" className="text-[#9aa59f] dark:text-[#4a5751]">
                /
              </span>
              <span className="truncate">{activeContract.phase}</span>
              {!isContractVigenciaAtiva(activeContract) && (
                <>
                  <span aria-hidden="true" className="text-[#9aa59f] dark:text-[#4a5751]">
                    ·
                  </span>
                  <span className="text-[12px] font-medium text-[#b45309] dark:text-[#f59e0b] whitespace-nowrap shrink-0">
                    Fora de vigência
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* ANP Market Scope Segmented Control */}
              <div
                className="inline-flex p-0.5 rounded-lg bg-[#e4eae6] dark:bg-[#171f1b]"
                role="group"
                aria-label="Praça de Referência ANP"
              >
                {(['TL', 'MS'] as AnpScopeKey[]).map((key) => {
                  const data = getContractEffectiveAnpScope(
                    anpScopeMap[key],
                    activeContract
                  );
                  const active = scope === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleChangeScope(key)}
                      className={`relative h-7 px-2.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 tabular-nums-strict transition-colors cursor-pointer ${
                        active
                          ? 'text-[#111614] dark:text-[#f1f5f3]'
                          : 'text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="scopeIndicator"
                          transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                          className="absolute inset-0 rounded-md bg-white dark:bg-[#232d28] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">
                        {data.shortLabel} · {formatBrl(data.p1)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Light / Dark Mode Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  isDark
                    ? 'Alternar para modo claro'
                    : 'Alternar para modo escuro'
                }
                title={isDark ? 'Modo claro' : 'Modo escuro'}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] text-[#56615b] dark:text-[#a8b5ae] hover:text-[#111614] dark:hover:text-[#f1f5f3] transition-colors cursor-pointer shrink-0"
              >
                {isDark ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>

              {/* Excel .xlsx Export Action (bloqueado para AUDITOR ou canExport=false) */}
              {canExportExcel && !isAuditor && (
                <button
                  type="button"
                  onClick={handleExportXlsx}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] text-[#111614] dark:text-[#f1f5f3] text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#167a45] dark:text-[#22a861]" />
                  <span>Exportar .xlsx</span>
                </button>
              )}
            </div>
          </header>

          {/* INSET WORK SHEET */}
          <main className="flex-1 bg-white dark:bg-[#121715] border border-[#e3e8e5] dark:border-[#1f2623] rounded-2xl mx-2 mb-2 lg:ml-0 lg:mr-2.5 lg:mb-2.5 px-5 py-6 sm:px-7 sm:py-7 min-w-0">
            <AnimatePresence mode="wait">
              <motion.div
                key={view}
                initial={{ opacity: 1 }}
                animate={{ opacity: 1 }}
                exit={
                  prefersReduced
                    ? { opacity: 0, transition: { duration: 0.01 } }
                    : {
                        opacity: 0,
                        y: -6,
                        transition: { duration: 0.14, ease: EASE_OUT_SMOOTH },
                      }
                }
              >
                {view === 'memoria' &&
                  (isAuditor ? (
                    <RestrictedBanner
                      sectionTitle="Memória de Cálculo e Tarifas"
                      onGoToAnp={() => handleSelectView('anp')}
                    />
                  ) : (
                    <MemoriaView
                      contract={activeContract}
                      anp={activeAnp}
                      calc={calc}
                      onOpenPrintPreview={() => setIsPrintOpen(true)}
                      onNavigateToContracts={() => handleSelectView('contratos')}
                    />
                  ))}
                {view === 'anp' && (
                  <AnpHistoryView
                    contract={activeContract}
                    anp={activeAnp}
                    calc={calc}
                    anpScopes={anpScopeMap}
                    onChangeScope={handleChangeScope}
                  />
                )}
                {view === 'contratos' &&
                  (isAuditor ? (
                    <RestrictedBanner
                      sectionTitle="Contratos, Gatilhos e Histórico"
                      onGoToAnp={() => handleSelectView('anp')}
                    />
                  ) : (
                    <ContractsView
                      contracts={contracts}
                      activeContract={activeContract}
                      anp={activeAnp}
                      baseAnpScope={anpScopeMap[scope]}
                      calc={calc}
                      auditRecords={auditRecords}
                      isAdminUnlocked={isAdminUnlocked}
                      pinConfigured={pinConfigured}
                      contractsMasked={contractsMasked}
                      operatorName={operatorName}
                      onChangeOperatorName={setOperatorName}
                      onUnlockPin={handleUnlockContractsPin}
                      onLockSession={handleLockAdminSession}
                      onSelectContract={handleSelectContract}
                      onSaveContract={handleSaveContract}
                      onCreateContract={handleCreateContract}
                      onDeleteContract={handleDeleteContract}
                      onResetContracts={handleResetContracts}
                    />
                  ))}
                {view === 'alertas' &&
                  (isAuditor ? (
                    <RestrictedBanner
                      sectionTitle="Alertas Corporativos por E-mail"
                      description="A gestão de destinatários, histórico de disparos e alertas de gatilho contratual está bloqueada para o perfil Auditor."
                      onGoToAnp={() => handleSelectView('anp')}
                    />
                  ) : (
                    <AlertsView
                      contracts={contracts}
                      activeContract={activeContract}
                      anp={activeAnp}
                      baseAnpScope={anpScopeMap[scope]}
                      calc={calc}
                      onNotify={notify}
                      onAuthChange={handleAlertsAuthChange}
                    />
                  ))}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Print Preview Modal + Native Print A4 Sheet (desabilitado para AUDITOR) */}
      {!isAuditor && (
        <PrintDossier
          isOpen={isPrintOpen}
          onClose={() => setIsPrintOpen(false)}
          contract={activeContract}
          anp={activeAnp}
          calc={calc}
          auditRecords={auditRecords}
        />
      )}

      {/* Subtle Floating Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            role="status"
            aria-live="polite"
            className="no-print fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#111614] dark:bg-[#f1f5f3] text-white dark:text-[#111614] text-[13px] font-medium shadow-xl"
          >
            <CheckCircle2 className="w-4 h-4 text-[#22a861] dark:text-[#167a45] shrink-0" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
