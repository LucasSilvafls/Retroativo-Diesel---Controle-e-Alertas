export type AnpScope = 'MS' | 'TRES_LAGOAS';

export interface ContractConfig {
  id?: string;
  contractNumber: string;
  client: string;
  shortName?: string;
  phaseName?: string; // Ex: 'Fase 1 (Até 03/07/2026)' ou 'Fase 2 (A partir de 04/07/2026)'
  startDate: string; // Data de início da vigência (Ex: '01/01/2026' ou '2026-01-01')
  endDate?: string; // Data de término da vigência (Ex: '03/07/2026' ou vazio para vigente)
  isVigenciaAtiva?: boolean;
  segment?: string;
  location: string;
  defaultAnpScope?: AnpScope; // Praça ANP preferencial: 'MS' (Estado) ou 'TRES_LAGOAS' (Município)
  status: 'Ativo & Operacional' | 'Em Revisão' | 'Homologado' | 'Encerrado / Fase Concluída';
  baseP0: number; // R$ / L
  baseDate: string;
  currentP1: number; // R$ / L
  currentDate: string;
  anpSource: string;
  dieselWeight: number; // 0.3702 (37.02%)
  triggerThreshold: number; // 0.08 (8.00%)
  triggerType?: 'BRUTO' | 'PONDERADO';
  customMultiplier?: number;
  fleetCount?: number;
  monthlyKmPrancha?: number;
  monthlyKmPlat?: number;
  tariffs: {
    prancha: {
      id: 'prancha';
      name: string;
      description: string;
      baseRate: number; // 8.62
    };
    plataforma: {
      id: 'plataforma';
      name: string;
      description: string;
      baseRate: number; // 6.10
    };
  };
}

export interface ScenarioResult {
  label: string;
  p1: number;
  deltaGross: number; // (P1 - P0) / P0
  deltaWeighted: number; // deltaGross * weight
  deltaApproved: number; // Variação homologada (igual a deltaWeighted, sem componentes adicionais)
  multiplier: number; // 1 + deltaApproved
  ratePrancha: number;
  ratePlataforma: number;
  diffPrancha: number;
  diffPlataforma: number;
  isTrigger: boolean;
}

export interface HomologationRecord {
  id: string;
  contractCode?: string;
  homologatedAt: string;
  effectiveDate: string;
  operator: string;
  previousP0: number;
  newP0: number;
  deltaGrossPercent: number;
  deltaApprovedPercent: number;
  multiplier: number;
  newRatePrancha: number;
  newRatePlataforma: number;
  notes: string;
  status: 'Efetivado' | 'Pendente';
  procedureCode: string;
}

export interface RetroactiveSimulation {
  periodMonth: string;
  kmPrancha: number;
  kmPlataforma: number;
  triggerFired?: boolean;
  deltaPercent?: number;
  isAutoDetected?: boolean;
}

export interface AnpPriceRecord {
  id: string;
  period: string; // e.g. "Out/2025" ou "25/10 a 31/10/2026"
  year: number;
  month: number;
  region: string; // "Mato Grosso do Sul (MS)"
  subRegion: string; // "Três Lagoas / Leste MS" ou "Pesquisa Oficial ANP - 33 Postos"
  municipio?: string; // "MATO GROSSO DO SUL (ESTADO)" ou "TRÊS LAGOAS"
  scope?: AnpScope; // 'MS' ou 'TRES_LAGOAS'
  dieselS10Price: number; // R$/L
  minPrice: number;
  maxPrice: number;
  contractBaseP0: number; // R$/L
  deltaPercent: number; // ((dieselS10Price - contractBaseP0) / contractBaseP0) * 100
  triggerFired: boolean; // deltaPercent >= 8.00
  notes: string;
  sourceSheet: string;
}
