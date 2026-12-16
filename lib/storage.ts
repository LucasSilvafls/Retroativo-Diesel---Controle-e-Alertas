import {
  ContractConfig,
  HomologationRecord,
  RetroactiveSimulation,
  AnpPriceRecord,
} from './types';
import { ENTERPRISE_CONTRACTS } from './contractsData';
import { INITIAL_ANP_HISTORY, ALL_INITIAL_ANP_HISTORY } from './anpHistoryData';
import { isSameContract, getContractUniqueKey } from './contractUtils';

export const STORAGE_KEYS = {
  CONTRACTS: 'retroativo_contracts_v2',
  ACTIVE_CONTRACT_ID: 'retroativo_active_contract_id_v2',
  ACTIVE_CONFIG: 'retroativo_active_config_v2',
  SLIDER_P1: 'retroativo_slider_p1_v1',
  RETRO_ENTRIES_BY_CONTRACT: 'retroativo_retro_entries_by_contract_v2',
  HOMOLOGATION_RECORDS: 'retroativo_homologation_records_v1',
  ANP_DATA: 'retroativo_anp_data_v1',
  ANP_SCOPE: 'retroativo_anp_scope_v1',
  THEME: 'retroativo_theme_v1',
} as const;

export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function getStoredItem<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? (parsed as T) : fallback;
  } catch (err) {
    console.warn(`[localStorage] Falha ao recuperar chave "${key}":`, err);
    return fallback;
  }
}

