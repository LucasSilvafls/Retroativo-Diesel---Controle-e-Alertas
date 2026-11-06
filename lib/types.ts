export interface ContractConfig {
  id?: string;
  contractNumber: string;
  client: string;
  shortName?: string;
  segment?: string;
  location: string;
  status: 'Ativo & Operacional' | 'Em Revisão' | 'Homologado';
  baseP0: number; // R$ / L
  baseDate: string;
  currentP1: number; // R$ / L
  currentDate: string;
  anpSource: string;
  dieselWeight: number; // 0.3702 (37.02%)
  triggerThreshold: number; // 0.08 (8.00%)
  additionalComponents: number; // 0.0065 (0.65%)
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
  deltaApproved: number; // deltaWeighted + addComponents
  multiplier: number; // 1 + deltaApproved
  ratePrancha: number;
  ratePlataforma: number;
  diffPrancha: number;
  diffPlataforma: number;
  isTrigger: boolean;
}

export interface HomologationRecord {
  id: string;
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
  period: string; // e.g. "Out/2025"
  year: number;
  month: number;
  region: string; // "Mato Grosso do Sul (MS)"
  subRegion: string; // "Três Lagoas / Leste MS"
  dieselS10Price: number; // R$/L
  minPrice: number;
  maxPrice: number;
  contractBaseP0: number; // R$/L
  deltaPercent: number; // ((dieselS10Price - contractBaseP0) / contractBaseP0) * 100
  triggerFired: boolean; // deltaPercent >= 8.00
  notes: string;
  sourceSheet: string;
}
