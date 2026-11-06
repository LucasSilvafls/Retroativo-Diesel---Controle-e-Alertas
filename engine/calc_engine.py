#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - CORE ENGINE DE CÁLCULO TARIFÁRIO (ETAPA 4)
Cliente Piloto: Eldorado Brasil Celulose | Operador: Casagrande Locações
=============================================================================
Implementa as regras matemáticas paramétricas de repactuação de frete florestal,
regras de gatilho duplo (Bruto vs Ponderado), emissão do espelho executivo de
memória de cálculo e rotinas de homologação transacional (P0 -> P1).
"""

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional, Dict, Any, Union
import json

from engine.calc_types import (
    TipoGatilho,
    StatusGatilho,
    ServicoTarifario,
    ParametrosCalculo,
    ResultadoCalculo,
    HomologacaoResultado,
)

# Constantes de Precisão Decimal Contratual
CASAS_PERCENTUAIS = Decimal("0.0001")   # 4 casas decimais para índices e percentuais
CASAS_FATOR = Decimal("0.0001")         # 4 casas decimais para o fator multiplicador (ex: 1.0872)
CASAS_TARIFA = Decimal("0.01")          # 2 casas decimais para tarifas R$/km (ex: R$ 9,37)
CASAS_COMBUSTIVEL = Decimal("0.0001")   # 4 casas decimais para preços médios da ANP (ex: R$ 5,9600)


def to_decimal(val: Union[Decimal, float, int, str, None], default: str = "0.0") -> Decimal:
    """Converte valores com segurança para Decimal sem imprecisão binária de float."""
    if val is None:
        return Decimal(default)
    if isinstance(val, Decimal):
        return val
    if isinstance(val, str):
        val = val.strip().replace(",", ".")
        return Decimal(val) if val else Decimal(default)
    return Decimal(str(val))


def quantize_half_up(value: Decimal, precision: Decimal) -> Decimal:
    """Aplica arredondamento padrão financeiro (ROUND_HALF_UP)."""
    return value.quantize(precision, rounding=ROUND_HALF_UP)


class CalcEngine:
    """
    Motor central de processamento matemático para reajustes paramétricos de combustível.
    Totalmente determinístico e auditável.
    """

    @staticmethod
    def calcular_reajuste(params: ParametrosCalculo) -> ResultadoCalculo:
        """
        Executa a fórmula paramétrica completa com base nos parâmetros do contrato.

        Fórmulas:
          1. Delta D % = ((P1 - P0) / P0) * 100
          2. Impacto Diesel Puro % = Delta D % * Peso Diesel
          3. Variação Total Ponderada % = Impacto Diesel Puro % + Componentes Adicionais %
          4. Fator = 1 + (Variação Total Ponderada % / 100)
          5. Tarifa Reajustada = Tarifa Vigente * Fator
        """
        p0 = to_decimal(params.preco_base_p0)
        p1 = to_decimal(params.preco_apurado_p1)
        peso_diesel = to_decimal(params.peso_diesel)
        percentual_gatilho = to_decimal(params.percentual_gatilho)
        componentes_adicionais = to_decimal(params.componentes_adicionais_perc)

        if p0 <= Decimal("0"):
            raise ValueError(f"O preço base P0 deve ser maior que zero. Recebido: {p0}")

        # 1. Delta Absoluto e Percentual Bruto do Combustível
        delta_absoluto = p1 - p0
        # ((P1 - P0) / P0) * 100
        variacao_bruta_raw = (delta_absoluto / p0) * Decimal("100")
        variacao_bruta_perc = quantize_half_up(variacao_bruta_raw, CASAS_PERCENTUAIS)

        # 2. Impacto Ponderado do Diesel Puro
        impacto_diesel_raw = (variacao_bruta_raw * peso_diesel)
        impacto_diesel_puro_perc = quantize_half_up(impacto_diesel_raw, CASAS_PERCENTUAIS)

        # 3. Variação Total Ponderada (inclui resíduos pactuados, ex: Arla/Lubrificantes +0.65%)
        variacao_total_raw = impacto_diesel_raw + componentes_adicionais
        variacao_total_ponderada_perc = quantize_half_up(variacao_total_raw, CASAS_PERCENTUAIS)

        # 4. Fator Multiplicador
        if params.fator_customizado is not None and to_decimal(params.fator_customizado) > Decimal("0"):
            fator_atualizacao = quantize_half_up(to_decimal(params.fator_customizado), CASAS_FATOR)
            fator_sobrescrito = True
        else:
            fator_raw = Decimal("1") + (variacao_total_raw / Decimal("100"))
            fator_atualizacao = quantize_half_up(fator_raw, CASAS_FATOR)
            fator_sobrescrito = False

        # 5. Avaliação do Gatilho Contratual (Duplo: BRUTO vs PONDERADO)
        if params.tipo_gatilho == TipoGatilho.BRUTO:
            metrica_avaliacao = variacao_bruta_perc
        else:
            # No modo PONDERADO, avalia o impacto na tarifa
            metrica_avaliacao = variacao_total_ponderada_perc

        # Verificação do status
        if metrica_avaliacao >= percentual_gatilho:
            status_gatilho = StatusGatilho.APTO_REAJUSTE
            gatilho_disparado = True
        elif metrica_avaliacao <= -percentual_gatilho:
            status_gatilho = StatusGatilho.REVISAO_PARA_BAIXO
            gatilho_disparado = True
        else:
            status_gatilho = StatusGatilho.MONITORAMENTO_NORMAL
            gatilho_disparado = False

        # Margem para atingir o gatilho (positivo se ainda faltar subir, negativo se já ultrapassou)
        margem_gatilho = quantize_half_up(percentual_gatilho - metrica_avaliacao, CASAS_PERCENTUAIS)

        # 6. Recalcular Tarifas Unitárias dos Serviços
        servicos_reajustados: List[ServicoTarifario] = []
        for s in params.servicos:
            t_vigente = quantize_half_up(to_decimal(s.tarifa_vigente), CASAS_TARIFA)
            t_nova_raw = t_vigente * fator_atualizacao
            t_nova = quantize_half_up(t_nova_raw, CASAS_TARIFA)
            delta_tarifa = quantize_half_up(t_nova - t_vigente, CASAS_TARIFA)

            if t_vigente > Decimal("0"):
                perc_efetivo = quantize_half_up(((t_nova - t_vigente) / t_vigente) * Decimal("100"), Decimal("0.01"))
            else:
                perc_efetivo = Decimal("0.00")

            servicos_reajustados.append(
                ServicoTarifario(
                    id=s.id,
                    nome_servico=s.nome_servico,
                    unidade_medida=s.unidade_medida,
                    tarifa_vigente=t_vigente,
                    tarifa_reajustada=t_nova,
                    delta_tarifa=delta_tarifa,
                    percentual_reajuste_efetivo=perc_efetivo
                )
            )

        return ResultadoCalculo(
            preco_base_p0=quantize_half_up(p0, CASAS_COMBUSTIVEL),
            preco_apurado_p1=quantize_half_up(p1, CASAS_COMBUSTIVEL),
            delta_preco_absoluto=quantize_half_up(delta_absoluto, CASAS_COMBUSTIVEL),
            variacao_diesel_bruta_perc=variacao_bruta_perc,
            peso_diesel_perc=quantize_half_up(peso_diesel * Decimal("100"), Decimal("0.01")),
            impacto_diesel_puro_perc=impacto_diesel_puro_perc,
            componentes_adicionais_perc=quantize_half_up(componentes_adicionais, CASAS_PERCENTUAIS),
            variacao_total_ponderada_perc=variacao_total_ponderada_perc,
            fator_atualizacao=fator_atualizacao,
            fator_sobrescrito=fator_sobrescrito,
            tipo_gatilho=params.tipo_gatilho,
            percentual_gatilho=percentual_gatilho,
            gatilho_disparado=gatilho_disparado,
            status_gatilho=status_gatilho,
            margem_para_gatilho_perc=margem_gatilho,
            servicos_reajustados=servicos_reajustados
        )

    @staticmethod
    def gerar_tabela_sensibilidade(
        preco_base_p0: Union[Decimal, float, str],
        peso_diesel: Union[Decimal, float, str],
        servicos: List[ServicoTarifario],
        componentes_adicionais: Union[Decimal, float, str] = "0.0",
        cenarios_percentuais: Optional[List[float]] = None
    ) -> List[Dict[str, Any]]:
        """
        Gera matriz de simulação de sensibilidade para múltiplos cenários de variação do combustível.
        Ex: -10%, -5%, +5%, +10%, +15%, +21.81%, +30%.
        """
        p0 = to_decimal(preco_base_p0)
        peso = to_decimal(peso_diesel)
        adicionais = to_decimal(componentes_adicionais)

        if cenarios_percentuais is None:
            cenarios_percentuais = [-10.0, -5.0, 0.0, 5.0, 8.0, 10.0, 15.0, 21.8121, 30.0]

        matriz_sensibilidade: List[Dict[str, Any]] = []

        for delta_perc in cenarios_percentuais:
            d_decimal = to_decimal(delta_perc)
            # P1 correspondente: P0 * (1 + delta_perc/100)
            p1_simulado = p0 * (Decimal("1") + (d_decimal / Decimal("100")))

            params = ParametrosCalculo(
                preco_base_p0=p0,
                preco_apurado_p1=p1_simulado,
                peso_diesel=peso,
                componentes_adicionais_perc=adicionais,
                servicos=servicos
            )
            res = CalcEngine.calcular_reajuste(params)

            linha: Dict[str, Any] = {
                "variacao_diesel_perc": float(d_decimal),
                "p1_simulado": float(res.preco_apurado_p1),
                "impacto_tarifa_perc": float(res.variacao_total_ponderada_perc),
                "fator_multiplicador": float(res.fator_atualizacao),
                "status_gatilho": res.status_gatilho.value,
                "tarifas": {
                    s.nome_servico: {
                        "anterior": float(s.tarifa_vigente),
                        "reajustada": float(s.tarifa_reajustada or 0),
                        "delta": float(s.delta_tarifa or 0)
                    }
                    for s in res.servicos_reajustados
                }
            }
            matriz_sensibilidade.append(linha)

        return matriz_sensibilidade

    @staticmethod
    def gerar_memoria_calculo_espelho(
        contrato_info: Dict[str, Any],
        resultado: ResultadoCalculo,
        historico_semanas: Optional[List[Dict[str, Any]]] = None,
        data_emissao: Optional[date] = None
    ) -> Dict[str, Any]:
        """
        Gera a estrutura formal completa do documento executivo de Memória de Cálculo,
        reproduzindo exatamente o layout e as seções da planilha do contrato Eldorado.
        """
        emissao = data_emissao or date.today()

        quadro_parametros = [
            {
                "componente": "Diesel S-10 MS",
                "peso_contratual": float(resultado.peso_diesel_perc) / 100,
                "periodo_apuracao": contrato_info.get("periodo_apuracao", "ANP Semanal"),
                "total_variacao": float(resultado.variacao_diesel_bruta_perc) / 100,
                "peso_fp": float(resultado.peso_diesel_perc) / 100,
                "percentual_sobre_precos": float(resultado.impacto_diesel_puro_perc) / 100
            }
        ]

        if resultado.componentes_adicionais_perc > Decimal("0"):
            quadro_parametros.append({
                "componente": "Adicionais Operacionais (Arla 32 / Lubrificantes)",
                "peso_contratual": 0.0,
                "periodo_apuracao": "Contratual Acordado",
                "total_variacao": float(resultado.componentes_adicionais_perc) / 100,
                "peso_fp": 1.0,
                "percentual_sobre_precos": float(resultado.componentes_adicionais_perc) / 100
            })

        memoria_doc = {
            "titulo": f"Memória de Cálculo - Atualização de Preços ({contrato_info.get('cliente_nome', 'Eldorado Brasil')})",
            "documento_numero": f"MC-{emissao.strftime('%Y%m')}-{contrato_info.get('codigo_contrato', 'CAS-ELD')}",
            "data_emissao": emissao.isoformat(),
            "partes": {
                "contratante": contrato_info.get("cliente_razao_social", "Eldorado Brasil Celulose S.A."),
                "contratada": contrato_info.get("transportadora_nome", "Cassiano Casagrande Locações e Transportes Ltda."),
                "codigo_contrato": contrato_info.get("codigo_contrato", "4600004921"),
                "objeto": contrato_info.get("objeto", "Transporte e Logística Florestal Rodoviária")
            },
            "formula_parametrica": {
                "equacao_explicativa": "Fator = 1 + (Var_Combustivel * Peso_Diesel) + Componentes_Auxiliares",
                "peso_diesel": float(resultado.peso_diesel_perc) / 100,
                "p0_data_base": contrato_info.get("data_base_p0", "2025-06-30"),
                "p0_valor": float(resultado.preco_base_p0),
                "p1_data_corte": contrato_info.get("data_corte_p1", "2026-03-28"),
                "p1_valor": float(resultado.preco_apurado_p1),
                "variacao_bruta_diesel_perc": float(resultado.variacao_diesel_bruta_perc),
                "impacto_ponderado_diesel_perc": float(resultado.impacto_diesel_puro_perc),
                "componentes_adicionais_perc": float(resultado.componentes_adicionais_perc),
                "soma_variacao_ponderada_perc": float(resultado.variacao_total_ponderada_perc),
                "fator_atualizacao_final": float(resultado.fator_atualizacao),
                "fator_sobrescrito": resultado.fator_sobrescrito
            },
            "quadro_componentes": quadro_parametros,
            "quadro_tarifas": [
                {
                    "operacao": s.nome_servico,
                    "unidade": s.unidade_medida,
                    "tarifa_anterior": float(s.tarifa_vigente),
                    "tarifa_reajustada": float(s.tarifa_reajustada or 0),
                    "delta_absoluto": float(s.delta_tarifa or 0),
                    "variacao_efetiva_perc": float(s.percentual_reajuste_efetivo or 0)
                }
                for s in resultado.servicos_reajustados
            ],
            "vigencia_novas_tarifas": contrato_info.get("data_vigencia_nova", "2026-04-01"),
            "serie_anp_semanas": historico_semanas or [],
            "status_homologacao": {
                "gatilho_atingido": resultado.gatilho_disparado,
                "status": resultado.status_gatilho.value,
                "mensagem_conclusao": (
                    f"A variação apurada de {resultado.variacao_total_ponderada_perc:.2f}% "
                    f"supera a barreira contratual de {resultado.percentual_gatilho:.2f}%, "
                    f"habilitando a aplicação do fator de {resultado.fator_atualizacao} "
                    f"a partir de {contrato_info.get('data_vigencia_nova', '01/04/2026')}."
                    if resultado.gatilho_disparado else
                    f"A variação apurada ({resultado.variacao_total_ponderada_perc:.2f}%) não atingiu "
                    f"a barreira contratual de {resultado.percentual_gatilho:.2f}%. Tarifas inalteradas."
                )
            }
        }

        return memoria_doc

    @staticmethod
    def homologar_reajuste_local(
        contrato_id: str,
        codigo_contrato: str,
        preco_base_p0: Union[Decimal, float, str],
        preco_apurado_p1: Union[Decimal, float, str],
        peso_diesel: Union[Decimal, float, str],
        servicos: List[ServicoTarifario],
        data_corte_anp: date,
        data_vigencia_nova: date,
        fator_customizado: Optional[Union[Decimal, float, str]] = None,
        aprovado_por: Optional[str] = None,
        observacoes: Optional[str] = None
    ) -> HomologacaoResultado:
        """
        Executa a lógica atômica de homologação de reajuste em memória (P0 -> P1):
          1. Recalcula as tarifas com o fator determinado
          2. Atualiza a lista de serviços
          3. Gera registro de homologação com a nova vigência
          4. Promove P1 para ser o novo P0 do contrato
        """
        fator_dec = to_decimal(fator_customizado) if fator_customizado is not None else None

        params = ParametrosCalculo(
            preco_base_p0=to_decimal(preco_base_p0),
            preco_apurado_p1=to_decimal(preco_apurado_p1),
            peso_diesel=to_decimal(peso_diesel),
            fator_customizado=fator_dec,
            servicos=servicos
        )
        res = CalcEngine.calcular_reajuste(params)

        # Atualização em cascata das tarifas vigentes dos serviços
        for s in servicos:
            for s_reaj in res.servicos_reajustados:
                if s.nome_servico == s_reaj.nome_servico:
                    s.tarifa_vigente = s_reaj.tarifa_reajustada or s.tarifa_vigente
                    s.tarifa_reajustada = None

        return HomologacaoResultado(
            sucesso=True,
            reajuste_id=f"REAJ-{contrato_id[:8]}-{data_vigencia_nova.strftime('%Y%m')}",
            codigo_contrato=codigo_contrato,
            p0_anterior=res.preco_base_p0,
            p1_novo_p0=res.preco_apurado_p1,
            fator_aplicado=res.fator_atualizacao,
            variacao_diesel_perc=res.variacao_diesel_bruta_perc,
            impacto_tarifa_perc=res.variacao_total_ponderada_perc,
            servicos_atualizados_qtd=len(servicos),
            data_corte_anp=data_corte_anp,
            data_vigencia_nova=data_vigencia_nova,
            aprovado_por=aprovado_por or "GESTOR_SISTEMA",
            observacoes=observacoes,
            mensagem="Homologação concluída com sucesso. Data-base e tarifas vigentes atualizadas."
        )
