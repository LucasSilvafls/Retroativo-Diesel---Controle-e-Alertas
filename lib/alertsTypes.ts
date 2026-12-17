export type AlertType = 'GATILHO_CONTRATUAL' | 'TESTE_MANUAL' | 'RESUMO_ANP';
export type AlertDeliveryStatus = 'ENVIADO' | 'SIMULADO_SEM_SMTP' | 'ERRO';

export interface AlertRecipient {
  id: string;
  nome: string;
  email: string;
  cargo?: string | null;
  receber_gatilho: boolean;
  receber_resumo_semanal: boolean;
  ativo: boolean;
  criado_em: string;
  atualizado_em?: string;
}

export interface AlertLogEntry {
  id: string;
  tipo: AlertType;
  contrato_codigo?: string | null;
  praca_anp?: string | null;
  assunto: string;
  destinatarios: string[];
  total_destinatarios: number;
  status: AlertDeliveryStatus;
  mensagem_erro?: string | null;
  detalhes?: Record<string, unknown>;
  disparado_por?: string | null;
  criado_em: string;
}

export interface AlertsStatusPayload {
  success: boolean;
  authenticated?: boolean;
  expiresAt?: number;
  supabaseConfigured: boolean;
  supabaseTablesReady: boolean;
  smtpConfigured: boolean;
  smtpInfo: {
    host?: string;
    port?: number;
    from?: string;
  };
  pinConfigured: boolean;
  recipients: AlertRecipient[];
  history: AlertLogEntry[];
  error?: string;
}
