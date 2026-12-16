'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  INITIAL_AUDIT_RECORDS,
  WorkspaceView,
  computeTariffMemory,
  formatBrl,
  formatContractVigency,
  getContractEffectiveAnpScope,
  isContractVigenciaAtiva,
  type AnpScopeKey,
  type AuditRecord,
  type Contract,
} from '@/lib/contracts-data';
import { ENTERPRISE_CONTRACTS } from '@/lib/contractsData';
import { ALL_INITIAL_ANP_HISTORY } from '@/lib/anpHistoryData';
import { mapSupabaseRowToAnpRecord, type SupabaseAnpRow } from '@/lib/anpServerUtils';
import { mergeAndSortAnpRecords } from '@/lib/anpUtils';
import { exportContractWorkbook } from '@/lib/export-xlsx';
import { EASE_OUT_SMOOTH } from '@/lib/motion-presets';
import {
  STORAGE_KEYS,
  getStoredItem,
  mergeContractsWithDefaults,
  sanitizeStoredAnpData,
  setStoredItem,
} from '@/lib/storage';
import type { AnpPriceRecord, ContractConfig, HomologationRecord } from '@/lib/types';
import {
  anpScopeToKey,
  buildDynamicAnpScopeMap,
  contractConfigToUiContract,
  homologationToAuditRecord,
  keyToAnpScope,
} from '@/lib/ui-adapters';
import { AnimatedNumber } from './AnimatedNumber';
import { BrandLogo } from './BrandLogo';
import { MemoriaView } from './MemoriaView';
import { AnpHistoryView } from './AnpHistoryView';
import { PrintDossier } from './PrintDossier';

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

const INITIAL_UI_CONTRACTS: Contract[] = ENTERPRISE_CONTRACTS.map(contractConfigToUiContract);

