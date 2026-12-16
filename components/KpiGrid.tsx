'use client';

import React from 'react';
import { TrendingUp, Scale, CheckCheck, Milestone } from 'lucide-react';
import { ContractConfig, ScenarioResult } from '@/lib/types';

interface KpiGridProps {
  config: ContractConfig;
  scenario: ScenarioResult;
}

export function KpiGrid({ config, scenario }: KpiGridProps) {
  const deltaGrossPct = scenario.deltaGross * 100;
  const deltaWeightedPct = scenario.deltaWeighted * 100;
  const deltaApprovedPct = scenario.deltaApproved * 100;
  const avgImpactPerKm = (scenario.diffPrancha + scenario.diffPlataforma) / 2;

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* KPI 1: Variação Bruta do Diesel */}
      <div className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 flex flex-col justify-between relative group hover:border-slate-400 dark:hover:border-slate-600 transition-all shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">
            Variação Bruta (ΔD)
          </span>
          <span className="p-1.5 rounded bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
            <TrendingUp className="w-4 h-4" />
          </span>
        </div>
        <div className="my-3">
          <div className="text-3xl font-mono-tabular font-extrabold text-red-600 dark:text-red-400 tracking-tight">
            {deltaGrossPct >= 0 ? '+' : ''}
            {deltaGrossPct.toFixed(4)}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 font-mono-tabular">
            <span>
              (R$ {scenario.p1.toFixed(2)} - R$ {config.baseP0.toFixed(2)}) / R${' '}
              {config.baseP0.toFixed(2)}
            </span>
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-[#283548] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Gatilho contratual:</span>
          <span
            className={`font-mono-tabular font-bold ${
              scenario.isTrigger
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {scenario.isTrigger ? `Disparo ≥ ${(config.triggerThreshold * 100).toFixed(1)}%` : `Limiar < ${(config.triggerThreshold * 100).toFixed(1)}%`}
          </span>
        </div>
      </div>

      {/* KPI 2: Variação Ponderada Pura */}
      <div className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 flex flex-col justify-between relative group hover:border-slate-400 dark:hover:border-slate-600 transition-all shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">
            Ponderada Pura
          </span>
          <span className="p-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400">
            <Scale className="w-4 h-4" />
          </span>
        </div>
        <div className="my-3">
          <div className="text-3xl font-mono-tabular font-extrabold text-amber-600 dark:text-amber-400 tracking-tight">
            {deltaWeightedPct >= 0 ? '+' : ''}
            {deltaWeightedPct.toFixed(3)}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
            ΔD ({deltaGrossPct.toFixed(2)}%) × Peso (
            {(config.dieselWeight * 100).toFixed(2)}%)
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-[#283548] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Impacto puro combustível:</span>
          <span className="font-mono-tabular text-slate-800 dark:text-slate-300 font-bold">
            {deltaWeightedPct.toFixed(3)} p.p.
          </span>
        </div>
      </div>

      {/* KPI 3: Variação Total Homologada */}
      <div className="bg-white dark:bg-[#131923] border border-emerald-300 dark:border-emerald-500/30 rounded-xl p-5 flex flex-col justify-between relative group hover:border-emerald-400 dark:hover:border-emerald-500/50 transition-all shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase font-bold text-emerald-700 dark:text-emerald-400 tracking-wider">
            Reajuste Homologado
          </span>
          <span className="p-1.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
            <CheckCheck className="w-4 h-4" />
          </span>
        </div>
        <div className="my-3">
          <div className="text-3xl font-mono-tabular font-extrabold text-emerald-600 dark:text-emerald-400 tracking-tight">
            {deltaApprovedPct >= 0 ? '+' : ''}
            {deltaApprovedPct.toFixed(2)}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
            {deltaWeightedPct >= 0 ? '+' : ''}
            {deltaWeightedPct.toFixed(4)}% (Impacto Ponderado)
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-[#283548] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Fator Multiplicador:</span>
          <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400 font-bold text-xs bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
            {scenario.multiplier.toFixed(4)}
          </span>
        </div>
      </div>

      {/* KPI 4: Incremento Médio por Km */}
      <div className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 flex flex-col justify-between relative group hover:border-slate-400 dark:hover:border-slate-600 transition-all shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">
            Impacto Médio / KM
          </span>
          <span className="p-1.5 rounded bg-blue-500/10 border border-blue-500/30 text-blue-600 dark:text-blue-400">
            <Milestone className="w-4 h-4" />
          </span>
        </div>
        <div className="my-3">
          <div className="text-3xl font-mono-tabular font-extrabold text-slate-900 dark:text-white tracking-tight">
            +R$ {avgImpactPerKm.toFixed(2)}{' '}
            <span className="text-sm font-normal text-slate-500 dark:text-slate-400">/km</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
            Prancha (+R$ {scenario.diffPrancha.toFixed(2)}) / Plat. (+R${' '}
            {scenario.diffPlataforma.toFixed(2)})
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-[#283548] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Média ponderada da frota:</span>
          <span className="font-mono-tabular text-emerald-600 dark:text-emerald-400 font-bold">
            100% elegível
          </span>
        </div>
      </div>
    </section>
  );
}
