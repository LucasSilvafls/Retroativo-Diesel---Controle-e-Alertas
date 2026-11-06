'use client';

import React from 'react';
import Image from 'next/image';
import { Sun, Moon, RefreshCw } from 'lucide-react';
import { ContractConfig } from '@/lib/types';

interface HeaderProps {
  config: ContractConfig;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onRefreshAnp: () => void;
  isRefreshingAnp: boolean;
  onOpenHistory?: () => void;
  onOpenAnpTracker?: () => void;
}

export function Header({
  config,
  theme,
  onToggleTheme,
  onRefreshAnp,
  isRefreshingAnp,
  onOpenAnpTracker,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-700/60 dark:border-[#283548] bg-white/95 dark:bg-[#0c1017]/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3 transition-colors duration-200">
      <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-3 py-0.5">
          <div className="flex items-center transition-transform hover:scale-[1.01]">
            <Image
              src="/casagrande-dark.png"
              alt="Casagrande Locações e Transportes"
              width={180}
              height={44}
              className="h-8 sm:h-9 w-auto object-contain hidden dark:block"
              priority
            />
            <Image
              src="/casagrande-light.png"
              alt="Casagrande Locações e Transportes"
              width={180}
              height={44}
              className="h-8 sm:h-9 w-auto object-contain block dark:hidden"
              priority
            />
          </div>
          <div className="hidden xl:flex flex-col border-l border-slate-300 dark:border-[#283548] pl-3 leading-tight">
            <span className="text-[10px] font-bold tracking-wider text-slate-700 dark:text-slate-300 uppercase font-mono">
              Unidade CCO
            </span>
            <span className="text-[9px] text-slate-500 dark:text-slate-400 font-mono">
              Reajuste Paramétrico
            </span>
          </div>
        </div>

        {/* Telemetry Readouts & Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* ANP Live Bot Ticker (compact on mobile, expanded on md+) */}
          <div
            onClick={onOpenAnpTracker}
            className="flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#131923] border border-slate-300 dark:border-[#283548] text-[11px] sm:text-xs shadow-xs hover:border-emerald-500/50 transition-colors cursor-pointer group"
            title="Clique para abrir o Histórico ANP e Gráficos de Gatilho"
          >
            <div className="w-2 h-2 rounded-full bg-emerald-500 pulse-live shrink-0"></div>
            <span className="hidden sm:inline text-slate-500 dark:text-slate-400 font-medium group-hover:text-emerald-500 transition-colors">
              Bot ANP S-10 (2026):
            </span>
            <span className="sm:hidden text-slate-500 dark:text-slate-400 font-medium">
              ANP:
            </span>
            <span className="font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              R$ {config.currentP1.toFixed(2)}/L
            </span>
            <span className="hidden lg:inline text-[10px] text-slate-400 dark:text-slate-500 border-l border-slate-300 dark:border-slate-700 pl-2">
              MS ({config.currentDate})
            </span>
          </div>

          {/* Sincronizar ANP Oficial Button */}
          <button
            onClick={onRefreshAnp}
            disabled={isRefreshingAnp}
            title="Sincronizar com portal oficial da ANP agora"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshingAnp ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">
              {isRefreshingAnp ? 'Sincronizando...' : 'Sincronizar ANP'}
            </span>
          </button>

          {/* Theme Toggle */}
          <button
            id="themeToggleBtn"
            onClick={onToggleTheme}
            className="p-2 rounded-lg bg-slate-100 dark:bg-[#131923] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-300 hover:text-black dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 transition-all text-xs flex items-center justify-center shadow-sm"
            title="Alternar entre CCO Obsidian e Executive Clean"
          >
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 text-emerald-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
          </button>

          {/* User Profile Pill */}
          <div className="flex items-center gap-2.5 pl-3 border-l border-slate-300 dark:border-[#283548]">
            <div className="w-8 h-8 rounded-full bg-emerald-600/15 dark:bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-xs font-bold text-emerald-600 dark:text-emerald-400 shadow-inner">
              GC
            </div>
            <div className="hidden sm:block text-left">
              <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                Gestão Contratual
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight font-mono">
                OPERADOR CCO
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
