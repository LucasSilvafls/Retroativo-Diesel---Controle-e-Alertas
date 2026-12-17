import { AnpPriceRecord } from './types';
import { ALL_INITIAL_ANP_HISTORY } from './anpHistoryData';

export const STORAGE_KEYS = {
  ACTIVE_CONTRACT_ID: 'retroativo_active_contract_id_v2',
  SLIDER_P1: 'retroativo_slider_p1_v1',
  RETRO_ENTRIES_BY_CONTRACT: 'retroativo_retro_entries_by_contract_v2',
  ANP_DATA: 'retroativo_anp_data_v1',
  ANP_SCOPE: 'retroativo_anp_scope_v1',
  THEME: 'retroativo_theme_v1',
} as const;

const LEGACY_PII_STORAGE_KEYS = [
  'retroativo_alerts_recipients_v1',
  'retroativo_alerts_history_v1',
  'retroativo_alerts_admin_token_v1',
  'retroativo_contracts_v2',
  'retroativo_deleted_contract_ids_v1',
  'retroativo_active_config_v2',
  'retroativo_homologation_records_v1',
] as const;

/**
 * Expurga caches legados de dados pessoais (LGPD) e tokens de sessão do Web Storage.
 */
export function purgeSensitiveBrowserStorage(): void {
  if (!isBrowser()) return;
  for (const key of LEGACY_PII_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage?.removeItem?.(key);
    } catch {
      // Ignorar falhas de Web Storage bloqueado
    }
  }
}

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

/**
 * Limpa todo o cache de persistência do Retroativo Automático
 */
export function clearAllStoredData(): void {
  if (!isBrowser()) return;
  purgeSensitiveBrowserStorage();
  Object.values(STORAGE_KEYS).forEach((key) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignorar erros individuais
    }
  });
}
