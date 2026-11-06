#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - ENGINE DE CÁLCULO TARIFÁRIO
Módulo: Tipos, Enums e Dataclasses da Engine (calc_types.py)
=============================================================================
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from enum import Enum
from typing import List, Optional, Dict, Any


class TipoGatilho(str, Enum):
    """Tipo de regra contratual para acionamento do gatilho."""
    BRUTO = "BRUTO"           # Avalia apenas a oscilação percentual direta do combustível (Delta D %)
    PONDERADO = "PONDERADO"   # Avalia o impacto ponderado na tarifa (Delta D % * Peso Diesel %)


class StatusGatilho(str, Enum):
    """Classificação do status de disparo contratual."""
    APTO_REAJUSTE = "APTO_REAJUSTE"                 # Variação positiva atingiu ou superou o gatilho
    REVISAO_PARA_BAIXO = "REVISAO_PARA_BAIXO"       # Variação negativa superou a barreira inversa (-gatilho)
    MONITORAMENTO_NORMAL = "MONITORAMENTO_NORMAL"   # Oscilação dentro da margem de tolerância


@dataclass
class ServicoTarifario:
    """Representa um serviço/operação do contrato com sua tarifa unitária."""
    id: Optional[str] = None
    nome_servico: str = ""
    unidade_medida: str = "Km"
    tarifa_vigente: Decimal = Decimal("0.00")
    tarifa_reajustada: Optional[Decimal] = None
    delta_tarifa: Optional[Decimal] = None
    percentual_reajuste_efetivo: Optional[Decimal] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "nome_servico": self.nome_servico,
            "unidade_medida": self.unidade_medida,
            "tarifa_vigente": float(self.tarifa_vigente),
            "tarifa_reajustada": float(self.tarifa_reajustada) if self.tarifa_reajustada is not None else None,
            "delta_tarifa": float(self.delta_tarifa) if self.delta_tarifa is not None else None,
            "percentual_reajuste_efetivo": float(self.percentual_reajuste_efetivo) if self.percentual_reajuste_efetivo is not None else None,
        }


@dataclass
class ParametrosCalculo:
    """Parâmetros de entrada para o cálculo paramétrico tarifário."""
    preco_base_p0: Decimal
    preco_apurado_p1: Decimal
    peso_diesel: Decimal                      # Ex: Decimal("0.3702") para 37.02%
    tipo_gatilho: TipoGatilho = TipoGatilho.BRUTO
    percentual_gatilho: Decimal = Decimal("8.0000")  # Ex: 8.00%
    componentes_adicionais_perc: Decimal = Decimal("0.0000") # Ex: Decimal("0.6500") para +0.65%
    fator_customizado: Optional[Decimal] = None      # Permite sobrescrever com fator acordado
    data_base_p0: Optional[date] = None
    data_corte_p1: Optional[date] = None
    servicos: List[ServicoTarifario] = field(default_factory=list)


@dataclass
class ResultadoCalculo:
    """Resultado detalhado do cálculo paramétrico e avaliação do gatilho."""
    preco_base_p0: Decimal
    preco_apurado_p1: Decimal
    delta_preco_absoluto: Decimal
    variacao_diesel_bruta_perc: Decimal
    peso_diesel_perc: Decimal
    impacto_diesel_puro_perc: Decimal
    componentes_adicionais_perc: Decimal
    variacao_total_ponderada_perc: Decimal
    fator_atualizacao: Decimal
    fator_sobrescrito: bool
    tipo_gatilho: TipoGatilho
    percentual_gatilho: Decimal
    gatilho_disparado: bool
    status_gatilho: StatusGatilho
    margem_para_gatilho_perc: Decimal
    servicos_reajustados: List[ServicoTarifario] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "preco_base_p0": float(self.preco_base_p0),
            "preco_apurado_p1": float(self.preco_apurado_p1),
            "delta_preco_absoluto": float(self.delta_preco_absoluto),
            "variacao_diesel_bruta_perc": float(self.variacao_diesel_bruta_perc),
            "peso_diesel_perc": float(self.peso_diesel_perc),
            "impacto_diesel_puro_perc": float(self.impacto_diesel_puro_perc),
            "componentes_adicionais_perc": float(self.componentes_adicionais_perc),
            "variacao_total_ponderada_perc": float(self.variacao_total_ponderada_perc),
            "fator_atualizacao": float(self.fator_atualizacao),
            "fator_sobrescrito": self.fator_sobrescrito,
            "tipo_gatilho": self.tipo_gatilho.value,
            "percentual_gatilho": float(self.percentual_gatilho),
            "gatilho_disparado": self.gatilho_disparado,
            "status_gatilho": self.status_gatilho.value,
            "margem_para_gatilho_perc": float(self.margem_para_gatilho_perc),
            "servicos_reajustados": [s.to_dict() for s in self.servicos_reajustados],
        }


@dataclass
class HomologacaoResultado:
    """Resultado da transação de homologação ($P_0 \to P_1$)."""
    sucesso: bool
    reajuste_id: Optional[str]
    codigo_contrato: str
    p0_anterior: Decimal
    p1_novo_p0: Decimal
    fator_aplicado: Decimal
    variacao_diesel_perc: Decimal
    impacto_tarifa_perc: Decimal
    servicos_atualizados_qtd: int
    data_corte_anp: date
    data_vigencia_nova: date
    aprovado_por: Optional[str] = None
    observacoes: Optional[str] = None
    mensagem: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "sucesso": self.sucesso,
            "reajuste_id": self.reajuste_id,
            "codigo_contrato": self.codigo_contrato,
            "p0_anterior": float(self.p0_anterior),
            "p1_novo_p0": float(self.p1_novo_p0),
            "fator_aplicado": float(self.fator_aplicado),
            "variacao_diesel_perc": float(self.variacao_diesel_perc),
            "impacto_tarifa_perc": float(self.impacto_tarifa_perc),
            "servicos_atualizados_qtd": self.servicos_atualizados_qtd,
            "data_corte_anp": self.data_corte_anp.isoformat() if self.data_corte_anp else None,
            "data_vigencia_nova": self.data_vigencia_nova.isoformat() if self.data_vigencia_nova else None,
            "aprovado_por": self.aprovado_por,
            "observacoes": self.observacoes,
            "mensagem": self.mensagem,
        }