export function WorkspaceApp() {
  const prefersReduced = useReducedMotion();

  const [contracts, setContracts] = useState<Contract[]>(INITIAL_UI_CONTRACTS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_UI_CONTRACTS[0].id);
  const [scope, setScope] = useState<AnpScopeKey>('TL');
  const [view, setView] = useState<WorkspaceView>('memoria');
  const [anpRecords, setAnpRecords] = useState<AnpPriceRecord[]>(ALL_INITIAL_ANP_HISTORY);
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>(INITIAL_AUDIT_RECORDS);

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

  // Hydrate theme, contracts, ANP localStorage + live Supabase /api/anp-history
  useEffect(() => {
    let active = true;

    const rafId = window.requestAnimationFrame(() => {
      try {
        // 1. Theme
        const storedTheme = getStoredItem<'dark' | 'light' | null>(STORAGE_KEYS.THEME, null);
        const prefersDark =
          storedTheme === 'dark' ||
          (!storedTheme &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches);
        setIsDark(prefersDark);
        document.documentElement.classList.toggle('dark', prefersDark);

        // 2. Contracts (merged with defaults)
        const storedConfigs = getStoredItem<ContractConfig[]>(
          STORAGE_KEYS.CONTRACTS,
          ENTERPRISE_CONTRACTS
        );
        const mergedConfigs = mergeContractsWithDefaults(storedConfigs);
        setStoredItem(STORAGE_KEYS.CONTRACTS, mergedConfigs);
        const uiContracts = mergedConfigs.map(contractConfigToUiContract);
        setContracts(uiContracts);

        // 3. Active Contract & ANP Scope (supporting optional URL query params)
        const params = new URLSearchParams(window.location.search);
        const queryContractId = params.get('contract');
        const queryScope = params.get('scope');

        const storedActiveId = getStoredItem<string>(
          STORAGE_KEYS.ACTIVE_CONTRACT_ID,
          uiContracts[0]?.id || 'ct-eldorado'
        );
        const resolvedId =
          queryContractId && uiContracts.some((c) => c.id === queryContractId)
            ? queryContractId
            : uiContracts.some((c) => c.id === storedActiveId)
              ? storedActiveId
              : uiContracts[0]?.id || 'ct-eldorado';
        setSelectedId(resolvedId);

        const resolvedConfig =
          mergedConfigs.find((c) => c.id === resolvedId) || mergedConfigs[0];

        if (queryScope === 'TL' || queryScope === 'MS') {
          setScope(queryScope);
        } else {
          const storedScope = getStoredItem(
            STORAGE_KEYS.ANP_SCOPE,
            resolvedConfig?.defaultAnpScope || 'TRES_LAGOAS'
          );
          setScope(anpScopeToKey(storedScope));
        }

        // 4. ANP Records (localStorage sanitized + merged)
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

        // 5. Homologation / Audit records
        const storedHomologations = getStoredItem<HomologationRecord[]>(
          STORAGE_KEYS.HOMOLOGATION_RECORDS,
          []
        );
        if (Array.isArray(storedHomologations) && storedHomologations.length > 0) {
          setAuditRecords(
            storedHomologations.map((rec) =>
              homologationToAuditRecord(rec, resolvedConfig?.contractNumber)
            )
          );
        }

        // 6. Live hydration from Supabase /api/anp-history
        const baseP0 = resolvedConfig?.baseP0 || 5.96;
        const threshold = resolvedConfig?.triggerThreshold || 0.08;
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
              mapSupabaseRowToAnpRecord(row, baseP0, threshold)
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
      window.cancelAnimationFrame(rafId);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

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

  const activeContract = useMemo(
    () => contracts.find((c) => c.id === selectedId) ?? contracts[0],
    [contracts, selectedId]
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

  const handleChangeScope = (nextScope: AnpScopeKey) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setStoredItem(STORAGE_KEYS.ANP_SCOPE, keyToAnpScope(nextScope));
    notify(`Praça ANP alterada para ${anpScopeMap[nextScope].shortLabel}.`);
  };

  const handleExportXlsx = () => {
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

      const incomingRows: SupabaseAnpRow[] = Array.isArray(data.allSyncedRecords)
        ? data.allSyncedRecords
        : [data.recordMS, data.recordTL].filter(Boolean);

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

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      setLastSyncNote(`Coleta ${activeAnp.collectionDate} · Sincronizado às ${hh}:${mm}`);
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
          <div className="mt-auto pt-4 px-1 space-y-3">
            <div className="p-3 rounded-xl bg-white/65 dark:bg-[#131917] border border-[#e3e8e5] dark:border-[#1f2623] text-[12px] tabular-nums-strict">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#111614] dark:text-[#f1f5f3]">
                  Boletim ANP
                </span>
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
              </div>
              <div className="mt-1 text-[11.5px] text-[#56615b] dark:text-[#89968f]">
                {lastSyncNote}
              </div>
            </div>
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

              {/* Excel .xlsx Export Action */}
              <button
                type="button"
                onClick={handleExportXlsx}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] text-[#111614] dark:text-[#f1f5f3] text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#167a45] dark:text-[#22a861]" />
                <span>Exportar .xlsx</span>
              </button>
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
                {view === 'memoria' && (
                  <MemoriaView
                    contract={activeContract}
                    anp={activeAnp}
                    calc={calc}
                    onOpenPrintPreview={() => setIsPrintOpen(true)}
                    onNavigateToContracts={() => handleSelectView('contratos')}
                  />
                )}
                {view === 'anp' && (
                  <AnpHistoryView
                    contract={activeContract}
                    anp={activeAnp}
                    calc={calc}
                    anpScopes={anpScopeMap}
                    onChangeScope={handleChangeScope}
                  />
                )}
                {view === 'contratos' && (
                  <div className="rounded-xl border border-dashed border-[#d0d7d3] dark:border-[#2a332f] bg-[#f8faf9] dark:bg-[#151c19] p-8 text-center space-y-2">
                    <SlidersHorizontal className="w-6 h-6 text-[#167a45] dark:text-[#22a861] mx-auto" />
                    <h2 className="font-[family-name:var(--font-display)] text-[17px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                      Contratos e Histórico (Etapa 2)
                    </h2>
                    <p className="text-[13.5px] text-[#56615b] dark:text-[#93a098] max-w-md mx-auto">
                      A gestão completa de contratos (criação, edição de parâmetros P0/tarifas, duplicação e histórico de homologações) será ativada na próxima etapa após validação desta interface.
                    </p>
                  </div>
                )}
                {view === 'alertas' && (
                  <div className="rounded-xl border border-dashed border-[#d0d7d3] dark:border-[#2a332f] bg-[#f8faf9] dark:bg-[#151c19] p-8 text-center space-y-2">
                    <Bell className="w-6 h-6 text-[#167a45] dark:text-[#22a861] mx-auto" />
                    <h2 className="font-[family-name:var(--font-display)] text-[17px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                      Alertas por E-mail (Etapa 2)
                    </h2>
                    <p className="text-[13.5px] text-[#56615b] dark:text-[#93a098] max-w-md mx-auto">
                      O painel de destinatários, desbloqueio por PIN administrativo, disparo SMTP e histórico de alertas via Supabase será ativado na Etapa 2.
                    </p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Print Preview Modal + Native Print A4 Sheet */}
      <PrintDossier
        isOpen={isPrintOpen}
        onClose={() => setIsPrintOpen(false)}
        contract={activeContract}
        anp={activeAnp}
        calc={calc}
        auditRecords={auditRecords}
      />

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
