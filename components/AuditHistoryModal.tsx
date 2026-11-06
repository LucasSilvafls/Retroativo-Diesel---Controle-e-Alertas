'use client';

import React from 'react';
import { FileText, X, CheckCircle, RotateCcw } from 'lucide-react';
import { HomologationRecord } from '@/lib/types';

interface AuditHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: HomologationRecord[];
  onResetToInitialBase: () => void;
}

export function AuditHistoryModal({
  isOpen,
  onClose,
  records,
  onResetToInitialBase,
}: AuditHistoryModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#283548]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Dossiê de Homologações & Viradas Contratuais
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Log imutável de transações com eficácia financeira homologada.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {records.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs font-mono">
              Nenhuma virada de base homologada registrada ainda neste contrato.
            </div>
          ) : (
            records.map((rec) => (
              <div
                key={rec.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#1c2432] border border-slate-200 dark:border-[#283548] space-y-2 text-xs"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span className="font-bold text-slate-900 dark:text-white font-sans">
                      Homologação #{rec.id}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      {rec.status}
                    </span>
                  </div>
                  <span className="font-mono text-slate-500 dark:text-slate-400 text-[11px]">
                    Eficácia: {rec.effectiveDate}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono-tabular text-[11px]">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">
                      P0 Anterior
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      R$ {rec.previousP0.toFixed(2)}/L
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">
                      Novo P0
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      R$ {rec.newP0.toFixed(2)}/L
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">
                      Fator Homologado
                    </span>
                    <span className="text-slate-800 dark:text-white font-bold">
                      {rec.multiplier.toFixed(4)} (+{rec.deltaApprovedPercent.toFixed(2)}%)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">
                      Tarifas Ativadas
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">
                      P: R$ {rec.newRatePrancha.toFixed(2)} | Plat: R${' '}
                      {rec.newRatePlataforma.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span>
                    <strong>Parecer:</strong> {rec.notes}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                    Operador: {rec.operator} · {rec.homologatedAt}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-[#283548] flex-wrap gap-2">
          <button
            onClick={onResetToInitialBase}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] text-slate-600 dark:text-slate-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
            title="Restaurar parâmetros iniciais do contrato para teste (P0 = R$ 5,96)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Base P0 Inicial de Teste (R$ 5,96)</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            Fechar Dossiê
          </button>
        </div>
      </div>
    </div>
  );
}
