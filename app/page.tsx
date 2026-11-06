'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileSpreadsheet,
  Printer,
  ShieldCheck,
  TrendingUp,
  AlertCircle,
  FileCheck,
  Coins,
  Sliders,
} from 'lucide-react';
import {
  ContractConfig,
  ScenarioResult,
  HomologationRecord,
  RetroactiveSimulation,
  AnpPriceRecord,
} from '@/lib/types';
import { Header } from '@/components/Header';
import { ContractBanner } from '@/components/ContractBanner';
import { KpiGrid } from '@/components/KpiGrid';
import { CalculationMemory } from '@/components/CalculationMemory';
import { SensitivityMatrix } from '@/components/SensitivityMatrix';
import { RetroactiveCalculator } from '@/components/RetroactiveCalculator';
import { HomologationModal } from '@/components/HomologationModal';
import { AuditHistoryModal } from '@/components/AuditHistoryModal';
import { ContractConfigModal } from '@/components/ContractConfigModal';
import { PrintDossier } from '@/components/PrintDossier';
import { AnpChart } from '@/components/AnpChart';
import { AnpHistoryTable } from '@/components/AnpHistoryTable';
import { ClientContractSwitcher } from '@/components/ClientContractSwitcher';
import { INITIAL_ANP_HISTORY } from '@/lib/anpHistoryData';
import { ENTERPRISE_CONTRACTS } from '@/lib/contractsData';
import { exportContractToExcel } from '@/lib/excelExport';
import { getTriggerMonthsFromAnp, buildSyncedRetroEntries } from '@/lib/anpUtils';
import {
  STORAGE_KEYS,
  getStoredItem,
  setStoredItem,
  mergeContractsWithDefaults,
} from '@/lib/storage';

const INITIAL_CONFIG: ContractConfig = ENTERPRISE_CONTRACTS[0];

const INITIAL_TRIGGER_MONTHS = getTriggerMonthsFromAnp(
  INITIAL_ANP_HISTORY,
  INITIAL_CONFIG.baseP0,
  INITIAL_CONFIG.triggerThreshold
);

const INITIAL_RETRO_ENTRIES: RetroactiveSimulation[] = buildSyncedRetroEntries(INITIAL_TRIGGER_MONTHS);

const INITIAL_AUDIT_LOG: HomologationRecord[] = [
  {
    id: 'HOM-2025-06',
    homologatedAt: '30/06/2025 14:20',
    effectiveDate: '2025-07-01',
    operator: 'Gestão Contratual (GC)',
    previousP0: 5.48,
    newP0: 5.96,
    deltaGrossPercent: 8.75,
    deltaApprovedPercent: 3.89,
    multiplier: 1.0389,
    newRatePrancha: 8.62,
    newRatePlataforma: 6.1,
    notes: 'Virada semestral conforme cláusula de repactuação ordinária do frete florestal.',
    status: 'Efetivado',
    procedureCode: 'fn_homologar_reajuste_v1',
  },
];

