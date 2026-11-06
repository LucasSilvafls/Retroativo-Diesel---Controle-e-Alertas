'use client';

import React from 'react';
import { Calculator, ArrowRight, Layers, FileCheck } from 'lucide-react';
import { ContractConfig, ScenarioResult } from '@/lib/types';

interface CalculationMemoryProps {
  config: ContractConfig;
  scenario: ScenarioResult;
}

export function CalculationMemory({ config, scenario }: CalculationMemoryProps) {
  const deltaGrossPct = scenario.deltaGross * 100;
  const deltaWeightedPct = scenario.deltaWeighted * 100;
  const deltaApprovedPct = scenario.deltaApproved * 100;
  const additionalPct = config.additionalComponents * 100;

  // Unrounded calculation values for audit display
  const pranchaRaw = config.tariffs.prancha.baseRate * scenario.multiplier;
  const plataformaRaw = config.tariffs.plataforma.baseRate * scenario.multiplier;

  return (
    <section className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl overflow-hidden shadow-sm transition-colors">
      {/* Section Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-[#283548] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#172030]/40">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Memória de Cálculo de Reajuste - {config.client}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dossiê de auditoria contratual com fórmulas estritas e arredondamento homologado de 2
            casas decimais para tarifas.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 bg-white dark:bg-[#131923] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#283548]">
          <FileCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Fórmula: Tarifa_Nova = Tarifa_Atual × {scenario.multiplier.toFixed(4)}</span>
        </div>
      </div>

      {/* Main Calculation Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-[#283548] bg-slate-100/70 dark:bg-[#1c2432]/60 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">Parâmetro / Componente</th>
              <th className="py-3 px-4">Base Vigente (P0)</th>
              <th className="py-3 px-4">Apurado Atual (P1)</th>
              <th className="py-3 px-4">Variação (%)</th>
              <th className="py-3 px-4">Peso Contratual</th>
              <th className="py-3 px-4">Impacto Ponderado</th>
              <th className="py-3 px-4 text-right">Observações de Auditoria</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#283548] text-xs font-mono-tabular">
            {/* Linha 1: Diesel S-10 */}
            <tr className="hover:bg-slate-50 dark:hover:bg-[#1c2432]/40 transition-colors">
              <td className="py-3.5 px-4 font-sans font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                Diesel S-10 (ANP MS)
              </td>
              <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
                R$ {config.baseP0.toFixed(2)}
              </td>
              <td className="py-3.5 px-4 text-emerald-600 dark:text-emerald-400 font-bold">
                R$ {scenario.p1.toFixed(2)}
              </td>
              <td className="py-3.5 px-4 text-red-600 dark:text-red-400 font-bold">
                {deltaGrossPct >= 0 ? '+' : ''}
                {deltaGrossPct.toFixed(4)}%
              </td>
              <td className="py-3.5 px-4 text-amber-600 dark:text-amber-400 font-bold">
                {(config.dieselWeight * 100).toFixed(2)}%
              </td>
              <td className="py-3.5 px-4 text-amber-600 dark:text-amber-300 font-bold">
                {deltaWeightedPct >= 0 ? '+' : ''}
                {deltaWeightedPct.toFixed(4)}%
              </td>
              <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 text-right font-sans text-[11px]">
                {config.anpSource} (Ref. {config.currentDate})
              </td>
            </tr>

            {/* Linha 2: Adicionais Acordados */}
            <tr className="hover:bg-slate-50 dark:hover:bg-[#1c2432]/40 transition-colors">
              <td className="py-3.5 px-4 font-sans font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                Componentes Adicionais Acordados
              </td>
              <td className="py-3.5 px-4 text-slate-400 dark:text-slate-500">-</td>
              <td className="py-3.5 px-4 text-slate-400 dark:text-slate-500">-</td>
              <td className="py-3.5 px-4 text-blue-600 dark:text-blue-400 font-bold">
                +{additionalPct.toFixed(4)}%
              </td>
              <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">Fixo</td>
              <td className="py-3.5 px-4 text-blue-600 dark:text-blue-300 font-bold">
                +{additionalPct.toFixed(4)}%
              </td>
              <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 text-right font-sans text-[11px]">
                Aditivo contratual: Despesas de insumos & lubrificantes
              </td>
            </tr>

            {/* Linha Totalizadora */}
            <tr className="bg-slate-100/90 dark:bg-[#172030]/80 font-bold text-slate-900 dark:text-slate-200">
              <td className="py-3.5 px-4 font-sans text-emerald-700 dark:text-emerald-400 uppercase tracking-wider text-xs">
                Total do Reajuste Homologado
              </td>
              <td className="py-3.5 px-4 text-slate-400 dark:text-slate-500">-</td>
              <td className="py-3.5 px-4 text-slate-400 dark:text-slate-500">-</td>
              <td className="py-3.5 px-4 text-slate-400 dark:text-slate-500">-</td>
              <td className="py-3.5 px-4 text-slate-400 dark:text-slate-500">-</td>
              <td className="py-3.5 px-4 text-emerald-700 dark:text-emerald-400 text-sm font-extrabold">
                +{deltaApprovedPct.toFixed(4)}% → {deltaApprovedPct.toFixed(2)}%
              </td>
              <td className="py-3.5 px-4 text-right font-mono text-emerald-700 dark:text-emerald-300">
                Fator Multiplicador: {scenario.multiplier.toFixed(4)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Secondary Cards: Aplicação nas Tarifas Contratuais */}
      <div className="border-t border-slate-200 dark:border-[#283548] p-5 bg-slate-50/50 dark:bg-[#0c1017]/40">
        <h3 className="text-xs font-mono font-bold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-3 flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          Tarifas Contratuais Reajustadas (Por Quilômetro Rodado)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card Tarifa 1: Prancha */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#172030] border border-slate-200 dark:border-[#283548] flex flex-col justify-between shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-tight">
                  {config.tariffs.prancha.name}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {config.tariffs.prancha.description}
                </span>
              </div>
              <span className="px-3 py-1 rounded-lg text-xs sm:text-sm font-mono-tabular font-extrabold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shadow-xs glow-green">
                +R$ {scenario.diffPrancha.toFixed(2)}/km
              </span>
            </div>

            <div className="my-3 flex flex-wrap sm:flex-nowrap items-center justify-between pt-2.5 border-t border-slate-100 dark:border-[#283548] gap-3">
              <div className="min-w-[100px]">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono uppercase">
                  Tarifa Vigente (P0)
                </div>
                <div className="text-sm sm:text-base font-mono-tabular text-slate-400 dark:text-slate-400 line-through">
                  R$ {config.tariffs.prancha.baseRate.toFixed(2)} /km
                </div>
              </div>

              {/* Fator de Atualização destacado */}
              <div className="text-center px-3 sm:px-4 py-1.5 rounded-lg bg-slate-100 dark:bg-[#131923] border border-slate-200 dark:border-[#283548] shadow-2xs">
                <div className="flex items-center justify-center gap-1.5">
                  <ArrowRight className="w-4 sm:w-5 h-4 sm:h-5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-[10px] uppercase font-mono text-slate-400 dark:text-slate-500 font-bold">
                    Fator
                  </span>
                </div>
                <div className="text-xs sm:text-base font-mono-tabular font-extrabold text-slate-800 dark:text-slate-100 tracking-tight mt-0.5 whitespace-nowrap">
                  × {scenario.multiplier.toFixed(4)}
                </div>
              </div>

              <div className="text-right ml-auto sm:ml-0">
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono uppercase font-bold">
                  Nova Tarifa Homologada
                </div>
                <div className="text-xl sm:text-2xl font-mono-tabular font-extrabold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                  R$ {scenario.ratePrancha.toFixed(2)}{' '}
                  <span className="text-[10px] sm:text-xs font-normal text-slate-500 dark:text-slate-300">
                    /km
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex justify-between pt-1 border-t border-dashed border-slate-200 dark:border-slate-800">
              <span>
                Cálculo: R$ {config.tariffs.prancha.baseRate.toFixed(2)} ×{' '}
                {scenario.multiplier.toFixed(4)} = {pranchaRaw.toFixed(5)}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Arredondado: R$ {scenario.ratePrancha.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Card Tarifa 2: Plataforma */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#172030] border border-slate-200 dark:border-[#283548] flex flex-col justify-between shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-tight">
                  {config.tariffs.plataforma.name}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {config.tariffs.plataforma.description}
                </span>
              </div>
              <span className="px-3 py-1 rounded-lg text-xs sm:text-sm font-mono-tabular font-extrabold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shadow-xs glow-green">
                +R$ {scenario.diffPlataforma.toFixed(2)}/km
              </span>
            </div>

            <div className="my-3 flex flex-wrap sm:flex-nowrap items-center justify-between pt-2.5 border-t border-slate-100 dark:border-[#283548] gap-3">
              <div className="min-w-[100px]">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono uppercase">
                  Tarifa Vigente (P0)
                </div>
                <div className="text-sm sm:text-base font-mono-tabular text-slate-400 dark:text-slate-400 line-through">
                  R$ {config.tariffs.plataforma.baseRate.toFixed(2)} /km
                </div>
              </div>

              {/* Fator de Atualização destacado */}
              <div className="text-center px-3 sm:px-4 py-1.5 rounded-lg bg-slate-100 dark:bg-[#131923] border border-slate-200 dark:border-[#283548] shadow-2xs">
                <div className="flex items-center justify-center gap-1.5">
                  <ArrowRight className="w-4 sm:w-5 h-4 sm:h-5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-[10px] uppercase font-mono text-slate-400 dark:text-slate-500 font-bold">
                    Fator
                  </span>
                </div>
                <div className="text-xs sm:text-base font-mono-tabular font-extrabold text-slate-800 dark:text-slate-100 tracking-tight mt-0.5 whitespace-nowrap">
                  × {scenario.multiplier.toFixed(4)}
                </div>
              </div>

              <div className="text-right ml-auto sm:ml-0">
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono uppercase font-bold">
                  Nova Tarifa Homologada
                </div>
                <div className="text-xl sm:text-2xl font-mono-tabular font-extrabold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                  R$ {scenario.ratePlataforma.toFixed(2)}{' '}
                  <span className="text-[10px] sm:text-xs font-normal text-slate-500 dark:text-slate-300">
                    /km
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex justify-between pt-1 border-t border-dashed border-slate-200 dark:border-slate-800">
              <span>
                Cálculo: R$ {config.tariffs.plataforma.baseRate.toFixed(2)} ×{' '}
                {scenario.multiplier.toFixed(4)} = {plataformaRaw.toFixed(5)}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Arredondado: R$ {scenario.ratePlataforma.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
