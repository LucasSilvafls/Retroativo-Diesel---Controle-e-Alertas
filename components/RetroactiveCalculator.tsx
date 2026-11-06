'use client';

import React, { useState } from 'react';
import { Coins, Plus, Trash2, ArrowUpRight, Copy, Check } from 'lucide-react';
import { RetroactiveSimulation, ScenarioResult } from '@/lib/types';

interface RetroactiveCalculatorProps {
  scenario: ScenarioResult;
  entries: RetroactiveSimulation[];
  onUpdateEntries: (entries: RetroactiveSimulation[]) => void;
}

export function RetroactiveCalculator({
  scenario,
  entries,
  onUpdateEntries,
}: RetroactiveCalculatorProps) {
  const [copied, setCopied] = useState(false);
  const [newMonth, setNewMonth] = useState('');

  const totalKmPrancha = entries.reduce((acc, curr) => acc + curr.kmPrancha, 0);
  const totalKmPlataforma = entries.reduce((acc, curr) => acc + curr.kmPlataforma, 0);

  const retroPrancha = totalKmPrancha * scenario.diffPrancha;
  const retroPlataforma = totalKmPlataforma * scenario.diffPlataforma;
  const totalRetro = retroPrancha + retroPlataforma;

  const handleKmChange = (
    index: number,
    field: 'kmPrancha' | 'kmPlataforma',
    value: number
  ) => {
    const updated = [...entries];
    updated[index] = {
      ...updated[index],
      [field]: Math.max(0, isNaN(value) ? 0 : value),
    };
    onUpdateEntries(updated);
  };

  const handleAddMonth = () => {
    if (!newMonth.trim()) return;
    onUpdateEntries([
      ...entries,
      {
        periodMonth: newMonth.trim(),
        kmPrancha: 10000,
        kmPlataforma: 15000,
      },
    ]);
    setNewMonth('');
  };

  const handleRemoveMonth = (index: number) => {
    if (entries.length <= 1) return;
    onUpdateEntries(entries.filter((_, i) => i !== index));
  };

  const handleCopySummary = () => {
    const text = `MEMÓRIA DE APURAÇÃO DE RETROATIVO - CASAGRANDE & ELDORADO BRASIL
Reajuste Tarifário: +${(scenario.deltaApproved * 100).toFixed(2)}% (Fator ${scenario.multiplier.toFixed(4)})
• Prancha (+R$ ${scenario.diffPrancha.toFixed(2)}/km): ${totalKmPrancha.toLocaleString('pt-BR')} km rodados = R$ ${retroPrancha.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
• Plataforma (+R$ ${scenario.diffPlataforma.toFixed(2)}/km): ${totalKmPlataforma.toLocaleString('pt-BR')} km rodados = R$ ${retroPlataforma.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
TOTAL DE FATURAMENTO COMPLEMENTAR / NOTA FISCAL: R$ ${totalRetro.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 shadow-sm space-y-4 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Apuração Automática de Faturamento Retroativo (Nota Complementar)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cálculo instantâneo do valor financeiro retroativo devido pela Eldorado Brasil com base
            na quilometragem rodada e diferenciais unitários.
          </p>
        </div>

        <button
          onClick={handleCopySummary}
          className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              <span>Resumo Copiado!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              <span>Copiar Resumo Executivo</span>
            </>
          )}
        </button>
      </div>

      {/* Summary KPI Cards for Retroactive Value */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
            Retroativo Prancha (+R$ {scenario.diffPrancha.toFixed(2)}/km)
          </div>
          <div className="text-xl sm:text-2xl font-mono-tabular font-extrabold text-slate-900 dark:text-white mt-1">
            R${' '}
            {retroPrancha.toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
            {totalKmPrancha.toLocaleString('pt-BR')} km apurados
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
            Retroativo Plataforma (+R$ {scenario.diffPlataforma.toFixed(2)}/km)
          </div>
          <div className="text-xl sm:text-2xl font-mono-tabular font-extrabold text-slate-900 dark:text-white mt-1">
            R${' '}
            {retroPlataforma.toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
            {totalKmPlataforma.toLocaleString('pt-BR')} km apurados
          </div>
        </div>

        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
          <div className="text-[10px] font-mono uppercase font-bold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
            <span>Total da NF Complementar</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-xl sm:text-2xl font-mono-tabular font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            R${' '}
            {totalRetro.toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5 font-mono">
            Fator: {scenario.multiplier.toFixed(4)} (+
            {(scenario.deltaApproved * 100).toFixed(2)}%)
          </div>
        </div>
      </div>

      {/* Editable Monthly Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#283548]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-[#283548] bg-slate-100 dark:bg-[#1c2432] text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3">Competência</th>
              <th className="py-2.5 px-3">KM Prancha</th>
              <th className="py-2.5 px-3">Retroativo Prancha</th>
              <th className="py-2.5 px-3">KM Plataforma</th>
              <th className="py-2.5 px-3">Retroativo Plataforma</th>
              <th className="py-2.5 px-3">Subtotal Período</th>
              <th className="py-2.5 px-3 text-center">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#283548] text-xs font-mono-tabular">
            {entries.map((entry, idx) => {
              const subPrancha = entry.kmPrancha * scenario.diffPrancha;
              const subPlataforma = entry.kmPlataforma * scenario.diffPlataforma;
              const subTotal = subPrancha + subPlataforma;

              return (
                <tr
                  key={idx}
                  className="hover:bg-slate-50 dark:hover:bg-[#1c2432]/40 transition-colors"
                >
                  <td className="py-2.5 px-3 font-sans font-semibold text-slate-800 dark:text-white">
                    {entry.periodMonth}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="100"
                      value={entry.kmPrancha}
                      onChange={(e) =>
                        handleKmChange(idx, 'kmPrancha', parseFloat(e.target.value))
                      }
                      className="w-24 sm:w-28 bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded px-2 py-1 text-slate-800 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-bold">
                    R${' '}
                    {subPrancha.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="100"
                      value={entry.kmPlataforma}
                      onChange={(e) =>
                        handleKmChange(idx, 'kmPlataforma', parseFloat(e.target.value))
                      }
                      className="w-24 sm:w-28 bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded px-2 py-1 text-slate-800 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-bold">
                    R${' '}
                    {subPlataforma.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td className="py-2.5 px-3 text-slate-900 dark:text-white font-extrabold">
                    R${' '}
                    {subTotal.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <button
                      onClick={() => handleRemoveMonth(idx)}
                      disabled={entries.length <= 1}
                      title="Remover mês"
                      className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add New Month Form */}
      <div className="flex items-center gap-2 pt-1 flex-wrap">
        <input
          type="text"
          placeholder="Ex: Novembro/2025"
          value={newMonth}
          onChange={(e) => setNewMonth(e.target.value)}
          className="bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-hidden"
        />
        <button
          onClick={handleAddMonth}
          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 transition-all"
        >
          <Plus className="w-3.5 h-3.5 text-emerald-500" />
          <span>Adicionar Competência</span>
        </button>
      </div>
    </section>
  );
}
