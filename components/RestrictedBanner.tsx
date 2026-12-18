'use client';

import { Lock, ShieldAlert, TrendingUp } from 'lucide-react';

interface RestrictedBannerProps {
  sectionTitle: string;
  description?: string;
  onGoToAnp?: () => void;
}

export function RestrictedBanner({
  sectionTitle,
  description,
  onGoToAnp,
}: RestrictedBannerProps) {
  return (
    <div className="py-10 px-4 sm:px-8 max-w-2xl mx-auto">
      <div className="rounded-2xl border border-[#e3e8e5] dark:border-[#242d29] bg-[#f8faf9] dark:bg-[#151c19] p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#fef3c7] dark:bg-[#2f2411] text-[#b45309] dark:text-[#f59e0b] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#fef3c7] dark:bg-[#2f2411] text-[11.5px] font-semibold text-[#b45309] dark:text-[#f59e0b]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Dados Travados · Perfil Auditor</span>
          </div>
          <h2 className="font-[family-name:var(--font-display)] text-[20px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
            {sectionTitle} bloqueado para o seu perfil
          </h2>
          <p className="text-[13.5px] leading-relaxed text-[#56615b] dark:text-[#93a098]">
            {description ||
              'Tarifas contratuais, preços-base (P0), gatilhos de reajuste, valores financeiros e exportações de planilhas são informações sigilosas mascaradas e travadas no servidor para o perfil Auditor.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 text-left">
          <div className="rounded-xl border border-[#e3e8e5] dark:border-[#1f2623] bg-white dark:bg-[#121715] p-3">
            <div className="text-[11px] text-[#68736d] dark:text-[#89968f]">Tarifas &amp; P0</div>
            <div className="mt-1 font-mono text-[13px] font-semibold text-[#56615b] dark:text-[#93a098]">
              R$ •••,••
            </div>
          </div>
          <div className="rounded-xl border border-[#e3e8e5] dark:border-[#1f2623] bg-white dark:bg-[#121715] p-3">
            <div className="text-[11px] text-[#68736d] dark:text-[#89968f]">Gatilhos &amp; Peso</div>
            <div className="mt-1 font-mono text-[13px] font-semibold text-[#56615b] dark:text-[#93a098]">
              ••,••% (Travado)
            </div>
          </div>
          <div className="rounded-xl border border-[#e3e8e5] dark:border-[#1f2623] bg-white dark:bg-[#121715] p-3">
            <div className="text-[11px] text-[#68736d] dark:text-[#89968f]">Exportação Excel</div>
            <div className="mt-1 font-mono text-[13px] font-semibold text-[#c4242a] dark:text-[#f05252]">
              Bloqueada
            </div>
          </div>
        </div>

        {onGoToAnp && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToAnp}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#167a45] hover:bg-[#13683b] text-white text-[13px] font-medium transition-colors cursor-pointer"
            >
              <TrendingUp className="w-4 h-4" />
              <span>Consultar Série Histórica ANP</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