export default function ReajusteTarifarioPage() {
  const [activeTab, setActiveTab] = useState<'cockpit' | 'anp-history'>('cockpit');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [contracts, setContracts] = useState<ContractConfig[]>(ENTERPRISE_CONTRACTS);
  const [config, setConfig] = useState<ContractConfig>(INITIAL_CONFIG);
  const [sliderP1, setSliderP1] = useState<number>(INITIAL_CONFIG.currentP1);
  const [isRefreshingAnp, setIsRefreshingAnp] = useState(false);
  const [isHomologationModalOpen, setIsHomologationModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [retroEntries, setRetroEntries] = useState<RetroactiveSimulation[]>(INITIAL_RETRO_ENTRIES);
  const [homologationRecords, setHomologationRecords] =
    useState<HomologationRecord[]>(INITIAL_AUDIT_LOG);
  const [anpData, setAnpData] = useState<AnpPriceRecord[]>(INITIAL_ANP_HISTORY);
  const [selectedAnpId, setSelectedAnpId] = useState<string | undefined>('anp-2026-w44');
  const [isHydrated, setIsHydrated] = useState(false);
  const [retroEntriesByContract, setRetroEntriesByContract] = useState<
    Record<string, RetroactiveSimulation[]>
  >({});

  // Hydrate states from localStorage on client mount
  useEffect(() => {
    try {
      // 1. Theme
      const storedTheme = getStoredItem<'dark' | 'light'>(STORAGE_KEYS.THEME, 'dark');
      setTheme(storedTheme);

      // 2. Contracts (merged with defaults)
      const storedContracts = getStoredItem<ContractConfig[]>(
        STORAGE_KEYS.CONTRACTS,
        ENTERPRISE_CONTRACTS
      );
      const mergedContracts = mergeContractsWithDefaults(storedContracts);
      setContracts(mergedContracts);

      // 3. Active Contract
      const storedActiveId = getStoredItem<string>(
        STORAGE_KEYS.ACTIVE_CONTRACT_ID,
        mergedContracts[0]?.id || 'ct-eldorado'
      );
      const activeContract =
        mergedContracts.find((c) => c.id === storedActiveId) ||
        mergedContracts[0] ||
        INITIAL_CONFIG;
      setConfig(activeContract);

      // 4. Slider P1
      const storedSliderP1 = getStoredItem<number>(
        STORAGE_KEYS.SLIDER_P1,
        activeContract.currentP1
      );
      setSliderP1(storedSliderP1);

      // 5. ANP History Data
      const storedAnp = getStoredItem<AnpPriceRecord[]>(
        STORAGE_KEYS.ANP_DATA,
        INITIAL_ANP_HISTORY
      );
      setAnpData(storedAnp);

      // 6. Homologation Records
      const storedHomologations = getStoredItem<HomologationRecord[]>(
        STORAGE_KEYS.HOMOLOGATION_RECORDS,
        INITIAL_AUDIT_LOG
      );
      setHomologationRecords(storedHomologations);

      // 7. Retroactive entries map per contract
      const storedRetroMap = getStoredItem<Record<string, RetroactiveSimulation[]>>(
        STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT,
        {}
      );
      setRetroEntriesByContract(storedRetroMap);

      const contractKey =
        activeContract.id || activeContract.contractNumber || activeContract.client;
      const savedEntries = storedRetroMap[contractKey];

      const initialTriggers = getTriggerMonthsFromAnp(
        storedAnp,
        activeContract.baseP0,
        activeContract.triggerThreshold
      );

      if (savedEntries && savedEntries.length > 0) {
        setRetroEntries(savedEntries);
      } else {
        setRetroEntries(buildSyncedRetroEntries(initialTriggers));
      }
    } catch (err) {
      console.warn('Falha ao hidratar do localStorage:', err);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  // Sync theme with document element and localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (isHydrated) {
      setStoredItem(STORAGE_KEYS.THEME, theme);
    }
  }, [theme, isHydrated]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  }, []);

  // Compute scenario helper
  const computeScenario = useCallback(
    (p1Val: number, label = ''): ScenarioResult => {
      const deltaGross = (p1Val - config.baseP0) / config.baseP0;
      const deltaWeighted = deltaGross * config.dieselWeight;
      const deltaApproved = deltaWeighted + config.additionalComponents;
      const multiplier = Number((1 + deltaApproved).toFixed(4));
      const ratePrancha = Number((config.tariffs.prancha.baseRate * multiplier).toFixed(2));
      const ratePlataforma = Number(
        (config.tariffs.plataforma.baseRate * multiplier).toFixed(2)
      );
      const diffPrancha = Number((ratePrancha - config.tariffs.prancha.baseRate).toFixed(2));
      const diffPlataforma = Number(
        (ratePlataforma - config.tariffs.plataforma.baseRate).toFixed(2)
      );
      const isTrigger = deltaGross >= config.triggerThreshold;

      return {
        label: label || `R$ ${p1Val.toFixed(2)}`,
        p1: p1Val,
        deltaGross,
        deltaWeighted,
        deltaApproved,
        multiplier,
        ratePrancha,
        ratePlataforma,
        diffPrancha,
        diffPlataforma,
        isTrigger,
      };
    },
    [config]
  );

  // Active scenario based on the slider/current P1
  const activeScenario = useMemo(() => {
    return computeScenario(sliderP1, 'Cenário Ativo');
  }, [computeScenario, sliderP1]);

  // Official scenario for the formal P1
  const officialScenario = useMemo(() => {
    const currentDeltaPct =
      config.baseP0 > 0 ? (config.currentP1 - config.baseP0) / config.baseP0 : 0.218121;
    const currentDeltaLabel = `${currentDeltaPct >= 0 ? '+' : ''}${(currentDeltaPct * 100).toFixed(2)}% (Real Atual)`;
    return computeScenario(config.currentP1, currentDeltaLabel);
  }, [computeScenario, config.baseP0, config.currentP1]);

  // Sensitivity list table
  const sensitivityList = useMemo(() => {
    const currentDeltaPct =
      config.baseP0 > 0 ? (config.currentP1 - config.baseP0) / config.baseP0 : 0.218121;
    const currentDeltaLabel = `${currentDeltaPct >= 0 ? '+' : ''}${(currentDeltaPct * 100).toFixed(2)}% (Real Atual)`;

    const variations = [
      { label: '-10%', pct: -0.1 },
      { label: '-5%', pct: -0.05 },
      { label: '0% (Base)', pct: 0.0 },
      { label: '+5%', pct: 0.05 },
      { label: '+8% (Limiar)', pct: 0.08 },
      { label: '+10%', pct: 0.1 },
      { label: '+15%', pct: 0.15 },
      { label: '+20%', pct: 0.2 },
      { label: currentDeltaLabel, pct: currentDeltaPct },
      { label: '+25%', pct: 0.25 },
      { label: '+30%', pct: 0.3 },
    ];

    return variations.map((item) => {
      const simulatedP1 = Number((config.baseP0 * (1 + item.pct)).toFixed(2));
      return computeScenario(simulatedP1, item.label);
    });
  }, [computeScenario, config.baseP0, config.currentP1]);

  // Totals for retroactive calculations
  const totalsRetro = useMemo(() => {
    const totalKmPrancha = retroEntries.reduce((acc, curr) => acc + curr.kmPrancha, 0);
    const totalKmPlataforma = retroEntries.reduce((acc, curr) => acc + curr.kmPlataforma, 0);
    const retroPrancha = totalKmPrancha * activeScenario.diffPrancha;
    const retroPlataforma = totalKmPlataforma * activeScenario.diffPlataforma;
    const totalRetro = retroPrancha + retroPlataforma;

    return {
      totalKmPrancha,
      totalKmPlataforma,
      retroPrancha,
      retroPlataforma,
      totalRetro,
    };
  }, [retroEntries, activeScenario]);

  // Sincronização Real com o Portal Oficial da ANP via API Route
  const handleRefreshAnp = useCallback(async () => {
    setIsRefreshingAnp(true);
    try {
      const res = await fetch('/api/sync-anp', { method: 'POST' });
      const data = await res.json();

      if (data.success && data.record) {
        const rec = data.record;
        const newPrice = Number(rec.preco_medio_revenda);
        const dataFimFormatada = rec.data_fim_semana
          ? `${rec.data_fim_semana.slice(8, 10)}/${rec.data_fim_semana.slice(5, 7)}/${rec.data_fim_semana.slice(0, 4)}`
          : '2026';

        // Atualizar configuração do contrato em tempo real
        setConfig((prev) => ({
          ...prev,
          currentP1: newPrice,
          currentDate: dataFimFormatada,
          anpSource: `ANP MS Oficial (${rec.postos_pesquisados} Postos)`,
        }));

        setSliderP1(newPrice);

        // Atualizar ou inserir no topo do histórico
        const delta = ((newPrice - config.baseP0) / config.baseP0) * 100;
        const newAnpItem: AnpPriceRecord = {
          id: `anp-live-${rec.data_inicio_semana}`,
          period: `${rec.data_inicio_semana.slice(8, 10)}/${rec.data_inicio_semana.slice(5, 7)} a ${dataFimFormatada}`,
          year: 2026,
          month: Number(rec.data_fim_semana?.slice(5, 7)) || 10,
          region: 'Mato Grosso do Sul (MS)',
          subRegion: `Pesquisa Oficial ANP - ${rec.postos_pesquisados} Postos`,
          dieselS10Price: newPrice,
          minPrice: Number(rec.preco_minimo) || newPrice,
          maxPrice: Number(rec.preco_maximo) || newPrice,
          contractBaseP0: config.baseP0,
          deltaPercent: Number(delta.toFixed(2)),
          triggerFired: delta >= config.triggerThreshold * 100,
          notes: `Sincronizado via Portal Oficial ANP (${rec.postos_pesquisados} postos)`,
          sourceSheet: rec.fonte_url?.split('/')?.pop() || 'resumo_semanal_lpc.xlsx',
        };

        setAnpData((prev) => {
          const filtered = prev.filter((p) => !p.period.includes(dataFimFormatada));
          const next = [newAnpItem, ...filtered];
          setStoredItem(STORAGE_KEYS.ANP_DATA, next);
          return next;
        });

        showToast(data.message || `Sincronizado com sucesso: R$ ${newPrice.toFixed(2)}/L`);
      } else {
        showToast(`Erro na sincronização: ${data.error || 'Falha desconhecida'}`);
      }
    } catch (err: any) {
      showToast(`Erro ao conectar com API de sincronização: ${err?.message || err}`);
    } finally {
      setIsRefreshingAnp(false);
    }
  }, [config.baseP0, config.triggerThreshold, showToast]);

  // Reset slider to official P1
  const handleResetOfficial = useCallback(() => {
    setSliderP1(config.currentP1);
    setStoredItem(STORAGE_KEYS.SLIDER_P1, config.currentP1);
    showToast(`Parâmetro P1 restaurado para o apurado oficial: R$ ${config.currentP1.toFixed(2)}/L.`);
  }, [config.currentP1, showToast]);

  // Handle slider changes
  const handleSliderChange = useCallback((val: number) => {
    setSliderP1(val);
    setStoredItem(STORAGE_KEYS.SLIDER_P1, val);
  }, []);

  // Export to Excel (with all 4 sheets including ANP history)
  const handleExportExcel = useCallback(() => {
    exportContractToExcel(
      config,
      activeScenario,
      sensitivityList,
      retroEntries,
      totalsRetro,
      anpData
    );
    showToast(
      'Planilha Excel (.xlsx) gerada com sucesso com abas de Memória, Sensibilidade, Retroativo e Histórico ANP.'
    );
  }, [config, activeScenario, sensitivityList, retroEntries, totalsRetro, anpData, showToast]);

  // Handle ANP Record Selection to load price into memory
  const handleSelectAnpRecord = useCallback(
    (record: AnpPriceRecord) => {
      setSelectedAnpId(record.id);
      setSliderP1(record.dieselS10Price);
      setStoredItem(STORAGE_KEYS.SLIDER_P1, record.dieselS10Price);
      showToast(
        `Preço ANP de ${record.period} (R$ ${record.dieselS10Price.toFixed(2)}/L - ΔD ${record.deltaPercent.toFixed(2)}%) carregado no simulador.`
      );
    },
    [showToast]
  );

  // Handle adding custom ANP record
  const handleAddAnpRecord = useCallback(
    (record: AnpPriceRecord) => {
      setAnpData((prev) => {
        const next = [record, ...prev];
        setStoredItem(STORAGE_KEYS.ANP_DATA, next);
        return next;
      });
      showToast(`Nova coleta ANP (${record.period}) adicionada ao histórico.`);
    },
    [showToast]
  );

  // Print Dossier
  const handlePrintDossier = useCallback(() => {
    window.print();
  }, []);

  // Handle Homologation Success
  const handleHomologationSuccess = useCallback(
    (details: { effectiveDate: string; operator: string; notes: string }) => {
      const newRec: HomologationRecord = {
        id: `HOM-${new Date().getFullYear()}-${String(homologationRecords.length + 1).padStart(2, '0')}`,
        homologatedAt: new Date().toLocaleString('pt-BR'),
        effectiveDate: details.effectiveDate,
        operator: details.operator,
        previousP0: config.baseP0,
        newP0: activeScenario.p1,
        deltaGrossPercent: activeScenario.deltaGross * 100,
        deltaApprovedPercent: activeScenario.deltaApproved * 100,
        multiplier: activeScenario.multiplier,
        newRatePrancha: activeScenario.ratePrancha,
        newRatePlataforma: activeScenario.ratePlataforma,
        notes: details.notes,
        status: 'Efetivado',
        procedureCode: 'fn_homologar_reajuste',
      };

      const updatedHomologations = [newRec, ...homologationRecords];
      setHomologationRecords(updatedHomologations);
      setStoredItem(STORAGE_KEYS.HOMOLOGATION_RECORDS, updatedHomologations);

      // Update baseline P0 to new value
      const updatedConfig: ContractConfig = {
        ...config,
        baseP0: activeScenario.p1,
        baseDate: details.effectiveDate,
        status: 'Homologado',
        tariffs: {
          prancha: {
            ...config.tariffs.prancha,
            baseRate: activeScenario.ratePrancha,
          },
          plataforma: {
            ...config.tariffs.plataforma,
            baseRate: activeScenario.ratePlataforma,
          },
        },
      };

      setConfig(updatedConfig);
      setStoredItem(STORAGE_KEYS.ACTIVE_CONFIG, updatedConfig);

      setContracts((prev) => {
        const next = prev.map((c) => {
          const isMatch =
            (c.id && updatedConfig.id && c.id === updatedConfig.id) ||
            (c.contractNumber &&
              updatedConfig.contractNumber &&
              c.contractNumber === updatedConfig.contractNumber) ||
            c.client === updatedConfig.client;
          return isMatch ? updatedConfig : c;
        });
        setStoredItem(STORAGE_KEYS.CONTRACTS, next);
        return next;
      });

      showToast(
        `Base homologada com sucesso! Novo P0: R$ ${activeScenario.p1.toFixed(2)}/L com eficácia a partir de ${details.effectiveDate}.`
      );
    },
    [activeScenario, config, homologationRecords, showToast]
  );

  // Reset to initial test base
  const handleResetToInitialBase = useCallback(() => {
    setConfig(INITIAL_CONFIG);
    setSliderP1(INITIAL_CONFIG.currentP1);
    setIsHistoryModalOpen(false);
    const initialTriggers = getTriggerMonthsFromAnp(
      anpData,
      INITIAL_CONFIG.baseP0,
      INITIAL_CONFIG.triggerThreshold
    );
    const synced = buildSyncedRetroEntries(initialTriggers);
    setRetroEntries(synced);

    setStoredItem(STORAGE_KEYS.ACTIVE_CONFIG, INITIAL_CONFIG);
    setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, INITIAL_CONFIG.id || '');
    setStoredItem(STORAGE_KEYS.SLIDER_P1, INITIAL_CONFIG.currentP1);

    const contractKey =
      INITIAL_CONFIG.id || INITIAL_CONFIG.contractNumber || INITIAL_CONFIG.client;
    setRetroEntriesByContract((prev) => {
      const next = { ...prev, [contractKey]: synced };
      setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, next);
      return next;
    });

    showToast('Base P0 restaurada para R$ 5,96/L para novas simulações de gatilho.');
  }, [anpData, showToast]);

  // Handle switching enterprise contract
  const handleSelectContract = useCallback(
    (newContract: ContractConfig) => {
      const prevKey = config.id || config.contractNumber || config.client;
      const nextKey = newContract.id || newContract.contractNumber || newContract.client;

      const updatedRetroMap = {
        ...retroEntriesByContract,
        [prevKey]: retroEntries,
      };

      setConfig(newContract);
      setSliderP1(newContract.currentP1);

      const newTriggerMonths = getTriggerMonthsFromAnp(
        anpData,
        newContract.baseP0,
        newContract.triggerThreshold
      );

      const targetRetro =
        updatedRetroMap[nextKey] && updatedRetroMap[nextKey].length > 0
          ? updatedRetroMap[nextKey]
          : buildSyncedRetroEntries(newTriggerMonths);

      setRetroEntries(targetRetro);
      setRetroEntriesByContract(updatedRetroMap);

      setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, newContract.id || '');
      setStoredItem(STORAGE_KEYS.ACTIVE_CONFIG, newContract);
      setStoredItem(STORAGE_KEYS.SLIDER_P1, newContract.currentP1);
      setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, updatedRetroMap);

      showToast(
        `Contrato alterado para ${newContract.client}${newContract.contractNumber ? ` (${newContract.contractNumber})` : ''}. Base P0: R$ ${newContract.baseP0.toFixed(2)}/L.`
      );
    },
    [config, retroEntries, retroEntriesByContract, anpData, showToast]
  );

  // Meses com gatilho detectados pelo sistema (ordenados cronologicamente)
  const triggerMonths = useMemo(() => {
    return getTriggerMonthsFromAnp(anpData, config.baseP0, config.triggerThreshold);
  }, [anpData, config.baseP0, config.triggerThreshold]);

  const triggerMonthsLabel = useMemo(() => {
    if (triggerMonths.length === 0) return '';
    if (triggerMonths.length === 1) return triggerMonths[0].periodMonth;
    return `${triggerMonths[0].periodMonth} a ${triggerMonths[triggerMonths.length - 1].periodMonth}`;
  }, [triggerMonths]);

  const peakAnpRecord = useMemo(() => {
    if (anpData.length === 0) return null;
    return [...anpData].sort((a, b) => b.deltaPercent - a.deltaPercent)[0];
  }, [anpData]);

  // Sincronizar competências do retroativo diretamente com os meses apontados com gatilho
  const handleSyncRetroWithTriggers = useCallback(() => {
    const synced = buildSyncedRetroEntries(triggerMonths, retroEntries);
    setRetroEntries(synced);

    const contractKey = config.id || config.contractNumber || config.client;
    setRetroEntriesByContract((prev) => {
      const next = { ...prev, [contractKey]: synced };
      setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, next);
      return next;
    });

    showToast(
      `Competências sincronizadas com os ${triggerMonths.length} meses em que os gatilhos ocorreram.`
    );
  }, [triggerMonths, retroEntries, config, showToast]);

  // Zerar quilometragens de todas as competências
  const handleClearAllKm = useCallback(() => {
    const cleared = retroEntries.map((e) => ({
      ...e,
      kmPrancha: 0,
      kmPlataforma: 0,
    }));
    setRetroEntries(cleared);

    const contractKey = config.id || config.contractNumber || config.client;
    setRetroEntriesByContract((prev) => {
      const next = { ...prev, [contractKey]: cleared };
      setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, next);
      return next;
    });

    showToast('Quilometragens de todas as competências foram zeradas.');
  }, [retroEntries, config, showToast]);

  // Handle direct updates to retroactive table entries
  const handleUpdateRetroEntries = useCallback(
    (newEntries: RetroactiveSimulation[]) => {
      setRetroEntries(newEntries);
      const contractKey = config.id || config.contractNumber || config.client;
      setRetroEntriesByContract((prev) => {
        const next = { ...prev, [contractKey]: newEntries };
        setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, next);
        return next;
      });
    },
    [config]
  );

  // Live contract parameter changes while editing in modal
  const handleLiveUpdateContract = useCallback(
    (updatedContract: ContractConfig) => {
      setConfig(updatedContract);
      setContracts((prev) =>
        prev.map((c) => {
          const isMatch =
            (c.id && updatedContract.id && c.id === updatedContract.id) ||
            (c.contractNumber &&
              updatedContract.contractNumber &&
              c.contractNumber === updatedContract.contractNumber) ||
            c.client === updatedContract.client;
          return isMatch ? updatedContract : c;
        })
      );
    },
    []
  );

  // Handle custom contract parameter changes saved from modal
  const handleSaveContract = useCallback(
    (updatedContract: ContractConfig) => {
      setConfig(updatedContract);
      setSliderP1(updatedContract.currentP1);

      const updatedContracts = contracts.map((c) => {
        const isMatch =
          (c.id && updatedContract.id && c.id === updatedContract.id) ||
          (c.contractNumber &&
            updatedContract.contractNumber &&
            c.contractNumber === updatedContract.contractNumber) ||
          c.client === updatedContract.client;
        return isMatch ? updatedContract : c;
      });
      setContracts(updatedContracts);

      // Recalcular meses de disparo com os novos parâmetros contratuais
      const newTriggerMonths = getTriggerMonthsFromAnp(
        anpData,
        updatedContract.baseP0,
        updatedContract.triggerThreshold
      );
      const syncedRetro = buildSyncedRetroEntries(newTriggerMonths, retroEntries);
      setRetroEntries(syncedRetro);

      // Persistir permanentemente no localStorage para sobreviver a recarregamento da página
      const contractKey =
        updatedContract.id || updatedContract.contractNumber || updatedContract.client;
      setStoredItem(STORAGE_KEYS.CONTRACTS, updatedContracts);
      setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, updatedContract.id || '');
      setStoredItem(STORAGE_KEYS.ACTIVE_CONFIG, updatedContract);
      setStoredItem(STORAGE_KEYS.SLIDER_P1, updatedContract.currentP1);

      setRetroEntriesByContract((prev) => {
        const next = { ...prev, [contractKey]: syncedRetro };
        setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, next);
        return next;
      });

      showToast(
        `Parâmetros atualizados e salvos com sucesso para ${updatedContract.client}. Novo P0: R$ ${updatedContract.baseP0.toFixed(2)}/L · Limiar: ${(updatedContract.triggerThreshold * 100).toFixed(2)}%.`
      );
    },
    [contracts, anpData, retroEntries, showToast]
  );

  // Handle reset to default enterprise configuration
  const handleResetContractToDefault = useCallback(() => {
    const defaultMatched =
      ENTERPRISE_CONTRACTS.find(
        (c) =>
          (c.id && config.id && c.id === config.id) ||
          (c.contractNumber && config.contractNumber && c.contractNumber === config.contractNumber) ||
          c.client === config.client
      ) || ENTERPRISE_CONTRACTS[0];

    setConfig(defaultMatched);
    setSliderP1(defaultMatched.currentP1);

    const updatedContracts = contracts.map((c) => {
      const isMatch =
        (c.id && defaultMatched.id && c.id === defaultMatched.id) ||
        c.client === defaultMatched.client;
      return isMatch ? defaultMatched : c;
    });
    setContracts(updatedContracts);

    const newTriggerMonths = getTriggerMonthsFromAnp(
      anpData,
      defaultMatched.baseP0,
      defaultMatched.triggerThreshold
    );
    const syncedRetro = buildSyncedRetroEntries(newTriggerMonths);
    setRetroEntries(syncedRetro);

    const contractKey =
      defaultMatched.id || defaultMatched.contractNumber || defaultMatched.client;
    setStoredItem(STORAGE_KEYS.CONTRACTS, updatedContracts);
    setStoredItem(STORAGE_KEYS.ACTIVE_CONTRACT_ID, defaultMatched.id || '');
    setStoredItem(STORAGE_KEYS.ACTIVE_CONFIG, defaultMatched);
    setStoredItem(STORAGE_KEYS.SLIDER_P1, defaultMatched.currentP1);

    setRetroEntriesByContract((prev) => {
      const next = { ...prev, [contractKey]: syncedRetro };
      setStoredItem(STORAGE_KEYS.RETRO_ENTRIES_BY_CONTRACT, next);
      return next;
    });

    showToast(`Parâmetros restaurados para o padrão de fábrica de ${defaultMatched.client}.`);
  }, [config, contracts, anpData, showToast]);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#0c1017] text-slate-900 dark:text-[#f8fafc] transition-colors duration-200">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 dark:bg-emerald-950 text-white border border-slate-700 dark:border-emerald-500/50 rounded-xl px-4 py-3 text-xs shadow-2xl flex items-center gap-2.5 animate-in slide-in-from-bottom-3 duration-200">
          <FileCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOP HEADER */}
      <Header
        config={config}
        theme={theme}
        onToggleTheme={toggleTheme}
        onRefreshAnp={handleRefreshAnp}
        isRefreshingAnp={isRefreshingAnp}
        onOpenHistory={() => setIsHistoryModalOpen(true)}
        onOpenAnpTracker={() => setActiveTab('anp-history')}
      />

      {/* MAIN SCREEN (Hidden on print) */}
      <main className="no-print max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* BREADCRUMB & INTRO HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 flex-wrap">
              <span>Contratos</span>
              <span>&gt;</span>
              <ClientContractSwitcher
                contracts={contracts}
                currentContract={config}
                onSelectContract={handleSelectContract}
                onOpenSettings={() => setIsConfigModalOpen(true)}
              />
              <span>&gt;</span>
              <span>Gatilho de Reajuste & Retroativo</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-3 flex-wrap">
              <span>Memória de Cálculo & Homologação de Reajuste</span>
              {activeScenario.isTrigger ? (
                <span className="px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 flex items-center gap-1.5 glow-red">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping"></span>
                  Gatilho Disparado ({(activeScenario.deltaGross * 100).toFixed(2)}% ≥{' '}
                  {(config.triggerThreshold * 100).toFixed(2)}%)
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  Limiar em Conformidade ({(activeScenario.deltaGross * 100).toFixed(2)}% &lt;{' '}
                  {(config.triggerThreshold * 100).toFixed(2)}%)
                </span>
              )}
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-4xl">
              Apuração contínua de variação do Diesel S-10 (ANP MS) versus Preço Base Vigente
              acordado contratualmente. Geração de relatórios executivos e memórias analíticas.
            </p>
          </div>

          {/* Action Group */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setIsConfigModalOpen(true)}
              className="flex-1 sm:flex-none justify-center px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer min-h-[38px]"
              title="Definir Empresa, Tarifas, Contrato e Regra de Gatilho"
            >
              <Sliders className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Painel de Parâmetros</span>
            </button>

            <button
              onClick={handleExportExcel}
              className="flex-1 sm:flex-none justify-center px-3 py-2 rounded-lg bg-white dark:bg-[#131923] hover:bg-slate-50 dark:hover:bg-[#1c2432] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs min-h-[38px]"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">Exportar Excel (.xlsx)</span>
              <span className="sm:hidden">Excel</span>
            </button>

            <button
              onClick={handlePrintDossier}
              className="hidden sm:flex px-3 py-2 rounded-lg bg-white dark:bg-[#131923] hover:bg-slate-50 dark:hover:bg-[#1c2432] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-medium items-center gap-1.5 transition-all shadow-xs min-h-[38px]"
            >
              <Printer className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Imprimir</span>
            </button>

            <button
              onClick={() => setIsHomologationModalOpen(true)}
              className="w-full sm:w-auto justify-center px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-2 transition-all glow-green shadow-md active:scale-95 min-h-[38px]"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Homologar Virada de Base</span>
            </button>
          </div>
        </div>

        {/* PRIMARY VIEW TABS - Scrollable on mobile without truncation */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-[#283548] pb-1 overflow-x-auto no-scrollbar -mx-4 sm:mx-0 px-4 sm:px-0">
          <button
            onClick={() => setActiveTab('cockpit')}
            className={`px-3 sm:px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] ${
              activeTab === 'cockpit'
                ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 border border-slate-300 dark:border-[#283548] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Cockpit: Memória & Tarifas</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                activeScenario.isTrigger
                  ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'bg-emerald-500/10 text-emerald-600'
              }`}
            >
              {activeScenario.isTrigger ? 'Gatilho' : 'Limiar OK'}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('anp-history')}
            className={`px-3 sm:px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] ${
              activeTab === 'anp-history'
                ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 border border-slate-300 dark:border-[#283548] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>Histórico ANP & Gráfico</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30">
              {triggerMonths.length} Meses com Gatilho
            </span>
          </button>
        </div>

        {/* TAB 1: COCKPIT DE HOMOLOGAÇÃO & MEMÓRIA */}
        {activeTab === 'cockpit' && (
          <div className="space-y-6">
            {/* Quick-Jump Informational Banner to ANP Chart */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#131923] border border-slate-200 dark:border-[#283548] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 pulse-live"></span>
                <span>
                  <strong>Série Histórica de Preços da ANP:</strong> Foram mapeados{' '}
                  <strong className="text-red-600 dark:text-red-400">
                    {triggerMonths.length} meses de disparo de gatilho (≥{(config.triggerThreshold * 100).toFixed(0)}%)
                  </strong>{' '}
                  em Mato Grosso do Sul, com pico de{' '}
                  <strong>
                    +{peakAnpRecord ? peakAnpRecord.deltaPercent.toFixed(2) : '23.49'}% em{' '}
                    {peakAnpRecord ? peakAnpRecord.period : 'Out/2026'}
                  </strong>.
                </span>
              </div>
              <button
                onClick={() => setActiveTab('anp-history')}
                className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>Acessar Gráfico Evolutivo & Planilhas</span>
                <span>→</span>
              </button>
            </div>

            {/* CONTRACT BANNER */}
            <ContractBanner
              config={config}
              scenario={activeScenario}
              onOpenSettings={() => setIsConfigModalOpen(true)}
            />

            {/* KPI TRIGGER GRID */}
            <KpiGrid config={config} scenario={activeScenario} />

            {/* CALCULATION MEMORY TABLE & TARIFF CARDS */}
            <CalculationMemory config={config} scenario={activeScenario} />

            {/* RETROACTIVE CALCULATOR / INVOICE RECONCILIATION */}
            <RetroactiveCalculator
              scenario={activeScenario}
              entries={retroEntries}
              onUpdateEntries={handleUpdateRetroEntries}
              triggerMonthsCount={triggerMonths.length}
              triggerMonthsLabel={triggerMonthsLabel}
              onSyncWithTriggers={handleSyncRetroWithTriggers}
              onClearKm={handleClearAllKm}
              contractClient={config.client}
            />

            {/* SENSITIVITY SIMULATION MATRIX */}
            <SensitivityMatrix
              sliderValue={sliderP1}
              onSliderChange={handleSliderChange}
              onResetOfficial={handleResetOfficial}
              officialP1={config.currentP1}
              sensitivityList={sensitivityList}
              activeScenario={activeScenario}
            />
          </div>
        )}

        {/* TAB 2: HISTÓRICO ANP & GRÁFICO DE GATILHOS */}
        {activeTab === 'anp-history' && (
          <div className="space-y-6">
            {/* Active Simulation Notice when loaded from ANP */}
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-emerald-800 dark:text-emerald-300">
                <span>
                  Ponto de Preço Atualmente no Simulador:{' '}
                  <strong className="font-mono text-sm">R$ {sliderP1.toFixed(2)}/L</strong>{' '}
                  (Variação:{' '}
                  <strong className="font-mono">
                    {activeScenario.deltaGross >= 0 ? '+' : ''}
                    {(activeScenario.deltaGross * 100).toFixed(2)}%
                  </strong>{' '}
                  ·{' '}
                  {activeScenario.isTrigger ? 'Gatilho Disparado' : 'Dentro do Limiar'})
                </span>
              </div>
              <button
                onClick={() => setActiveTab('cockpit')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors shrink-0 cursor-pointer"
              >
                Abrir na Memória de Cálculo →
              </button>
            </div>

            {/* INTERACTIVE CHART */}
            <AnpChart
              data={anpData}
              onSelectRecord={handleSelectAnpRecord}
              selectedRecordId={selectedAnpId}
            />

            {/* ANALYTICAL ANP TABLE */}
            <AnpHistoryTable
              data={anpData}
              onSelectRecord={handleSelectAnpRecord}
              onAddRecord={handleAddAnpRecord}
              selectedRecordId={selectedAnpId}
              currentBaseP0={config.baseP0}
            />
          </div>
        )}
      </main>

      {/* PRINT-ONLY DOSSIER */}
      <PrintDossier config={config} scenario={activeScenario} retroEntries={retroEntries} />

      {/* HOMOLOGATION MODAL */}
      <HomologationModal
        isOpen={isHomologationModalOpen}
        onClose={() => setIsHomologationModalOpen(false)}
        scenario={activeScenario}
        onHomologateSuccess={handleHomologationSuccess}
      />

      {/* AUDIT HISTORY MODAL */}
      <AuditHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        records={homologationRecords}
        onResetToInitialBase={handleResetToInitialBase}
      />

      {/* CONTRACT CONFIGURATION & TRIGGER PARAMETER PANEL */}
      <ContractConfigModal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        contract={config}
        onSaveContract={handleSaveContract}
        onResetToDefault={handleResetContractToDefault}
        onLiveUpdate={handleLiveUpdateContract}
      />
    </div>
  );
}
