import { ContractConfig } from './types';

/**
 * Retorna uma chave identificadora única e estável para um contrato/fase.
 * Se o contrato possuir `id`, este é sempre priorizado. Caso contrário, gera uma
 * chave baseada no cliente e na fase/vigência.
 */
export function getContractUniqueKey(c: Partial<ContractConfig>): string {
  if (c.id && c.id.trim()) {
    return c.id.trim();
  }
  const cleanClient = (c.client || 'cliente')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '-');
  const cleanPhase = (c.phaseName || c.startDate || c.contractNumber || 'default')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '-');
  return `ct-${cleanClient}-${cleanPhase}`.replace(/-+/g, '-');
}

/**
 * Compara dois contratos para verificar se representam estritamente o mesmo contrato e fase.
 *
 * REGRAS DE IGUALDADE:
 * 1. Se ambos possuem `id`, a comparação é EXCLUSIVAMENTE pelo `id` (a.id === b.id).
 *    Dois contratos com IDs distintos NUNCA coincidem, mesmo que compartilhem o mesmo cliente
 *    ou número de contrato (ex: Eldorado Fase 1 vs Eldorado Fase 2).
 * 2. Se um ou ambos não possuem `id`, compara cliente E obrigatoriamente a fase/vigência.
 *    Nunca considera dois contratos iguais apenas pelo nome da empresa (cliente),
 *    pois um mesmo cliente pode ter múltiplas fases ativas ou vigências sequenciais.
 */
export function isSameContract(
  a?: Partial<ContractConfig> | null,
  b?: Partial<ContractConfig> | null
): boolean {
  if (!a || !b) return false;

  // 1. Identificador único primário
  if (a.id && b.id) {
    return a.id === b.id;
  }

  // 2. Fallback de dados legados sem ID:
  // Primeiro, o cliente DEVE ser o mesmo
  const clientA = a.client?.toLowerCase().trim();
  const clientB = b.client?.toLowerCase().trim();
  if (!clientA || !clientB || clientA !== clientB) {
    return false;
  }

  // Se ambos possuem especificação de fase, compara estritamente a fase
  if (a.phaseName && b.phaseName) {
    return a.phaseName.toLowerCase().trim() === b.phaseName.toLowerCase().trim();
  }

  // Se ambos possuem data de início, compara a data de início
  if (a.startDate && b.startDate) {
    return a.startDate.trim() === b.startDate.trim();
  }

  // Se ambos possuem número de contrato válido e específico (não apenas um traço ou vazio)
  const numA = a.contractNumber?.trim();
  const numB = b.contractNumber?.trim();
  if (numA && numB && numA !== '-' && numB !== '-') {
    return numA.toLowerCase() === numB.toLowerCase();
  }

  // Se nenhum diferenciador estiver disponível, assume igual apenas se nenhum deles tiver fase distinta
  return !a.phaseName && !b.phaseName;
}
