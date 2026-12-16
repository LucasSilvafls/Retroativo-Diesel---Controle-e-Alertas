'use client';

import React from 'react';
import Image from 'next/image';
import { ContractConfig, ScenarioResult, RetroactiveSimulation } from '@/lib/types';
import { formatDateBR, formatThresholdPct } from '@/lib/anpUtils';

interface PrintDossierProps {
  config: ContractConfig;
  scenario: ScenarioResult;
  retroEntries: RetroactiveSimulation[];
}

export function PrintDossier({ config, scenario, retroEntries }: PrintDossierProps) {
  const totalKmPrancha = retroEntries.reduce((acc, curr) => acc + curr.kmPrancha, 0);
  const totalKmPlataforma = retroEntries.reduce((acc, curr) => acc + curr.kmPlataforma, 0);
  const retroPrancha = totalKmPrancha * scenario.diffPrancha;
  const retroPlataforma = totalKmPlataforma * scenario.diffPlataforma;
  const totalRetro = retroPrancha + retroPlataforma;
  const thresholdPct = config.triggerThreshold * 100;
  const thresholdLabel = formatThresholdPct(thresholdPct);

  return (
    <div className="hidden print:block print-only text-black bg-white p-8 space-y-6 max-w-4xl mx-auto font-sans">
      {/* Header */}
      <div className="border-b-2 border-black pb-4 flex items-center justify-between">
        <div>
          <Image
            src="/casagrande-light.png"
            alt="Casagrande"
            width={180}
            height={45}
            className="h-10 w-auto object-contain"
            priority
          />
          <h1 className="text-xl font-bold mt-2">
            DOSSIÊ EXECUTIVO DE HOMOLOGAÇÃO DE REAJUSTE TARIFÁRIO
          </h1>
          <p className="text-xs text-gray-600 font-mono">
            Contrato #{config.contractNumber || 'S/N'}{config.phaseName ? ` · ${config.phaseName}` : ''} · Cliente: {config.client}
          </p>
          <p className="text-[11px] text-gray-500 font-mono mt-0.5">
            Vigência Contratual: {formatDateBR(config.startDate)} até {config.endDate ? formatDateBR(config.endDate) : 'Vigente'}
          </p>
        </div>
        <div className="text-right text-xs font-mono">
          <div>Emissão: {new Date().toLocaleDateString('pt-BR')}</div>
          <div>Fonte: {config.anpSource}</div>
          <div className={`font-bold text-sm ${scenario.isTrigger ? 'text-red-700' : 'text-green-800'}`}>
            {scenario.isTrigger
              ? `Gatilho Disparado (≥ ${thresholdLabel}%)`
              : `Dentro do Limiar (< ${thresholdLabel}%)`}
          </div>
        </div>
      </div>

      {/* Summary Box */}
      <div className="border border-gray-400 p-4 rounded text-xs space-y-2">
        <h2 className="font-bold text-sm uppercase">1. Parâmetros Contratuais & Variação ANP</h2>
        <div className="grid grid-cols-4 gap-4 pt-1 font-mono">
          <div>
            <span className="text-gray-500 block text-[10px]">Preço Base (P0)</span>
            <strong>R$ {config.baseP0.toFixed(2)}/L</strong>
            <div className="text-[10px] text-gray-500">{config.baseDate}</div>
          </div>
          <div>
            <span className="text-gray-500 block text-[10px]">Preço Apurado (P1)</span>
            <strong>R$ {config.currentP1.toFixed(2)}/L</strong>
            <div className="text-[10px] text-gray-500">{config.currentDate}</div>
          </div>
          <div>
            <span className="text-gray-500 block text-[10px]">Variação Bruta (ΔD)</span>
            <strong>
              {scenario.deltaGross >= 0 ? '+' : ''}
              {(scenario.deltaGross * 100).toFixed(4)}%
            </strong>
            <div className="text-[10px] text-gray-500">
              Limiar: {thresholdPct.toFixed(2).replace('.', ',')}%
            </div>
          </div>
          <div>
            <span className="text-gray-500 block text-[10px]">Reajuste Homologado</span>
            <strong className="text-sm">+{(scenario.deltaApproved * 100).toFixed(2)}%</strong>
            <div className="text-[10px] text-gray-500">Fator: {scenario.multiplier.toFixed(4)}</div>
          </div>
        </div>
      </div>

      {/* Tariffs Table */}
      <div className="border border-gray-400 p-4 rounded text-xs space-y-2">
        <h2 className="font-bold text-sm uppercase">2. Tabela de Tarifas Homologadas (R$/km)</h2>
        <table className="w-full text-left border-collapse border border-gray-300 mt-2 font-mono">
          <thead>
            <tr className="bg-gray-100 border-b border-gray-300 text-[10px]">
              <th className="p-2">Modalidade de Transporte</th>
              <th className="p-2">Tarifa Anterior (P0)</th>
              <th className="p-2">Fator Aplicado</th>
              <th className="p-2">Nova Tarifa Homologada</th>
              <th className="p-2">Diferencial (+R$/km)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-300">
            <tr>
              <td className="p-2 font-sans font-bold">{config.tariffs.prancha.name}</td>
              <td className="p-2">R$ {config.tariffs.prancha.baseRate.toFixed(2)} /km</td>
              <td className="p-2">{scenario.multiplier.toFixed(4)}</td>
              <td className="p-2 font-bold">R$ {scenario.ratePrancha.toFixed(2)} /km</td>
              <td className="p-2 font-bold">+R$ {scenario.diffPrancha.toFixed(2)} /km</td>
            </tr>
            <tr>
              <td className="p-2 font-sans font-bold">{config.tariffs.plataforma.name}</td>
              <td className="p-2">R$ {config.tariffs.plataforma.baseRate.toFixed(2)} /km</td>
              <td className="p-2">{scenario.multiplier.toFixed(4)}</td>
              <td className="p-2 font-bold">R$ {scenario.ratePlataforma.toFixed(2)} /km</td>
              <td className="p-2 font-bold">+R$ {scenario.diffPlataforma.toFixed(2)} /km</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Retroactive Reconciliation */}
      <div className="border border-gray-400 p-4 rounded text-xs space-y-2">
        <h2 className="font-bold text-sm uppercase">
          3. Demonstrativo Financeiro de Retroativo (Nota Fiscal Complementar)
        </h2>
        <table className="w-full text-left border-collapse border border-gray-300 mt-2 font-mono">
          <thead>
            <tr className="bg-gray-100 border-b border-gray-300 text-[10px]">
              <th className="p-2">Competência</th>
              <th className="p-2">KM Prancha</th>
              <th className="p-2">Retroativo Prancha (R$)</th>
              <th className="p-2">KM Plataforma</th>
              <th className="p-2">Retroativo Plataforma (R$)</th>
              <th className="p-2 text-right">Total Período (R$)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-300">
            {retroEntries.map((e, idx) => {
              const pVal = e.kmPrancha * scenario.diffPrancha;
              const platVal = e.kmPlataforma * scenario.diffPlataforma;
              return (
                <tr key={idx}>
                  <td className="p-2 font-sans font-bold">{e.periodMonth}</td>
                  <td className="p-2">{e.kmPrancha.toLocaleString('pt-BR')} km</td>
                  <td className="p-2">R$ {pVal.toFixed(2)}</td>
                  <td className="p-2">{e.kmPlataforma.toLocaleString('pt-BR')} km</td>
                  <td className="p-2">R$ {platVal.toFixed(2)}</td>
                  <td className="p-2 text-right font-bold">R$ {(pVal + platVal).toFixed(2)}</td>
                </tr>
              );
            })}
            <tr className="bg-gray-100 font-bold">
              <td className="p-2">TOTAL GERAL RETROATIVO</td>
              <td className="p-2">{totalKmPrancha.toLocaleString('pt-BR')} km</td>
              <td className="p-2">R$ {retroPrancha.toFixed(2)}</td>
              <td className="p-2">{totalKmPlataforma.toLocaleString('pt-BR')} km</td>
              <td className="p-2">R$ {retroPlataforma.toFixed(2)}</td>
              <td className="p-2 text-right text-sm">R$ {totalRetro.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Signature Lines */}
      <div className="pt-8 border-t border-gray-300 grid grid-cols-2 gap-8 text-xs text-center">
        <div>
          <div className="border-b border-black w-3/4 mx-auto mb-2"></div>
          <strong>CASAGRANDE LOCAÇÕES E TRANSPORTES LTDA.</strong>
          <div className="text-gray-600">Diretoria de Operações & Gestão Contratual</div>
        </div>
        <div>
          <div className="border-b border-black w-3/4 mx-auto mb-2"></div>
          <strong>{config.client.toUpperCase()}</strong>
          <div className="text-gray-600">Gerência de Suprimentos & Logística Florestal</div>
        </div>
      </div>
    </div>
  );
}
