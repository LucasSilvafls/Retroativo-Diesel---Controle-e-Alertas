'use client';

import React, { useState } from 'react';
import {
  Coins,
  Plus,
  Trash2,
  ArrowUpRight,
  Copy,
  Check,
  Flame,
  RefreshCw,
  RotateCcw,
  Info,
  CalendarCheck2,
  Clock,
  Calendar,
} from 'lucide-react';
import { RetroactiveSimulation, ScenarioResult, ContractConfig } from '@/lib/types';
import { formatDateBR } from '@/lib/anpUtils';

interface RetroactiveCalculatorProps {
  scenario: ScenarioResult;
  entries: RetroactiveSimulation[];
  onUpdateEntries: (entries: RetroactiveSimulation[]) => void;
  triggerMonthsCount?: number;
  triggerMonthsLabel?: string;
  allYearTriggersCount?: number;
  onSyncWithTriggers?: () => void;
  onSyncAllYearTriggers?: () => void;
  onClearKm?: () => void;
  contractClient?: string;
  contractConfig?: ContractConfig;
}

export function RetroactiveCalculator({
  scenario,
  entries,
  onUpdateEntries,
  triggerMonthsCount = 0,
  triggerMonthsLabel = '',
  allYearTriggersCount = 0,
  onSyncWithTriggers,
  onSyncAllYearTriggers,
  onClearKm,
  contractClient = 'Eldorado Brasil',
  contractConfig,
}: RetroactiveCalculatorProps) {
  const [copied, setCopied] = useState(false);
  const [newMonth, setNewMonth] = useState('');

  const totalKmPrancha = entries.reduce((acc, curr) => acc + (curr.kmPrancha || 0), 0);
  const totalKmPlataforma = entries.reduce((acc, curr) => acc + (curr.kmPlataforma || 0), 0);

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
        kmPrancha: 0,
        kmPlataforma: 0,
        isAutoDetected: false,
      },
    ]);
    setNewMonth('');
  };

  const handleRemoveMonth = (index: number) => {
    if (entries.length <= 1) return;
    onUpdateEntries(entries.filter((_, i) => i !== index));
  };

  const handleCopySummary = () => {
    const phaseLabel = contractConfig?.phaseName ? ` [${contractConfig.phaseName}]` : '';
    const vigenciaLabel = contractConfig
      ? ` (Vigência: ${formatDateBR(contractConfig.startDate)} até ${contractConfig.endDate ? formatDateBR(contractConfig.endDate) : 'Vigente'})`
      : '';
    const text = `MEMÓRIA DE APURAÇÃO DE RETROATIVO - CASAGRANDE & ${contractClient.toUpperCase()}${phaseLabel}${vigenciaLabel}
Competências apuradas: ${entries.length} meses (${entries.map((e) => e.periodMonth).join(', ')})
Reajuste Tarifário: +${(scenario.deltaApproved * 100).toFixed(2)}% (Fator ${scenario.multiplier.toFixed(4)})
• Prancha (Tarifa Base R$ ${contractConfig?.tariffs.prancha.baseRate.toFixed(2) ?? '8.62'} -> +R$ ${scenario.diffPrancha.toFixed(2)}/km): ${totalKmPrancha.toLocaleString('pt-BR')} km rodados = R$ ${retroPrancha.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
• Plataforma (Tarifa Base R$ ${contractConfig?.tariffs.plataforma.baseRate.toFixed(2) ?? '6.10'} -> +R$ ${scenario.diffPlataforma.toFixed(2)}/km): ${totalKmPlataforma.toLocaleString('pt-BR')} km rodados = R$ ${retroPlataforma.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
TOTAL DE FATURAMENTO COMPLEMENTAR / NOTA FISCAL: R$ ${totalRetro.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isAllZero = totalKmPrancha === 0 && totalKmPlataforma === 0;

  return (
    <section className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 shadow-sm space-y-4 transition-colors">
      {/* Header with Title and Executive Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Apuração Automática de Faturamento Retroativo (Nota Complementar)
            </h2>
            {contractConfig?.phaseName && (
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                <Clock className="w-3 h-3 text-emerald-500" />
                {contractConfig.phaseName}
              </span>
            )}
            {triggerMonthsCount > 0 && (
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 flex items-center gap-1">
                <Flame className="w-3 h-3 text-red-500" />
                {triggerMonthsCount} meses com gatilho neste contrato
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cálculo instantâneo do valor financeiro retroativo devido pela {contractClient} com base
            na quilometragem rodada e diferenciais tarifários deste ciclo contratual.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {onSyncWithTriggers && (
            <button
              onClick={onSyncWithTriggers}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
              title="Sincronizar a lista de competências com os meses de gatilho desta vigência"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Sincronizar Vigência ({triggerMonthsCount} {triggerMonthsCount === 1 ? 'mês' : 'meses'})</span>
            </button>
          )}

          {onSyncAllYearTriggers && allYearTriggersCount > 0 && allYearTriggersCount !== triggerMonthsCount && (
            <button
              onClick={onSyncAllYearTriggers}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
              title="Puxar todos os meses com gatilho do ano de 2026 para a memória de cálculo"
            >
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              <span>Puxar Todos os Meses de 2026 ({allYearTriggersCount} meses)</span>
            </button>
          )}

          {onClearKm && (
            <button
              onClick={onClearKm}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
              title="Zerar quilometragens de todas as competências"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Zerar KM</span>
            </button>
          )}

          <button
            onClick={handleCopySummary}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span>Resumo Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Copiar Resumo</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Trigger Integration Informational Banner */}
      <div className="p-3 rounded-lg bg-emerald-500/5 dark:bg-emerald-950/20 border border-emerald-500/20 text-xs text-slate-700 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <CalendarCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            <strong>Competências do Contrato {contractConfig?.phaseName ? `(${contractConfig.phaseName})` : ''}:</strong> A quantidade de competências ({entries.length} meses{triggerMonthsLabel ? `: ${triggerMonthsLabel}` : ''}) reflete exclusivamente o intervalo de vigência pactuado ({formatDateBR(contractConfig?.startDate) || 'Início'} a {contractConfig?.endDate ? formatDateBR(contractConfig.endDate) : 'Vigente'}), com tarifas de R$ {contractConfig?.tariffs.prancha.baseRate.toFixed(2) ?? '8.62'}/km (Prancha) e R$ {contractConfig?.tariffs.plataforma.baseRate.toFixed(2) ?? '6.10'}/km (Plataforma).
          </span>
        </div>
        {isAllZero && (
          <span className="shrink-0 px-2 py-0.5 rounded text-[11px] font-mono bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
            Aguardando preenchimento de KM
          </span>
        )}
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
            {totalKmPrancha > 0
              ? `${totalKmPrancha.toLocaleString('pt-BR')} km apurados`
              : '0 km apurados (preencha abaixo)'}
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
            {totalKmPlataforma > 0
              ? `${totalKmPlataforma.toLocaleString('pt-BR')} km apurados`
              : '0 km apurados (preencha abaixo)'}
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
              const subPrancha = (entry.kmPrancha || 0) * scenario.diffPrancha;
              const subPlataforma = (entry.kmPlataforma || 0) * scenario.diffPlataforma;
              const subTotal = subPrancha + subPlataforma;

              return (
                <tr
                  key={idx}
                  className="hover:bg-slate-50 dark:hover:bg-[#1c2432]/40 transition-colors"
                >
                  <td className="py-2.5 px-3 font-sans font-semibold text-slate-800 dark:text-white">
                    <div className="flex items-center gap-2">
                      <span>{entry.periodMonth}</span>
                      {entry.triggerFired ? (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                          title="Mês identificado com disparo de gatilho contratual no levantamento oficial da ANP"
                        >
                          <Flame className="w-3 h-3 text-red-500 shrink-0" />
                          <span>Gatilho{entry.deltaPercent ? ` (+${entry.deltaPercent.toFixed(1)}%)` : ''}</span>
                        </span>
                      ) : entry.isAutoDetected === false ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                          Manual
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="100"
                      min="0"
                      value={entry.kmPrancha === 0 ? '' : entry.kmPrancha}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                        handleKmChange(idx, 'kmPrancha', isNaN(val) ? 0 : val);
                      }}
                      onFocus={(e) => e.target.select()}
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
                      min="0"
                      value={entry.kmPlataforma === 0 ? '' : entry.kmPlataforma}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                        handleKmChange(idx, 'kmPlataforma', isNaN(val) ? 0 : val);
                      }}
                      onFocus={(e) => e.target.select()}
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
                      className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30 transition-colors cursor-pointer"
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
          placeholder="Ex: Novembro/2026"
          value={newMonth}
          onChange={(e) => setNewMonth(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddMonth();
            }
          }}
          className="bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-hidden"
        />
        <button
          onClick={handleAddMonth}
          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-emerald-500" />
          <span>Adicionar Competência</span>
        </button>
      </div>
    </section>
  );
}
