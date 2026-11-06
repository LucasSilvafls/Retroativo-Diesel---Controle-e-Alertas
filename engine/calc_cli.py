#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - CLI DA ENGINE DE CÁLCULO (ETAPA 4)
Interface de Linha de Comando para simulações, sensibilidade e memórias formais
=============================================================================
"""

import argparse
import json
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

# Ajustar PYTHONPATH
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from engine.calc_engine import CalcEngine, to_decimal
from engine.calc_types import (
    TipoGatilho,
    ServicoTarifario,
    ParametrosCalculo,
)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def obter_servicos_eldorado():
    return [
        ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
        ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10"))
    ]


def comando_eldorado(args):
    """Executa o caso de estudo formal Eldorado Celulose x Casagrande."""
    print("=" * 75)
    print(" >>> CASO REAL ELDORADO BRASIL CELULOSE x CASSIANO CASAGRANDE <<<")
    print("=" * 75)

    servicos = obter_servicos_eldorado()

    # Caso com o residual pactuado de +0.65% que fecha em 1.0872
    params = ParametrosCalculo(
        preco_base_p0=Decimal("5.96"),
        preco_apurado_p1=Decimal("7.26"),
        peso_diesel=Decimal("0.3702"),
        tipo_gatilho=TipoGatilho.PONDERADO,
        percentual_gatilho=Decimal("8.00"),
        componentes_adicionais_perc=Decimal("0.6500"),
        fator_customizado=Decimal("1.0872") if args.usar_fator_acordado else None,
        servicos=servicos
    )

    resultado = CalcEngine.calcular_reajuste(params)

    print(f"\n[DADOS BASE]")
    print(f"  * Data-Base P0            : 30/06/2025")
    print(f"  * Preço Base P0           : R$ {resultado.preco_base_p0:.2f} / litro")
    print(f"  * Semana de Corte P1      : 21 a 28/03/2026")
    print(f"  * Preço Apurado P1        : R$ {resultado.preco_apurado_p1:.2f} / litro")
    print(f"  * Variação Preço Diesel   : +R$ {resultado.delta_preco_absoluto:.2f} (+{resultado.variacao_diesel_bruta_perc:.2f}%)")
    print(f"  * Peso Contratual Diesel  : {resultado.peso_diesel_perc:.2f}%")
    print(f"  * Impacto Diesel Puro     : +{resultado.impacto_diesel_puro_perc:.4f}%")
    if resultado.componentes_adicionais_perc > Decimal("0"):
        print(f"  * Componentes Adicionais  : +{resultado.componentes_adicionais_perc:.4f}% (Arla 32 / Lubrificantes)")
    print(f"  * Variação Total Ponderada: +{resultado.variacao_total_ponderada_perc:.4f}%")
    print(f"  * Fator Multiplicador     : {resultado.fator_atualizacao:.4f}{' (Acordado em contrato)' if resultado.fator_sobrescrito else ''}")
    print(f"  * Gatilho ({resultado.tipo_gatilho.value})      : {resultado.percentual_gatilho:.2f}%")
    print(f"  * Status do Gatilho       : {resultado.status_gatilho.value} (Disparado: {resultado.gatilho_disparado})")

    print(f"\n[TABELA DE PREÇOS REPACTUADOS - VIGÊNCIA 01/04/2026]")
    print(f" {'Operação':<25} | {'Unid':<5} | {'Tarifa Anterior':<16} | {'Nova Tarifa':<13} | {'Delta':<8} | {'Var %':<6}")
    print("-" * 80)
    for s in resultado.servicos_reajustados:
        print(f" {s.nome_servico:<25} | {s.unidade_medida:<5} | R$ {s.tarifa_vigente:<13.2f} | R$ {s.tarifa_reajustada:<10.2f} | +R$ {s.delta_tarifa:<5.2f} | +{s.percentual_reajuste_efetivo:.2f}%")

    if args.json:
        contrato_info = {
            "cliente_nome": "Eldorado Brasil",
            "cliente_razao_social": "Eldorado Brasil Celulose S.A.",
            "transportadora_nome": "Cassiano Casagrande Locações e Transportes Ltda.",
            "codigo_contrato": "4600004921",
            "objeto": "Transporte Florestal (Prancha e Plataforma)",
            "data_base_p0": "2025-06-30",
            "data_corte_p1": "2026-03-28",
            "data_vigencia_nova": "2026-04-01"
        }
        semanas_anp = [
            {"data": "2026-03-07", "preco": 6.05},
            {"data": "2026-03-14", "preco": 6.49},
            {"data": "2026-03-21", "preco": 6.90},
            {"data": "2026-03-28", "preco": 7.26}
        ]
        espelho = CalcEngine.gerar_memoria_calculo_espelho(contrato_info, resultado, semanas_anp)
        print("\n[ESPELHO JSON DA MEMÓRIA DE CÁLCULO]:")
        print(json.dumps(espelho, indent=2, ensure_ascii=False))


def comando_simular(args):
    """Executa simulação livre com parâmetros informados."""
    p0 = Decimal(args.p0)
    p1 = Decimal(args.p1)
    peso = Decimal(args.peso)
    gatilho = Decimal(args.gatilho)
    tipo = TipoGatilho.BRUTO if args.tipo == "BRUTO" else TipoGatilho.PONDERADO
    adic = Decimal(args.adicionais or "0.0")

    servicos = []
    if args.servico:
        for item in args.servico:
            partes = item.split(":")
            nome = partes[0]
            tarifa = Decimal(partes[1])
            servicos.append(ServicoTarifario(nome_servico=nome, tarifa_vigente=tarifa))
    else:
        servicos = obter_servicos_eldorado()

    params = ParametrosCalculo(
        preco_base_p0=p0,
        preco_apurado_p1=p1,
        peso_diesel=peso,
        tipo_gatilho=tipo,
        percentual_gatilho=gatilho,
        componentes_adicionais_perc=adic,
        servicos=servicos
    )

    res = CalcEngine.calcular_reajuste(params)

    print("\n--- RESULTADO DA SIMULAÇÃO ---")
    print(f"P0: R$ {res.preco_base_p0:.4f} | P1: R$ {res.preco_apurado_p1:.4f} | Delta: R$ {res.delta_preco_absoluto:.4f}")
    print(f"Variação Bruta: {res.variacao_diesel_bruta_perc:.4f}% | Peso: {res.peso_diesel_perc:.2f}%")
    print(f"Impacto Diesel Puro: {res.impacto_diesel_puro_perc:.4f}% | Adicionais: {res.componentes_adicionais_perc:.4f}%")
    print(f"Variação Total: {res.variacao_total_ponderada_perc:.4f}% | Fator: {res.fator_atualizacao:.4f}")
    print(f"Regra Gatilho: {res.tipo_gatilho.value} (Limite: {res.percentual_gatilho:.2f}%)")
    print(f"Status: {res.status_gatilho.value} | Gatilho Atingido: {res.gatilho_disparado}")

    print("\nTarifas:")
    for s in res.servicos_reajustados:
        print(f"  - {s.nome_servico}: R$ {s.tarifa_vigente:.2f} -> R$ {s.tarifa_reajustada:.2f} (+R$ {s.delta_tarifa:.2f}, +{s.percentual_reajuste_efetivo:.2f}%)")


def comando_sensibilidade(args):
    """Exibe tabela de sensibilidade para múltiplos cenários de diesel."""
    p0 = Decimal(args.p0 or "5.96")
    peso = Decimal(args.peso or "0.3702")
    servicos = obter_servicos_eldorado()

    matriz = CalcEngine.gerar_tabela_sensibilidade(p0, peso, servicos)

    print("=" * 85)
    print(f" >>> TABELA DE SENSIBILIDADE: IMPACTO DO DIESEL NA TARIFA (P0 = R$ {p0:.2f}) <<<")
    print("=" * 85)
    print(f" {'Var Diesel %':<14} | {'Preço P1':<10} | {'Impacto %':<11} | {'Fator':<8} | {'Prancha (R$/km)':<16} | {'Plataforma':<12}")
    print("-" * 85)
    for linha in matriz:
        prancha = linha["tarifas"]["Transporte Prancha"]["reajustada"]
        plataforma = linha["tarifas"]["Transporte Plataforma"]["reajustada"]
        status_flag = "🚨" if linha["status_gatilho"] == "APTO_REAJUSTE" else ("🔵" if linha["status_gatilho"] == "REVISAO_PARA_BAIXO" else "⚪")
        print(f" {status_flag} {linha['variacao_diesel_perc']:>+9.2f}% | R$ {linha['p1_simulado']:<7.2f} | {linha['impacto_tarifa_perc']:>+8.2f}% | {linha['fator_multiplicador']:<8.4f} | R$ {prancha:<13.2f} | R$ {plataforma:<9.2f}")


def comando_homologar(args):
    """Executa simulação de homologação e virada de data-base P0 -> P1."""
    servicos = obter_servicos_eldorado()
    p0 = Decimal(args.p0 or "5.96")
    p1 = Decimal(args.p1 or "7.26")
    peso = Decimal(args.peso or "0.3702")
    fator = Decimal(args.fator or "1.0872")

    print("\n--- SIMULAÇÃO DE HOMOLOGAÇÃO TRANSACIONAL (P0 -> P1) ---")
    print(f"Situação Anterior:")
    print(f"  * P0 Vigente: R$ {p0:.2f}")
    for s in servicos:
        print(f"  * {s.nome_servico}: R$ {s.tarifa_vigente:.2f} / {s.unidade_medida}")

    homologacao = CalcEngine.homologar_reajuste_local(
        contrato_id="4600004921",
        codigo_contrato="CAS-ELD-2025/01",
        preco_base_p0=p0,
        preco_apurado_p1=p1,
        peso_diesel=peso,
        servicos=servicos,
        data_corte_anp=date(2026, 3, 28),
        data_vigencia_nova=date(2026, 4, 1),
        fator_customizado=fator,
        aprovado_por="DIRETORIA_LOGISTICA",
        observacoes="Reajuste trimestral homologado referente à disparada de março/2026."
    )

    print(f"\nResultado da Homologação:")
    print(f"  * ID do Registro      : {homologacao.reajuste_id}")
    print(f"  * P0 Anterior         : R$ {homologacao.p0_anterior:.2f}")
    print(f"  * Novo P0 (Virada P1) : R$ {homologacao.p1_novo_p0:.2f}")
    print(f"  * Fator Aplicado      : {homologacao.fator_aplicado:.4f}")
    print(f"  * Nova Vigência       : {homologacao.data_vigencia_nova.strftime('%d/%m/%Y')}")
    print(f"\nTarifas Atualizadas em Base:")
    for s in servicos:
        print(f"  * {s.nome_servico}: R$ {s.tarifa_vigente:.2f} / {s.unidade_medida}")
    print(f"\n[OK] {homologacao.mensagem}\n")


def main():
    parser = argparse.ArgumentParser(description="CLI do Core Engine de Cálculo Tarifário de Diesel")
    subparsers = parser.add_subparsers(dest="subcomando", help="Subcomandos disponíveis")

    # Subcomando eldorado
    p_eld = subparsers.add_parser("eldorado", help="Executa o caso de estudo formal Eldorado Celulose")
    p_eld.add_argument("--usar-fator-acordado", action="store_true", default=True, help="Usa o fator 1.0872 acordado")
    p_eld.add_argument("--json", action="store_true", help="Exibe espelho da memória de cálculo em JSON")

    # Subcomando simular
    p_sim = subparsers.add_parser("simular", help="Executa simulação de cálculo paramétrico")
    p_sim.add_argument("--p0", required=True, help="Preço base anterior P0")
    p_sim.add_argument("--p1", required=True, help="Preço apurado P1")
    p_sim.add_argument("--peso", default="0.3702", help="Peso do diesel (ex: 0.3702)")
    p_sim.add_argument("--gatilho", default="8.00", help="Percentual do gatilho (ex: 8.00)")
    p_sim.add_argument("--tipo", choices=["BRUTO", "PONDERADO"], default="PONDERADO", help="Tipo de gatilho")
    p_sim.add_argument("--adicionais", default="0.0", help="Componentes adicionais em percentual (ex: 0.65)")
    p_sim.add_argument("--servico", action="append", help="Serviço no formato 'Nome:Tarifa' (ex: 'Prancha:8.62')")

    # Subcomando sensibilidade
    p_sens = subparsers.add_parser("sensibilidade", help="Exibe tabela de sensibilidade de múltiplos cenários")
    p_sens.add_argument("--p0", default="5.96", help="Preço base P0")
    p_sens.add_argument("--peso", default="0.3702", help="Peso do diesel")

    # Subcomando homologar
    p_hom = subparsers.add_parser("homologar", help="Simula homologação transacional com virada P0 -> P1")
    p_hom.add_argument("--p0", default="5.96")
    p_hom.add_argument("--p1", default="7.26")
    p_hom.add_argument("--peso", default="0.3702")
    p_hom.add_argument("--fator", default="1.0872")

    args = parser.parse_args()

    if args.subcomando == "eldorado":
        comando_eldorado(args)
    elif args.subcomando == "simular":
        comando_simular(args)
    elif args.subcomando == "sensibilidade":
        comando_sensibilidade(args)
    elif args.subcomando == "homologar":
        comando_homologar(args)
    else:
        # Padrão: roda eldorado
        comando_eldorado(argparse.Namespace(usar_fator_acordado=True, json=False))


if __name__ == "__main__":
    main()
