import {
  ContractConfig,
  HomologationRecord,
  RetroactiveSimulation,
  AnpPriceRecord,
} from './types';
import { ENTERPRISE_CONTRACTS } from './contractsData';
import { INITIAL_ANP_HISTORY } from './anpHistoryData';

export const STORAGE_KEYS = {
  CONTRACTS: 'retroativo_contracts_v1',
  ACTIVE_CONTRACT_ID: 'retroativo_active_contract_id_v1',
  ACTIVE_CONFIG: 'retroativo_active_config_v1',
  SLIDER_P1: 'retroativo_slider_p1_v1',
  RETRO_ENTRIES_BY_CONTRACT: 'retroativo_retro_entries_by_contract_v1',
  HOMOLOGATION_RECORDS: 'retroativo_homologation_records_v1',
  ANP_DATA: 'retroativo_anp_data_v1',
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
 * garantindo integridade de propriedades estruturais mesmo se novos campos forem adicionados.
 */
export function mergeContractsWithDefaults(storedList: ContractConfig[]): ContractConfig[] {
  if (!Array.isArray(storedList) || storedList.length === 0) {
    return ENTERPRISE_CONTRACTS;
  }

  // Mapa de contratos padrão por ID
  const defaultMap = new Map<string, ContractConfig>();
  ENTERPRISE_CONTRACTS.forEach((c) => {
    if (c.id) defaultMap.set(c.id, c);
  });

  const merged: ContractConfig[] = [];
  const processedIds = new Set<string>();

  storedList.forEach((stored) => {
    const id = stored.id || stored.contractNumber || stored.client;
    processedIds.add(id);

    const baseDefault = defaultMap.get(stored.id || '') || ENTERPRISE_CONTRACTS[0];

    const mergedContract: ContractConfig = {
      ...baseDefault,
      ...stored,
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

    merged.push(mergedContract);
  });

  // Adiciona quaisquer contratos padrão ausentes no storage
  ENTERPRISE_CONTRACTS.forEach((c) => {
    if (c.id && !processedIds.has(c.id)) {
      merged.push(c);
    }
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
