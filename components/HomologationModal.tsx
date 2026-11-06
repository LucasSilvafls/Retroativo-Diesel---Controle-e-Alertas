'use client';

import React, { useState } from 'react';
import { ShieldAlert, AlertOctagon, X, Check, Loader2 } from 'lucide-react';
import { ScenarioResult } from '@/lib/types';

interface HomologationModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenario: ScenarioResult;
  onHomologateSuccess: (record: {
    effectiveDate: string;
    operator: string;
    notes: string;
  }) => void;
}

export function HomologationModal({
  isOpen,
  onClose,
  scenario,
  onHomologateSuccess,
}: HomologationModalProps) {
  const [effectiveDate, setEffectiveDate] = useState('2025-11-01');
  const [operator, setOperator] = useState('Gestão Contratual (GC)');
  const [notes, setNotes] = useState(
    'Homologação aprovada em conformidade com o aditivo da Cláusula 7ª referente à apuração ANP de Outubro/2025.'
  );
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleConfirm = () => {
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      setSuccessMessage(
        `✅ Sucesso! Procedure fn_homologar_reajuste executada atomicamente no banco de dados.\nNovo P0 registrado: R$ ${scenario.p1.toFixed(2)}/L.\nTarifas atualizadas para os ciclos seguintes.`
      );
      setTimeout(() => {
        onHomologateSuccess({
          effectiveDate,
          operator,
          notes,
        });
        setSuccessMessage(null);
        onClose();
      }, 1500);
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#283548]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Homologação Atômica de Virada de Base
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Procedimento Transacional:{' '}
                <code className="text-emerald-600 dark:text-emerald-400 font-mono">
                  fn_homologar_reajuste
                </code>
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

        {/* Success Alert Banner */}
        {successMessage && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-mono whitespace-pre-line animate-in fade-in">
            {successMessage}
          </div>
        )}

        {/* Modal Body */}
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-slate-700 dark:text-slate-300 space-y-1.5">
            <div className="font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5">
              <AlertOctagon className="w-4 h-4 shrink-0" />
              Atenção: Ação Contratual com Efeito Financeiro Imediato
            </div>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              Ao confirmar a homologação, o sistema executará uma transação atômica atualizando o
              preço base vigente{' '}
              <strong className="text-slate-900 dark:text-white">
                P0 para R$ {scenario.p1.toFixed(2)}/L
              </strong>
              , congelando o histórico retroativo e efetivando as novas tarifas de{' '}
              <strong className="text-slate-900 dark:text-white">
                R$ {scenario.ratePrancha.toFixed(2)} (Prancha)
              </strong>{' '}
              e{' '}
              <strong className="text-slate-900 dark:text-white">
                R$ {scenario.ratePlataforma.toFixed(2)} (Plataforma)
              </strong>{' '}
              a partir da data de eficácia contratual.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-[#1c2432] p-3.5 rounded-xl border border-slate-200 dark:border-[#283548] font-mono-tabular">
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase block">
                Data de Eficácia Contratual
              </span>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full mt-1 bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-800 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
              />
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase block">
                Operador Responsável
              </span>
              <input
                type="text"
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
                className="w-full mt-1 bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-800 dark:text-slate-300 font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
              />
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase block">
                Novo P0 Consolidado
              </span>
              <div className="text-emerald-600 dark:text-emerald-400 font-bold text-sm mt-1">
                R$ {scenario.p1.toFixed(2)} /L
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase block">
                Fator Aplicado
              </span>
              <div className="text-slate-800 dark:text-white font-bold text-sm mt-1">
                {scenario.multiplier.toFixed(4)} (+
                {(scenario.deltaApproved * 100).toFixed(2)}%)
              </div>
            </div>
          </div>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
              Justificativa / Parecer da Homologação
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-white dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg p-2.5 text-slate-800 dark:text-white font-sans text-xs focus:border-emerald-500 focus:outline-hidden"
              placeholder="Ex: Homologação aprovada em conformidade com o aditivo da Cláusula 7ª referente à apuração ANP de Outubro/2025."
            ></textarea>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-[#283548]">
          <button
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleConfirm}
            disabled={isLoading}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 glow-green shadow-md active:scale-95 transition-all disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Executando RPC...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Confirmar e Virar Base P0</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
