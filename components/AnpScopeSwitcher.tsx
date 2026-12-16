'use client';

import React from 'react';
import { MapPin, Building2 } from 'lucide-react';
import { AnpScope } from '@/lib/types';

interface AnpScopeSwitcherProps {
  currentScope: AnpScope;
  onSelectScope: (scope: AnpScope) => void;
  priceMS?: number;
  priceTresLagoas?: number;
  compact?: boolean;
}

export function AnpScopeSwitcher({
  currentScope,
  onSelectScope,
  priceMS,
  priceTresLagoas,
  compact = false,
}: AnpScopeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Praça de Referência do Diesel ANP"
      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] text-xs shadow-2xs"
    >
      {/* Botão: Estado de MS */}
      <button
        type="button"
        onClick={() => onSelectScope('MS')}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer select-none ${
          currentScope === 'MS'
            ? 'bg-white dark:bg-[#1a2332] text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-emerald-500/40 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
        }`}
        title="Apuração com base na média oficial do Estado de Mato Grosso do Sul (33 a 35 postos)"
      >
        <MapPin className={`w-3.5 h-3.5 shrink-0 ${currentScope === 'MS' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
        <span className="whitespace-nowrap">
          {compact ? 'MS (Estado)' : 'Mato Grosso do Sul (Estado)'}
        </span>
        {priceMS !== undefined && (
          <span className="font-mono text-[11px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-[#131923] text-slate-700 dark:text-slate-300">
            R$ {priceMS.toFixed(2)}
          </span>
        )}
      </button>

      {/* Botão: Município de Três Lagoas */}
      <button
        type="button"
        onClick={() => onSelectScope('TRES_LAGOAS')}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer select-none ${
          currentScope === 'TRES_LAGOAS'
            ? 'bg-white dark:bg-[#1a2332] text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-emerald-500/40 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
        }`}
        title="Apuração com base na pesquisa oficial do Município de Três Lagoas / MS (8 postos pesquisados)"
      >
        <Building2 className={`w-3.5 h-3.5 shrink-0 ${currentScope === 'TRES_LAGOAS' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
        <span className="whitespace-nowrap">
          {compact ? 'Três Lagoas' : 'Três Lagoas (Município)'}
        </span>
        {priceTresLagoas !== undefined && (
          <span className="font-mono text-[11px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-[#131923] text-slate-700 dark:text-slate-300">
            R$ {priceTresLagoas.toFixed(2)}
          </span>
        )}
      </button>
    </div>
  );
}
