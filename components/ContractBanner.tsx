'use client';

import React from 'react';
import { AlertTriangle, CheckCircle, Shield, Sliders, Calendar, Clock, Layers, MapPin } from 'lucide-react';
import { ContractConfig, ScenarioResult, AnpScope } from '@/lib/types';
import { formatDateBR } from '@/lib/anpUtils';
import { AnpScopeSwitcher } from './AnpScopeSwitcher';

interface ContractBannerProps {
  config: ContractConfig;
  scenario: ScenarioResult;
  onOpenSettings?: () => void;
  anpScope?: AnpScope;
  onSelectAnpScope?: (scope: AnpScope) => void;
  priceMS?: number;
  priceTresLagoas?: number;
}

export function ContractBanner({
  config,
  scenario,
  onOpenSettings,
  anpScope,
  onSelectAnpScope,
  priceMS,
  priceTresLagoas,
}: ContractBannerProps) {
  const deltaGrossPct = scenario.deltaGross * 100;
  const thresholdPct = config.triggerThreshold * 100;
  const marginExceeded = deltaGrossPct - thresholdPct;
  const isConcluded = config.status === 'Encerrado / Fase Concluída';
  const isSimulating = Math.abs(scenario.p1 - config.currentP1) > 0.01;
  const officialDeltaGrossPct =
    config.baseP0 > 0 ? ((config.currentP1 - config.baseP0) / config.baseP0) * 100 : 0;

  return (
    <section className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 sm:p-6 shadow-sm relative overflow-hidden transition-colors">
      <div className="absolute -right-16 -top-16 w-64 h-64 bg-emerald-500/5 dark:bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
        {/* Client & Contract Details */}
        <div className="space-y-4 flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="px-2.5 py-1 rounded bg-slate-100 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
              {config.contractNumber ? `CONTRATO #${config.contractNumber}` : 'CONTRATO S/N'}
            </span>

            {config.phaseName && (
              <span className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-xs font-mono font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {config.phaseName}
              </span>
            )}

            <span className="px-2.5 py-1 rounded bg-slate-100 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] text-xs font-mono text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-500" />
              <span>
                Vigência: <strong>{formatDateBR(config.startDate)}</strong> até{' '}
                <strong>{config.endDate ? formatDateBR(config.endDate) : 'Vigente'}</strong>
              </span>
            </span>

            <span
              className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border flex items-center gap-1.5 ${
                isConcluded
                  ? 'bg-slate-200 dark:bg-[#1c2432] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Status: {config.status}
            </span>

            <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
              {config.client} · {config.location || 'Brasil'}
            </span>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5 transition-all cursor-pointer ml-auto sm:ml-0"
                title="Configurar Empresa, Tarifas e Parâmetros de Gatilho"
              >
                <Sliders className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>Definir Parâmetros</span>
              </button>
            )}
          </div>

          {/* Seletor Geográfico de Praça ANP */}
          {anpScope && onSelectAnpScope && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1 pb-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Praça de Referência ANP:</span>
              </span>
              <AnpScopeSwitcher
                currentScope={anpScope}
                onSelectScope={onSelectAnpScope}
                priceMS={priceMS}
                priceTresLagoas={priceTresLagoas}
              />
            </div>
          )}

          {/* Grid de Métricas do Contrato / Fase */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4 pt-1">
            <div className="p-2 sm:p-2.5 rounded-lg bg-slate-50/70 dark:bg-transparent">
              <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 tracking-wider truncate">
                Preço Base (P0)
              </div>
              <div className="font-mono-tabular text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                R$ {config.baseP0.toFixed(2)}{' '}
                <span className="text-[10px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">/L</span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Base: {config.baseDate}
              </div>
            </div>

            <div className="p-2 sm:p-2.5 rounded-lg bg-slate-50/70 dark:bg-transparent">
              <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 tracking-wider truncate flex items-center justify-between">
                <span>{isSimulating ? 'Preço no Simulador (P1)' : 'Preço Atual (P1)'}</span>
                {isSimulating && (
                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                    Simulação
                  </span>
                )}
              </div>
              <div className="font-mono-tabular text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                R$ {scenario.p1.toFixed(2)}{' '}
                <span className="text-[10px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">/L</span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {isSimulating
                  ? `Oficial: R$ ${config.currentP1.toFixed(2)}/L (${config.currentDate})`
                  : `${config.anpSource} (${config.currentDate})`}
              </div>
            </div>

            <div className="p-2 sm:p-2.5 rounded-lg bg-slate-50/70 dark:bg-transparent">
              <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 tracking-wider truncate">
                Tarifa Prancha (R$/km)
              </div>
              <div className="font-mono-tabular text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                R$ {config.tariffs?.prancha?.baseRate?.toFixed(2) ?? '0.00'}{' '}
                <span className="text-[10px] sm:text-xs font-normal text-slate-500">
                  (→ R$ {scenario.ratePrancha.toFixed(2)})
                </span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Dif: +R$ {scenario.diffPrancha.toFixed(2)}/km
              </div>
            </div>

            <div className="p-2 sm:p-2.5 rounded-lg bg-slate-50/70 dark:bg-transparent">
              <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 tracking-wider truncate">
                Tarifa Plataforma (R$/km)
              </div>
              <div className="font-mono-tabular text-lg sm:text-xl font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                R$ {config.tariffs?.plataforma?.baseRate?.toFixed(2) ?? '0.00'}{' '}
                <span className="text-[10px] sm:text-xs font-normal text-slate-500">
                  (→ R$ {scenario.ratePlataforma.toFixed(2)})
                </span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Dif: +R$ {scenario.diffPlataforma.toFixed(2)}/km
              </div>
            </div>
          </div>
        </div>

        {/* Trigger Status Summary Box */}
        <div
          className={`border rounded-xl p-4 min-w-[280px] lg:max-w-xs flex flex-col justify-between transition-all ${
            scenario.isTrigger
              ? 'bg-red-50/70 dark:bg-[#1c2432] border-red-300 dark:border-red-500/40 shadow-sm'
              : 'bg-emerald-50/70 dark:bg-[#1c2432] border-emerald-300 dark:border-emerald-500/40 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-medium flex items-center gap-1.5 text-slate-800 dark:text-slate-300">
              {scenario.isTrigger ? (
                <AlertTriangle className="w-4 h-4 text-red-500 dark:text-red-400" />
              ) : (
                <CheckCircle className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              )}
              {isSimulating ? 'Gatilho Simulado' : 'Condição de Gatilho'}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                scenario.isTrigger
                  ? 'bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/40'
                  : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
              }`}
            >
              {scenario.isTrigger ? 'ATINGIDO' : 'EM CONFORMIDADE'}
            </span>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">{isSimulating ? 'Variação Simulada:' : 'Variação Bruta:'}</span>
              <span
                className={`font-mono-tabular font-bold text-sm ${
                  scenario.isTrigger
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {deltaGrossPct >= 0 ? '+' : ''}
                {deltaGrossPct.toFixed(4)}%
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">Limiar Contratual:</span>
              <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                {thresholdPct.toFixed(4)}%
              </span>
            </div>
            {isSimulating && (
              <div className="flex justify-between items-center text-[10.5px] text-slate-500 dark:text-slate-400 pt-0.5">
                <span>Oficial ANP ({config.currentDate}):</span>
                <span className="font-mono-tabular font-semibold">
                  {officialDeltaGrossPct >= 0 ? '+' : ''}{officialDeltaGrossPct.toFixed(2)}%
                </span>
              </div>
            )}
            <div className="w-full bg-slate-200 dark:bg-[#131923] h-2 rounded-full overflow-hidden mt-1">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  scenario.isTrigger ? 'bg-red-500' : 'bg-emerald-500'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(10, (deltaGrossPct / thresholdPct) * 50))}%`,
                }}
              ></div>
            </div>
            <div className="text-[10px] text-slate-600 dark:text-slate-400 text-right pt-0.5">
              {marginExceeded >= 0 ? (
                <>
                  Margem excedida em{' '}
                  <span className="text-red-600 dark:text-red-400 font-mono font-bold">
                    +{marginExceeded.toFixed(2)} p.p.
                  </span>
                </>
              ) : (
                <>
                  Margem restante de{' '}
                  <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                    {Math.abs(marginExceeded).toFixed(2)} p.p.
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
