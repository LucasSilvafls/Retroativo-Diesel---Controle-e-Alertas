'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Building2,
  ChevronDown,
  Check,
  Search,
  MapPin,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { ContractConfig } from '@/lib/types';

interface ClientContractSwitcherProps {
  contracts: ContractConfig[];
  currentContract: ContractConfig;
  onSelectContract: (contract: ContractConfig) => void;
  onOpenSettings?: () => void;
}

export function ClientContractSwitcher({
  contracts,
  currentContract,
  onSelectContract,
  onOpenSettings,
}: ClientContractSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredContracts = contracts.filter((c) => {
    const q = searchQuery.toLowerCase();
    return (
      (c.client && c.client.toLowerCase().includes(q)) ||
      (c.shortName && c.shortName.toLowerCase().includes(q)) ||
      (c.contractNumber && c.contractNumber.toLowerCase().includes(q)) ||
      (c.location && c.location.toLowerCase().includes(q)) ||
      (c.segment && c.segment.toLowerCase().includes(q))
    );
  });

  return (
    <div className="relative inline-block" ref={popoverRef}>
      {/* Interactive Trigger embedded naturally into the Breadcrumb */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-bold tracking-wider uppercase transition-all cursor-pointer ${
          isOpen
            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 ring-2 ring-emerald-500/40 shadow-xs'
            : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 border border-emerald-500/30'
        }`}
        title="Clique para alternar o Contrato / Empresa ativa"
      >
        <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="underline decoration-dotted underline-offset-2">
          {currentContract.client}
        </span>
        <ChevronDown
          className={`w-3 h-3 text-emerald-600 dark:text-emerald-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : 'group-hover:translate-y-0.5'
          }`}
        />
      </button>

      {/* Popover / Executive Combobox */}
      {isOpen && (
        <div className="absolute left-0 top-full mt-2 w-[340px] sm:w-[420px] max-w-[90vw] z-50 rounded-xl bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] shadow-2xl p-2.5 animate-in fade-in-0 zoom-in-95 duration-150">
          {/* Header & Quick stats */}
          <div className="px-2 pt-1 pb-2 border-b border-slate-100 dark:border-[#1f2937]">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5 uppercase tracking-wider font-mono">
                <Sparkles className="w-3 h-3 text-emerald-500" />
                Alternar Contrato de Cliente
              </span>
              <span className="font-mono text-[10px] bg-slate-100 dark:bg-[#1c2432] px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300">
                {contracts.length} Contratos Ativos
              </span>
            </div>

            {/* Quick search input */}
            <div className="relative mt-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                placeholder="Buscar por empresa, contrato, cidade..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* List of Contracts */}
          <div className="max-h-[320px] overflow-y-auto mt-1.5 space-y-1 pr-1 custom-scrollbar">
            {filteredContracts.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum contrato encontrado para &quot;{searchQuery}&quot;.
              </div>
            ) : (
              filteredContracts.map((ct, idx) => {
                const isSelected =
                  (ct.id && currentContract.id && ct.id === currentContract.id) ||
                  (ct.contractNumber &&
                    currentContract.contractNumber &&
                    ct.contractNumber === currentContract.contractNumber) ||
                  (ct.client && ct.client === currentContract.client);

                // Quick trigger status calculation for preview
                const deltaPct =
                  ct.baseP0 > 0 ? ((ct.currentP1 - ct.baseP0) / ct.baseP0) * 100 : 0;
                const isTrigger = deltaPct >= ct.triggerThreshold * 100;

                return (
                  <button
                    key={ct.id || ct.contractNumber || `${ct.client}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectContract(ct);
                      setIsOpen(false);
                      setSearchQuery('');
                    }}
                    className={`w-full text-left p-2.5 rounded-lg text-xs transition-all flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-500/40'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1a2332] border border-transparent'
                    }`}
                  >
                    {/* Active checkmark or building icon */}
                    <div
                      className={`p-2 rounded-md shrink-0 mt-0.5 ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-[#1c2432] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {isSelected ? (
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      ) : (
                        <Building2 className="w-3.5 h-3.5" />
                      )}
                    </div>

                    {/* Contract Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {ct.client}
                        </span>
                        {/* Status trigger badge */}
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.2 rounded shrink-0 font-semibold border ${
                            isTrigger
                              ? 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          }`}
                        >
                          Δ {deltaPct >= 0 ? '+' : ''}
                          {deltaPct.toFixed(1)}%
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="flex items-center gap-1 font-mono text-[10px]">
                          <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                          {ct.contractNumber ? (
                            ct.contractNumber
                          ) : (
                            <span className="italic text-slate-400 font-sans">Sem contrato</span>
                          )}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                          {ct.location || 'Brasil'}
                        </span>
                      </div>

                      {/* Financial baseline metrics */}
                      <div className="mt-1.5 flex items-center gap-3 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        <span>
                          Base P0:{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            R$ {ct.baseP0.toFixed(2)}
                          </strong>
                        </span>
                        <span>
                          Peso Diesel:{' '}
                          <strong className="text-amber-600 dark:text-amber-400">
                            {(ct.dieselWeight * 100).toFixed(1)}%
                          </strong>
                        </span>
                        <span>
                          Prancha:{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            R${' '}
                            {ct.tariffs?.prancha?.baseRate != null
                              ? ct.tariffs.prancha.baseRate.toFixed(2)
                              : '0.00'}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Quick Footer with Edit / Configure Button */}
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-[#1f2937] text-[10px] text-slate-400 dark:text-slate-500 flex items-center justify-between px-1">
            {onOpenSettings ? (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenSettings();
                }}
                className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>⚙️ Definir Parâmetros & Tarifas</span>
              </button>
            ) : (
              <span>Selecione a empresa para recalcular</span>
            )}
            <span className="font-mono">ESC para fechar</span>
          </div>
        </div>
      )}
    </div>
  );
}
