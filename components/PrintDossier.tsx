'use client';

import { AnimatePresence, motion } from 'motion/react';
import { Printer, X } from 'lucide-react';
import {
  AnpScopeData,
  AuditRecord,
  Contract,
  TariffComputation,
  formatBrl,
  formatContractVigency,
  formatDec,
  formatPointMonthYear,
  formatSignedBrl,
  formatSignedPct,
  isContractVigenciaAtiva,
} from '@/lib/contracts-data';
import { BrandLogo } from './BrandLogo';

interface PrintDossierProps {
  isOpen: boolean;
  onClose: () => void;
  contract: Contract;
  anp: AnpScopeData;
  calc: TariffComputation;
  auditRecords: AuditRecord[];
}

function DossierSheetContent({
  contract,
  anp,
  calc,
  auditRecords,
}: Omit<PrintDossierProps, 'isOpen' | 'onClose'>) {
  const recentMonths = anp.list.slice(-6).reverse();

  return (
    <div className="bg-white text-[#111614] text-[12px] leading-[17px] tabular-nums-strict">
      {/* Document Header */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-[#111614]">
        <div>
          <BrandLogo className="h-[24px] w-auto" forceLight />
          <div className="mt-2 text-[11px] text-[#56615b]">
            Unidade CSG · Gestão Contratual e Acompanhamento Tarifário
          </div>
        </div>
        <div className="text-right">
          <div className="text-[14px] font-semibold tracking-[-0.01em]">
            Dossiê Executivo de Reajuste Tarifário
          </div>
          <div className="font-mono text-[11px] text-[#56615b] mt-0.5">
            {contract.code} · Coleta ANP {anp.collectionDate}
          </div>
          <div
            className={`mt-1 text-[11px] font-semibold ${
              calc.trig ? 'text-[#c4242a]' : 'text-[#167a45]'
            }`}
          >
            {calc.trig
              ? 'SITUAÇÃO: GATILHO CONTRATUAL ATINGIDO'
              : 'SITUAÇÃO: DENTRO DO LIMIAR CONTRATUAL'}
          </div>
        </div>
      </div>

      {/* Contract Identification */}
      <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 py-3.5 border-b border-[#e3e8e5] text-[11.5px]">
        <div className="flex justify-between gap-2">
          <span className="text-[#56615b]">Cliente</span>
          <span className="font-semibold">{contract.client}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#56615b]">Praça ANP de referência</span>
          <span className="font-medium">{anp.regionLabel}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#56615b]">Fase / Ciclo</span>
          <span className="font-medium">{contract.phase}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#56615b]">Vigência</span>
          <span>
            {formatContractVigency(contract)} ·{' '}
            <strong
              className={
                isContractVigenciaAtiva(contract)
                  ? 'text-[#167a45]'
                  : 'text-[#b45309]'
              }
            >
              {isContractVigenciaAtiva(contract)
                ? 'Em vigência'
                : 'Fora de vigência'}
            </strong>
          </span>
        </div>
      </div>

      {/* 4 Official KPIs Summary */}
      <div className="grid grid-cols-4 border border-[#d8dfdb] rounded-md my-4 divide-x divide-[#d8dfdb] print-avoid-break">
        <div className="p-3">
          <div className="text-[10.5px] text-[#56615b]">Preço Atual do Diesel (ANP)</div>
          <div className="text-[17px] font-semibold mt-1">{formatBrl(anp.p1)}/L</div>
          <div className="text-[10px] text-[#68736d] mt-0.5">
            Base: {formatBrl(contract.p0)}/L
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10.5px] text-[#56615b]">Variação do Diesel</div>
          <div
            className={`text-[17px] font-semibold mt-1 ${
              calc.trig ? 'text-[#c4242a]' : 'text-[#111614]'
            }`}
          >
            {formatSignedPct(calc.grossPct)}
          </div>
          <div className="text-[10px] text-[#68736d] mt-0.5">
            Gatilho ≥ {formatDec(calc.thPct, 1)}%
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10.5px] text-[#56615b]">Reajuste Previsto na Tarifa</div>
          <div className="text-[17px] font-semibold text-[#167a45] mt-1">
            {formatSignedPct(calc.netPct)}
          </div>
          <div className="text-[10px] text-[#68736d] mt-0.5">
            Fator ×{formatDec(calc.mult, 4)}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10.5px] text-[#56615b]">Nova Tarifa Prancha</div>
          <div className="text-[17px] font-semibold mt-1">{formatBrl(calc.rp)}/km</div>
          <div className="text-[10px] text-[#68736d] mt-0.5">
            Plat.: {formatBrl(calc.rl)}/km
          </div>
        </div>
      </div>

      {/* Formal Calculation Table */}
      <div className="mb-4 print-avoid-break">
        <h3 className="text-[12.5px] font-semibold mb-2">
          1. Demonstrativo formal de cálculo
        </h3>
        <table className="w-full border-collapse border-t border-b border-[#d8dfdb] text-[11.5px]">
          <thead>
            <tr className="border-b border-[#d8dfdb] bg-[#f6f8f7]">
              <th className="py-1.5 px-2 text-left font-medium text-[#56615b]">
                Etapa da cláusula
              </th>
              <th className="py-1.5 px-2 text-left font-medium text-[#56615b]">
                Critério / Origem
              </th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">
                Valor apurado
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eaeeec]">
            <tr>
              <td className="py-1.5 px-2">Preço-base do contrato (P0)</td>
              <td className="py-1.5 px-2 text-[#56615b]">Homologado em {contract.p0Date}</td>
              <td className="py-1.5 px-2 text-right font-mono">{formatBrl(contract.p0)}/L</td>
            </tr>
            <tr>
              <td className="py-1.5 px-2">Preço médio atual ANP (P1)</td>
              <td className="py-1.5 px-2 text-[#56615b]">{anp.sourceLabel}</td>
              <td className="py-1.5 px-2 text-right font-mono">{formatBrl(anp.p1)}/L</td>
            </tr>
            <tr>
              <td className="py-1.5 px-2">Variação total do diesel (ΔD)</td>
              <td className="py-1.5 px-2 text-[#56615b]">
                ({formatBrl(anp.p1)} − {formatBrl(contract.p0)}) ÷ {formatBrl(contract.p0)}
              </td>
              <td className="py-1.5 px-2 text-right font-mono font-medium">
                {formatSignedPct(calc.grossPct, 4)}
              </td>
            </tr>
            <tr>
              <td className="py-1.5 px-2">Impacto proporcional na tarifa</td>
              <td className="py-1.5 px-2 text-[#56615b]">
                ΔD × {formatDec(contract.w * 100, 2)}% (peso contratual)
              </td>
              <td className="py-1.5 px-2 text-right font-mono">
                {formatSignedPct(calc.netPct, 4)}
              </td>
            </tr>
            <tr className="bg-[#f6f8f7] font-semibold">
              <td className="py-2 px-2">Reajuste final estimado</td>
              <td className="py-2 px-2 font-normal text-[#56615b]">
                Fator multiplicador {formatDec(calc.mult, 4)}
              </td>
              <td className="py-2 px-2 text-right font-mono text-[#167a45]">
                {formatSignedPct(calc.netPct, 2)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Tariff Application Table */}
      <div className="mb-4 print-avoid-break">
        <h3 className="text-[12.5px] font-semibold mb-2">
          2. Projeção nas tarifas por quilômetro
        </h3>
        <table className="w-full border-collapse border-t border-b border-[#d8dfdb] text-[11.5px]">
          <thead>
            <tr className="border-b border-[#d8dfdb] bg-[#f6f8f7]">
              <th className="py-1.5 px-2 text-left font-medium text-[#56615b]">Modalidade</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Vigente</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Fator</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Nova tarifa</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Variação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eaeeec]">
            <tr>
              <td className="py-1.5 px-2 font-medium">Transporte Prancha</td>
              <td className="py-1.5 px-2 text-right font-mono">{formatBrl(contract.prancha)}/km</td>
              <td className="py-1.5 px-2 text-right font-mono">×{formatDec(calc.mult, 4)}</td>
              <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatBrl(calc.rp)}/km</td>
              <td className="py-1.5 px-2 text-right font-mono text-[#167a45]">{formatSignedBrl(calc.dp)}/km</td>
            </tr>
            <tr>
              <td className="py-1.5 px-2 font-medium">Transporte Plataforma</td>
              <td className="py-1.5 px-2 text-right font-mono">{formatBrl(contract.plat)}/km</td>
              <td className="py-1.5 px-2 text-right font-mono">×{formatDec(calc.mult, 4)}</td>
              <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatBrl(calc.rl)}/km</td>
              <td className="py-1.5 px-2 text-right font-mono text-[#167a45]">{formatSignedBrl(calc.dl)}/km</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Recent ANP Reference */}
      <div className="mb-5 print-avoid-break">
        <h3 className="text-[12.5px] font-semibold mb-2">
          3. Últimas 6 competências oficiais ANP ({anp.regionLabel})
        </h3>
        <table className="w-full border-collapse border-t border-b border-[#d8dfdb] text-[11px]">
          <thead>
            <tr className="border-b border-[#d8dfdb] bg-[#f6f8f7]">
              <th className="py-1.5 px-2 text-left font-medium text-[#56615b]">Competência</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Média ANP</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Mín – Máx</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">ΔD vs. P0</th>
              <th className="py-1.5 px-2 text-right font-medium text-[#56615b]">Situação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eaeeec]">
            {recentMonths.map((m) => {
              const pct = ((m.p - contract.p0) / Math.max(0.01, contract.p0)) * 100;
              const over = pct >= calc.thPct;
              return (
                <tr key={m.ym}>
                  <td className="py-1 px-2 font-medium">{formatPointMonthYear(m)}</td>
                  <td className="py-1 px-2 text-right font-mono">{formatBrl(m.p)}</td>
                  <td className="py-1 px-2 text-right font-mono text-[#56615b]">
                    {formatDec(m.min)} – {formatDec(m.max)}
                  </td>
                  <td className="py-1 px-2 text-right font-mono">{formatSignedPct(pct)}</td>
                  <td
                    className={`py-1 px-2 text-right font-medium ${
                      over ? 'text-[#c4242a]' : 'text-[#167a45]'
                    }`}
                  >
                    {over ? 'Gatilho atingido' : 'Dentro do limiar'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Audit Reference + Signature Block */}
      <div className="pt-3 border-t border-[#e3e8e5] text-[10.5px] text-[#56615b] print-avoid-break">
        <div>
          Última repactuação registrada:{' '}
          {auditRecords[0]
            ? `${auditRecords[0].id} em ${auditRecords[0].date} (${formatBrl(auditRecords[0].from)} → ${formatBrl(auditRecords[0].to)}, repasse ${formatSignedPct(auditRecords[0].net)})`
            : 'Nenhum registro anterior'}
        </div>

        <div className="grid grid-cols-2 gap-10 mt-10 pt-2">
          <div className="border-t border-[#8a948e] pt-1.5 text-center">
            <div className="font-semibold text-[#111614]">Gestão Contratual — Casagrande</div>
            <div className="text-[10px]">Emissão e conferência paramétrica</div>
          </div>
          <div className="border-t border-[#8a948e] pt-1.5 text-center">
            <div className="font-semibold text-[#111614]">{contract.client}</div>
            <div className="text-[10px]">Ciência e validação contratual</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PrintDossier({
  isOpen,
  onClose,
  contract,
  anp,
  calc,
  auditRecords,
}: PrintDossierProps) {
  return (
    <>
      {/* Hidden A4 Print-Only Sheet rendered natively during window.print() */}
      <div className="hidden print-only-sheet">
        <DossierSheetContent
          contract={contract}
          anp={anp}
          calc={calc}
          auditRecords={auditRecords}
        />
      </div>

      {/* Interactive A4 Preview Modal on Screen */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="no-print fixed inset-0 z-50 flex flex-col items-center justify-start bg-black/55 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.985 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[794px] rounded-xl overflow-hidden border border-[#dce2de] dark:border-[#2a332f] bg-[#f4f6f5] dark:bg-[#141a17] shadow-2xl my-auto"
            >
              {/* Preview Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#141a17]">
                <div>
                  <h2 className="font-[family-name:var(--font-display)] text-[14.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                    Prévia do dossiê para impressão
                  </h2>
                  <p className="text-[12px] text-[#56615b] dark:text-[#93a098]">
                    Formato A4 retrato · Pronto para impressão física ou salvar em PDF
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] text-[12.5px] font-medium text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Fechar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-lg bg-[#167a45] hover:bg-[#136539] text-white text-[12.5px] font-medium cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir / Salvar PDF</span>
                  </button>
                </div>
              </div>

              {/* Paper Preview Container */}
              <div className="p-4 sm:p-7 overflow-x-auto">
                <div className="mx-auto w-full min-w-[620px] max-w-[720px] bg-white rounded-md shadow-md border border-[#e3e8e5] p-7 sm:p-9">
                  <DossierSheetContent
                    contract={contract}
                    anp={anp}
                    calc={calc}
                    auditRecords={auditRecords}
                  />
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
