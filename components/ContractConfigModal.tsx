'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  FileText,
  DollarSign,
  Percent,
  Sliders,
  Save,
  RotateCcw,
  Sparkles,
  MapPin,
  Calendar,
  Layers,
  Fuel,
  Info,
  CheckCircle,
  Database,
} from 'lucide-react';
import { ContractConfig } from '@/lib/types';
import { ENTERPRISE_CONTRACTS } from '@/lib/contractsData';

interface ContractConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: ContractConfig;
  onSaveContract: (updatedContract: ContractConfig) => void;
  onResetToDefault: () => void;
  onLiveUpdate?: (updatedContract: ContractConfig) => void;
}

export function ContractConfigModal({
  isOpen,
  onClose,
  contract,
  onSaveContract,
  onResetToDefault,
  onLiveUpdate,
}: ContractConfigModalProps) {
  const [formData, setFormData] = useState<ContractConfig>(contract);
  const initialSnapshotRef = React.useRef<ContractConfig>(contract);
  const [activeTab, setActiveTab] = useState<'geral' | 'tarifas' | 'gatilho'>('geral');
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Synchronize state when modal opens or contract changes
  useEffect(() => {
    if (isOpen) {
      setFormData(contract);
      initialSnapshotRef.current = contract;
      setSavedSuccess(false);
    }
  }, [isOpen, contract]);

  if (!isOpen) return null;

  const updateFormData = (updater: (prev: ContractConfig) => ContractConfig) => {
    setFormData((prev) => {
      const next = updater(prev);
      if (onLiveUpdate) {
        onLiveUpdate(next);
      }
      return next;
    });
  };

  const handleCancel = () => {
    if (onLiveUpdate && initialSnapshotRef.current) {
      onLiveUpdate(initialSnapshotRef.current);
    }
    onClose();
  };

  const handleResetToDefaultClick = () => {
    const defaultMatched =
      ENTERPRISE_CONTRACTS.find(
        (c) =>
          (c.id && formData.id && c.id === formData.id) ||
          (c.contractNumber && formData.contractNumber && c.contractNumber === formData.contractNumber) ||
          c.client === formData.client
      ) || ENTERPRISE_CONTRACTS[0];
    setFormData(defaultMatched);
    initialSnapshotRef.current = defaultMatched;
    onResetToDefault();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    initialSnapshotRef.current = formData;
    onSaveContract(formData);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 600);
  };

  // Live preview calculations for the modal
  const simulatedDeltaGross =
    formData.baseP0 > 0
      ? ((formData.currentP1 - formData.baseP0) / formData.baseP0) * 100
      : 0;
  const isTriggerActive = simulatedDeltaGross >= formData.triggerThreshold * 100;
  const simulatedWeighted = simulatedDeltaGross * formData.dieselWeight;
  const simulatedMultiplier =
    1 + (simulatedWeighted / 100 + formData.additionalComponents);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in-0 duration-200">
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-2xl shadow-2xl overflow-hidden transition-all"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-contract-title"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#283548] flex items-center justify-between bg-slate-50 dark:bg-[#0f141c]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600/15 dark:bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="modal-contract-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"
              >
                <span>Painel de Parâmetros Contratuais & Gatilho</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md uppercase font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <Database className="w-3 h-3" />
                  Salvo no Navegador
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Defina os parâmetros de empresa, tarifas contratuais, bases e limiares de gatilho.
              </p>
            </div>
          </div>

          <button
            onClick={handleCancel}
            type="button"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-[#1a2332] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation - Scrollable on mobile */}
        <div className="flex border-b border-slate-200 dark:border-[#283548] bg-slate-100/60 dark:bg-[#0c1017] px-3 sm:px-6 gap-1 sm:gap-2 pt-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('geral')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'geral'
                ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 border-emerald-500 shadow-xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>1. Empresa & Contrato</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('tarifas')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'tarifas'
                ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 border-emerald-500 shadow-xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>2. Tarifas Vigentes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('gatilho')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'gatilho'
                ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 border-emerald-500 shadow-xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
            <span>3. Gatilho & Fórmulas</span>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* TAB 1: EMPRESA E CONTRATO */}
          {activeTab === 'geral' && (
            <div className="space-y-4 animate-in fade-in-50 duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Nome do Cliente */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                    Razão Social / Cliente
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.client}
                    onChange={(e) => updateFormData((prev) => ({ ...prev, client: e.target.value }))}
                    placeholder="Ex: Eldorado Brasil Celulose"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500">Nome da contratante exibido nos dossiês e memórias.</p>
                </div>

                {/* Número do Contrato */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-emerald-500" />
                    Código / Número do Contrato
                  </label>
                  <input
                    type="text"
                    value={formData.contractNumber}
                    onChange={(e) =>
                      updateFormData((prev) => ({ ...prev, contractNumber: e.target.value }))
                    }
                    placeholder="Ex: CT-2023/0488-REV4 (opcional)"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500">Código oficial de registro jurídico do contrato (deixe em branco se não houver).</p>
                </div>

                {/* Localização / Praça */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                    Praça Operacional / UF
                  </label>
                  <input
                    type="text"
                    value={formData.location}
                    onChange={(e) => updateFormData((prev) => ({ ...prev, location: e.target.value }))}
                    placeholder="Ex: Três Lagoas / MS"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                {/* Segmento / Operação */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-emerald-500" />
                    Segmento / Escopo Operacional
                  </label>
                  <input
                    type="text"
                    value={formData.segment || ''}
                    onChange={(e) => updateFormData((prev) => ({ ...prev, segment: e.target.value }))}
                    placeholder="Ex: Celulose & Transporte Pesado de Máquinas"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                {/* Status Contratual */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Status Operacional
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) =>
                      updateFormData((prev) => ({
                        ...prev,
                        status: e.target.value as ContractConfig['status'],
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="Ativo & Operacional">Ativo & Operacional</option>
                    <option value="Em Revisão">Em Revisão</option>
                    <option value="Homologado">Homologado</option>
                  </select>
                </div>

                {/* Fonte ANP de Referência */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Fuel className="w-3.5 h-3.5 text-emerald-500" />
                    Fonte Oficial ANP de Levantamento
                  </label>
                  <input
                    type="text"
                    value={formData.anpSource}
                    onChange={(e) => updateFormData((prev) => ({ ...prev, anpSource: e.target.value }))}
                    placeholder="Ex: ANP MS (Mato Grosso do Sul)"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0c1017] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TARIFAS VIGENTES (R$/KM) */}
          {activeTab === 'tarifas' && (
            <div className="space-y-4 animate-in fade-in-50 duration-150">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548] text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  As tarifas abaixo são as bases acordadas no início do ciclo contratual ($R_0$).
                  Ao disparar gatilho, elas são multiplicadas pelo fator homologado.
                </span>
              </div>

              {/* CARD TARIFA PRANCHA */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <span>Tarifa 1: Transporte Prancha</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-[#1a2332] text-slate-700 dark:text-slate-300">
                    ID: prancha
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Nome Comercial
                    </label>
                    <input
                      type="text"
                      value={formData.tariffs.prancha.name}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          tariffs: {
                            ...prev.tariffs,
                            prancha: { ...prev.tariffs.prancha, name: e.target.value },
                          },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tarifa Base Atual (R$/km)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                        R$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={formData.tariffs.prancha.baseRate}
                        onChange={(e) =>
                          updateFormData((prev) => ({
                            ...prev,
                            tariffs: {
                              ...prev.tariffs,
                              prancha: {
                                ...prev.tariffs.prancha,
                                baseRate: parseFloat(e.target.value) || 0,
                              },
                            },
                          }))
                        }
                        className="w-full pl-8 pr-3 py-1.5 text-xs font-mono font-bold bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-emerald-600 dark:text-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Descrição / Aplicação
                    </label>
                    <input
                      type="text"
                      value={formData.tariffs.prancha.description}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          tariffs: {
                            ...prev.tariffs,
                            prancha: {
                              ...prev.tariffs.prancha,
                              description: e.target.value,
                            },
                          },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-500 flex items-center justify-between pt-1">
                  <span>Simulação com fator atual ({simulatedMultiplier.toFixed(4)}):</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    R$ {(formData.tariffs.prancha.baseRate * simulatedMultiplier).toFixed(2)}/km (+R${' '}
                    {(
                      formData.tariffs.prancha.baseRate * simulatedMultiplier -
                      formData.tariffs.prancha.baseRate
                    ).toFixed(2)}
                    )
                  </span>
                </div>
              </div>

              {/* CARD TARIFA PLATAFORMA */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                    <span>Tarifa 2: Transporte Plataforma</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-[#1a2332] text-slate-700 dark:text-slate-300">
                    ID: plataforma
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Nome Comercial
                    </label>
                    <input
                      type="text"
                      value={formData.tariffs.plataforma.name}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          tariffs: {
                            ...prev.tariffs,
                            plataforma: {
                              ...prev.tariffs.plataforma,
                              name: e.target.value,
                            },
                          },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tarifa Base Atual (R$/km)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                        R$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={formData.tariffs.plataforma.baseRate}
                        onChange={(e) =>
                          updateFormData((prev) => ({
                            ...prev,
                            tariffs: {
                              ...prev.tariffs,
                              plataforma: {
                                ...prev.tariffs.plataforma,
                                baseRate: parseFloat(e.target.value) || 0,
                              },
                            },
                          }))
                        }
                        className="w-full pl-8 pr-3 py-1.5 text-xs font-mono font-bold bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-emerald-600 dark:text-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Descrição / Aplicação
                    </label>
                    <input
                      type="text"
                      value={formData.tariffs.plataforma.description}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          tariffs: {
                            ...prev.tariffs,
                            plataforma: {
                              ...prev.tariffs.plataforma,
                              description: e.target.value,
                            },
                          },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-500 flex items-center justify-between pt-1">
                  <span>Simulação com fator atual ({simulatedMultiplier.toFixed(4)}):</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    R$ {(formData.tariffs.plataforma.baseRate * simulatedMultiplier).toFixed(2)}/km (+R${' '}
                    {(
                      formData.tariffs.plataforma.baseRate * simulatedMultiplier -
                      formData.tariffs.plataforma.baseRate
                    ).toFixed(2)}
                    )
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: REGRA DE GATILHO & PREÇOS DE DIESEL */}
          {activeTab === 'gatilho' && (
            <div className="space-y-4 animate-in fade-in-50 duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Preço Base Vigente P0 */}
                <div className="space-y-1.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548]">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>Preço Base Vigente (P0)</span>
                    <span className="text-[10px] font-mono text-slate-500">R$/Litro</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={formData.baseP0}
                    onChange={(e) =>
                      updateFormData((prev) => ({ ...prev, baseP0: parseFloat(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono font-bold bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-slate-900 dark:text-white"
                  />
                  <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
                    <Calendar className="w-3 h-3" />
                    <span>Data Base:</span>
                    <input
                      type="text"
                      value={formData.baseDate}
                      onChange={(e) => updateFormData((prev) => ({ ...prev, baseDate: e.target.value }))}
                      placeholder="DD/MM/AAAA"
                      className="px-2 py-0.5 text-[11px] bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded text-slate-700 dark:text-slate-300 w-24 font-mono"
                    />
                  </div>
                </div>

                {/* Preço Apurado Atual P1 */}
                <div className="space-y-1.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548]">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>Preço Apurado Atual (P1)</span>
                    <span className="text-[10px] font-mono text-emerald-500">ANP Vigente</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={formData.currentP1}
                    onChange={(e) =>
                      updateFormData((prev) => ({ ...prev, currentP1: parseFloat(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono font-bold bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded-lg text-emerald-600 dark:text-emerald-400"
                  />
                  <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
                    <Calendar className="w-3 h-3" />
                    <span>Data Apuração:</span>
                    <input
                      type="text"
                      value={formData.currentDate}
                      onChange={(e) => updateFormData((prev) => ({ ...prev, currentDate: e.target.value }))}
                      placeholder="DD/MM/AAAA"
                      className="px-2 py-0.5 text-[11px] bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded text-slate-700 dark:text-slate-300 w-24 font-mono"
                    />
                  </div>
                </div>

                {/* Limiar de Gatilho (%) */}
                <div className="space-y-1.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Limiar de Disparo do Gatilho
                    </label>
                    <span className="text-xs font-mono font-bold text-red-600 dark:text-red-400">
                      {(formData.triggerThreshold * 100).toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      type="range"
                      min="0.03"
                      max="0.15"
                      step="0.005"
                      value={formData.triggerThreshold}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          triggerThreshold: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full accent-red-500 cursor-pointer"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="3"
                      max="20"
                      value={(formData.triggerThreshold * 100).toFixed(1)}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          triggerThreshold: (parseFloat(e.target.value) || 0) / 100,
                        }))
                      }
                      className="w-16 px-2 py-1 text-xs font-mono text-center bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded text-slate-900 dark:text-white"
                    />
                    <span className="text-xs font-mono text-slate-500">%</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Variação bruta mínima ($\Delta D$) necessária para acionar a repactuação extraordinária.
                  </p>
                </div>

                {/* Peso do Diesel na Frota (W_diesel) */}
                <div className="space-y-1.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Peso do Combustível na Frota ($W_{'{diesel}'}$)
                    </label>
                    <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                      {(formData.dieselWeight * 100).toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      type="range"
                      min="0.2"
                      max="0.6"
                      step="0.001"
                      value={formData.dieselWeight}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          dieselWeight: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="10"
                      max="80"
                      value={(formData.dieselWeight * 100).toFixed(2)}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          dieselWeight: (parseFloat(e.target.value) || 0) / 100,
                        }))
                      }
                      className="w-16 px-2 py-1 text-xs font-mono text-center bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded text-slate-900 dark:text-white"
                    />
                    <span className="text-xs font-mono text-slate-500">%</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Fração da planilha de custos que responde pelo consumo de combustível.
                  </p>
                </div>

                {/* Componentes Adicionais (Pneus, Lubrificantes, etc.) */}
                <div className="sm:col-span-2 space-y-1.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0c1017] border border-slate-200 dark:border-[#283548]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Componentes Adicionais Acordados (Insumos/Aditivos)
                    </label>
                    <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">
                      +{(formData.additionalComponents * 100).toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      type="range"
                      min="0"
                      max="0.03"
                      step="0.0005"
                      value={formData.additionalComponents}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          additionalComponents: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full accent-slate-500 cursor-pointer"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="5"
                      value={(formData.additionalComponents * 100).toFixed(2)}
                      onChange={(e) =>
                        updateFormData((prev) => ({
                          ...prev,
                          additionalComponents: (parseFloat(e.target.value) || 0) / 100,
                        }))
                      }
                      className="w-16 px-2 py-1 text-xs font-mono text-center bg-white dark:bg-[#131923] border border-slate-300 dark:border-[#283548] rounded text-slate-900 dark:text-white"
                    />
                    <span className="text-xs font-mono text-slate-500">%</span>
                  </div>
                </div>
              </div>

              {/* Status Preview Card */}
              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                  isTriggerActive
                    ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <div>
                  <span className="font-bold">Resultado do Gatilho com Parâmetros Acima:</span>
                  <div className="font-mono text-xs mt-0.5">
                    Variação Bruta: <strong>{simulatedDeltaGross.toFixed(2)}%</strong> (Limiar:{' '}
                    {(formData.triggerThreshold * 100).toFixed(2)}%) · Fator Multiplicador:{' '}
                    <strong>{simulatedMultiplier.toFixed(4)}</strong>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded text-xs font-bold font-mono uppercase border ${
                    isTriggerActive
                      ? 'bg-red-500 text-white border-red-600'
                      : 'bg-emerald-500 text-white border-emerald-600'
                  }`}
                >
                  {isTriggerActive ? 'Gatilho Disparado' : 'Conforme'}
                </span>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#283548] flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResetToDefaultClick}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Padrão do Contrato Atual</span>
            </button>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCancel}
                className="flex-1 sm:flex-none px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a2332] rounded-lg transition-colors border border-slate-300 dark:border-[#283548] cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="flex-1 sm:flex-none px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all glow-green shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                {savedSuccess ? (
                  <>
                    <CheckCircle className="w-4 h-4 text-white" />
                    <span>Parâmetros Salvos!</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Aplicar & Recalcular Painel</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