export function setStoredItem<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[localStorage] Falha ao persistir chave "${key}":`, err);
  }
}

export function removeStoredItem(key: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(key);
  } catch (err) {
    console.warn(`[localStorage] Falha ao remover chave "${key}":`, err);
  }
}

/**
 * Mescla a lista de contratos armazenada com os contratos padrão (ENTERPRISE_CONTRACTS),
 * garantindo integridade de propriedades estruturais, eliminação de duplicatas acidentais
 * e recuperação automática de fases eventualmente sobrescritas.
 */
/**
 * Sanitiza o histórico da ANP armazenado no localStorage, garantindo que
 * contenha ambas as praças oficiais (MS e Três Lagoas) completas e sem corrupção.
 */
export function sanitizeStoredAnpData(storedList: AnpPriceRecord[]): AnpPriceRecord[] {
  if (!Array.isArray(storedList) || storedList.length < 40) {
    return ALL_INITIAL_ANP_HISTORY;
  }
  const hasMS = storedList.some((r) => r.scope === 'MS' || (!r.scope && !r.id?.includes('-tl-')));
  const hasTL = storedList.some((r) => r.scope === 'TRES_LAGOAS' || r.id?.includes('-tl-'));
  if (!hasMS || !hasTL) {
    return ALL_INITIAL_ANP_HISTORY;
  }
  return storedList;
}

export function mergeContractsWithDefaults(storedList: ContractConfig[]): ContractConfig[] {
  if (!Array.isArray(storedList) || storedList.length === 0) {
    return ENTERPRISE_CONTRACTS;
  }

  // Migração transparente caso o usuário tenha apenas a versão anterior sem as fases da Eldorado
  const hasLegacyEldoradoOnly =
    storedList.some(
      (c) =>
        c.id === 'ct-eldorado' ||
        (!c.id?.includes('fase') && c.client?.toLowerCase().includes('eldorado'))
    ) && !storedList.some((c) => c.id === 'ct-eldorado-fase1');

  if (hasLegacyEldoradoOnly) {
    return ENTERPRISE_CONTRACTS;
  }

  // Mapa de contratos padrão por ID
  const defaultMap = new Map<string, ContractConfig>();
  ENTERPRISE_CONTRACTS.forEach((c) => {
    if (c.id) defaultMap.set(c.id, c);
  });

  const merged: ContractConfig[] = [];
  const processedIds = new Set<string>();
  const processedPhaseKeys = new Set<string>();

  storedList.forEach((stored) => {
    if (!stored || !stored.client) return;

    // Garante que o contrato possua um ID único válido
    let resolvedId = stored.id?.trim();

    // Se o ID for vazio ou genérico, tenta resolver inteligentemente
    if (!resolvedId) {
      const pName = (stored.phaseName || '').toLowerCase();
      if (stored.client.toLowerCase().includes('eldorado')) {
        if (
          pName.includes('fase 1') ||
          pName.includes('03/07/2026') ||
          stored.endDate === '03/07/2026'
        ) {
          resolvedId = 'ct-eldorado-fase1';
        } else if (pName.includes('fase 2') || pName.includes('pós-repactuação')) {
          resolvedId = 'ct-eldorado-fase2';
        } else {
          resolvedId = 'ct-eldorado';
        }
      } else {
        resolvedId = getContractUniqueKey(stored);
      }
    }

    // Chave de desduplicação por cliente + fase (para eliminar duplicatas acidentais)
    const phaseKey = `${stored.client.toLowerCase().trim()}_${(
      stored.phaseName ||
      stored.startDate ||
      resolvedId
    )
      .toLowerCase()
      .trim()}`;

    // Se já processamos um contrato com o mesmo ID ou mesma fase de vigência, descarta a duplicata
    if (processedIds.has(resolvedId) || processedPhaseKeys.has(phaseKey)) {
      return;
    }

    processedIds.add(resolvedId);
    processedPhaseKeys.add(phaseKey);

    const baseDefault = defaultMap.get(resolvedId) || ENTERPRISE_CONTRACTS[0];

    // Sanitiza data de início anômala em ct-eldorado-fase2 (recupera 04/07/2026 se estiver com 25/10/2026 de teste ou vazia)
    let safeStartDate = stored.startDate || baseDefault.startDate || '01/01/2026';
    if (resolvedId === 'ct-eldorado-fase2' && (!stored.startDate || stored.startDate.includes('25/10') || stored.startDate.includes('10/2026'))) {
      safeStartDate = '04/07/2026';
    }

    const mergedContract: ContractConfig = {
      ...baseDefault,
      ...stored,
      id: resolvedId,
      startDate: safeStartDate,
      endDate: stored.endDate !== undefined ? stored.endDate : baseDefault.endDate,
      isVigenciaAtiva:
        stored.isVigenciaAtiva !== undefined
          ? stored.isVigenciaAtiva
          : baseDefault.isVigenciaAtiva !== false &&
            stored.status !== 'Encerrado / Fase Concluída',
      phaseName: stored.phaseName && !stored.phaseName.includes('25/10') ? stored.phaseName : baseDefault.phaseName,
      fleetCount: stored.fleetCount ?? baseDefault.fleetCount ?? 18,
      monthlyKmPrancha: stored.monthlyKmPrancha ?? baseDefault.monthlyKmPrancha ?? 42000,
      monthlyKmPlat: stored.monthlyKmPlat ?? baseDefault.monthlyKmPlat ?? 28000,
      tariffs: {
        prancha: {
          ...baseDefault.tariffs.prancha,
          ...(stored.tariffs?.prancha || {}),
        },
        plataforma: {
          ...baseDefault.tariffs.plataforma,
          ...(stored.tariffs?.plataforma || {}),
        },
      },
    };

    delete (mergedContract as any).additionalComponents;

    merged.push(mergedContract);
  });

  // Garante que todos os contratos padrão essenciais de ENTERPRISE_CONTRACTS estejam presentes
  // (caso o bug anterior tenha sobrescrito e eliminado a Fase 1 da Eldorado, por exemplo)
  ENTERPRISE_CONTRACTS.forEach((defaultContract) => {
    if (defaultContract.id && !processedIds.has(defaultContract.id)) {
      const defaultPhaseKey = `${defaultContract.client.toLowerCase().trim()}_${(
        defaultContract.phaseName || ''
      )
        .toLowerCase()
        .trim()}`;
      if (!processedPhaseKeys.has(defaultPhaseKey)) {
        merged.push(defaultContract);
        processedIds.add(defaultContract.id);
        processedPhaseKeys.add(defaultPhaseKey);
      }
    }
  });

  // Ordenação estável: contratos padrão mantêm a ordem de ENTERPRISE_CONTRACTS
  const defaultOrder = new Map<string, number>();
  ENTERPRISE_CONTRACTS.forEach((c, idx) => {
    if (c.id) defaultOrder.set(c.id, idx);
  });

  merged.sort((a, b) => {
    const orderA = a.id && defaultOrder.has(a.id) ? (defaultOrder.get(a.id) as number) : 999;
    const orderB = b.id && defaultOrder.has(b.id) ? (defaultOrder.get(b.id) as number) : 999;
    if (orderA !== orderB) return orderA - orderB;
    return (a.client || '').localeCompare(b.client || '');
  });

  return merged;
}

/**
 * Limpa todo o cache de persistência do Retroativo Automático
 */
export function clearAllStoredData(): void {
  if (!isBrowser()) return;
  Object.values(STORAGE_KEYS).forEach((key) => {
    try {
      window.localStorage.removeItem(key);
    } catch (e) {
      // Ignorar erros individuais
    }
  });
}
