'use client';

import React from 'react';
import { SlidersHorizontal, RotateCcw } from 'lucide-react';
import { ScenarioResult } from '@/lib/types';
import { formatThresholdPct } from '@/lib/anpUtils';

interface SensitivityMatrixProps {
  sliderValue: number;
  onSliderChange: (val: number) => void;
  onResetOfficial: () => void;
  officialP1: number;
  sensitivityList: ScenarioResult[];
  activeScenario: ScenarioResult;
  triggerThreshold?: number;
}

export function SensitivityMatrix({
  sliderValue,
  onSliderChange,
  onResetOfficial,
  officialP1,
  sensitivityList,
  triggerThreshold = 0.08,
}: SensitivityMatrixProps) {
  return (
    <section className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 shadow-sm space-y-4 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Matriz Interativa de Simulação de Sensibilidade (Diesel vs Tarifas)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Simulador preditivo em tempo real para análises contratuais em variações de -10% até
            +30% do Diesel S-10.
          </p>
        </div>

        {/* Custom Slider Control */}
        <div className="flex items-center gap-3 bg-slate-100 dark:bg-[#1c2432] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#283548] flex-wrap">
          <span className="text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
            Simulador Manual:
          </span>
          <input
            type="range"
            min="5.00"
            max="8.50"
            step="0.05"
            value={sliderValue}
            onChange={(e) => onSliderChange(parseFloat(e.target.value))}
            className="w-28 sm:w-36 accent-emerald-500 cursor-pointer"
          />
          <span className="font-mono-tabular text-xs font-bold text-emerald-600 dark:text-emerald-400 min-w-[70px]">
            R$ {sliderValue.toFixed(2)}/L
          </span>
          {Math.abs(sliderValue - officialP1) > 0.02 && (
            <button
              onClick={onResetOfficial}
              className="text-[11px] flex items-center gap-1 text-slate-500 hover:text-emerald-500 transition-colors ml-1"
              title="Restaurar valor apurado oficial"
            >
              <RotateCcw className="w-3 h-3" />
              Restaurar
            </button>
          )}
        </div>
      </div>

      {/* Simulation Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#283548]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-[#283548] bg-slate-100 dark:bg-[#1c2432] text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3">Cenário</th>
              <th className="py-2.5 px-3">Preço P1 (R$/L)</th>
              <th className="py-2.5 px-3">Variação Bruta (ΔD)</th>
              <th className="py-2.5 px-3">Variação Ponderada</th>
              <th className="py-2.5 px-3">Multiplicador</th>
              <th className="py-2.5 px-3">Tarifa Prancha</th>
              <th className="py-2.5 px-3">Tarifa Plataforma</th>
              <th className="py-2.5 px-3 text-center">Gatilho (≥{formatThresholdPct(triggerThreshold * 100)}%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#283548] text-xs font-mono-tabular">
            {sensitivityList.map((item, idx) => {
              const isCurrentActive = Math.abs(item.p1 - sliderValue) < 0.03;
              const grossColor =
                item.deltaGross >= 0
                  ? item.deltaGross >= triggerThreshold
                    ? 'text-red-600 dark:text-red-400 font-bold'
                    : 'text-slate-700 dark:text-slate-200'
                  : 'text-emerald-600 dark:text-emerald-400';

              return (
                <tr
                  key={idx}
                  className={`transition-colors cursor-pointer ${
                    isCurrentActive
                      ? 'bg-emerald-500/10 font-bold border-l-4 border-emerald-500'
                      : 'hover:bg-slate-50 dark:hover:bg-[#1c2432]/40'
                  }`}
                  onClick={() => onSliderChange(item.p1)}
                  title="Clique para carregar este cenário"
                >
                  <td
                    className={`py-2.5 px-3 font-sans ${
                      isCurrentActive
                        ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {item.label}
                  </td>
                  <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200 font-bold">
                    R$ {item.p1.toFixed(2)}
                  </td>
                  <td className={`py-2.5 px-3 ${grossColor}`}>
                    {item.deltaGross >= 0 ? '+' : ''}
                    {(item.deltaGross * 100).toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-3 text-amber-600 dark:text-amber-300 font-bold">
                    {item.deltaApproved >= 0 ? '+' : ''}
                    {(item.deltaApproved * 100).toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    {item.multiplier.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-bold">
                    R$ {item.ratePrancha.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-bold">
                    R$ {item.ratePlataforma.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {item.isTrigger ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30">
                        DISPARADO
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                        Em Espera
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
