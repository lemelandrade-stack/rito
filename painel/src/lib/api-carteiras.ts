// Cliente das Carteiras e Repasses (pedido da Letícia): frentes de trabalho (escritório próprio, parceria,
// Defensoria...) e quem recebe que fatia do que entra em cada uma. Rota: api/src/rotas-carteiras.js.
import { api } from './api';

export type TipoCarteira = 'propria' | 'parceria' | 'defensoria' | 'outro';
export type TipoRepasse = 'responsavel_carteira' | 'equipe' | 'parceiro_externo';
export type SituacaoRepasse = 'a_pagar' | 'pago';

export interface Carteira {
  id: number;
  nome: string;
  tipo: TipoCarteira;
  cor: string | null;
  descricao: string | null;
  carteira_pai_id: number | null;
  pasta_documentos_url: string | null;
  ativa: boolean;
  clientes_qtd?: number;
  criado_em: string;
}
export interface CarteiraRepasse {
  id: number;
  carteira_id: number;
  usuario_id: number | null;
  usuario_nome: string | null;
  nome: string | null;
  tipo: TipoRepasse;
  percentual: number;
  ativo: boolean;
}
export interface RepasseCalculado {
  id: number;
  pagamento_id: number;
  carteira_repasse_id: number | null;
  nome: string;
  percentual: number;
  valor_centavos: number;
  situacao: SituacaoRepasse;
  pago_em: string | null;
  criado_em: string;
  data_pagamento: string;
  honorario_id: number;
  cliente_id: number;
  cliente_nome: string;
  carteira_id: number | null;
  carteira_nome: string | null;
}
export interface FiltroRepasses {
  carteira?: number;
  situacao?: SituacaoRepasse | 'todos';
  de?: string;
  ate?: string;
}
export interface ClienteDaCarteira {
  id: number;
  nome: string;
  tipo_pessoa: 'PF' | 'PJ';
  telefone: string | null;
  email: string | null;
  ativo: boolean;
}
export interface ProcessoDaCarteira {
  id: number;
  numero_cnj: string;
  tribunal: string | null;
  arquivado: boolean;
}
export interface TarefaDaCarteira {
  id: number;
  titulo: string;
  vencimento: string | null;
  situacao: string;
  cliente_nome: string | null;
}
export interface DocumentoDaCarteira {
  id: number;
  titulo: string;
  nome_arquivo: string;
  cliente_id: number;
  cliente_nome: string | null;
  criado_em: string;
}
export interface FichaCarteira {
  carteira: Carteira;
  repasses: CarteiraRepasse[];
  clientes: ClienteDaCarteira[];
  processos: ProcessoDaCarteira[];
  tarefas: TarefaDaCarteira[];
  documentos: DocumentoDaCarteira[];
}

function qs(filtro: object): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filtro)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const TIPO_CARTEIRA: Record<TipoCarteira, string> = { propria: 'Própria', parceria: 'Parceria', defensoria: 'Defensoria', outro: 'Outro' };
export const TIPO_REPASSE: Record<TipoRepasse, string> = { responsavel_carteira: 'Responsável da carteira', equipe: 'Equipe', parceiro_externo: 'Parceiro externo' };

export const carteirasApi = {
  listar: (todas = false) => api<{ carteiras: Carteira[] }>(`/api/carteiras${todas ? '?todas=1' : ''}`),
  ler: (id: number) => api<FichaCarteira>(`/api/carteiras/${id}`),
  criar: (dados: Partial<Carteira>) => api<{ carteira: Carteira; repasses: CarteiraRepasse[] }>('/api/carteiras', { method: 'POST', body: dados }),
  atualizar: (id: number, dados: Partial<Carteira>) => api<{ carteira: Carteira; repasses: CarteiraRepasse[] }>(`/api/carteiras/${id}`, { method: 'PATCH', body: dados }),
  apagar: (id: number) => api<{ ok: boolean }>(`/api/carteiras/${id}`, { method: 'DELETE' }),
  criarRepasse: (carteiraId: number, dados: { usuario_id?: number | null; nome?: string | null; tipo: TipoRepasse; percentual: number }) =>
    api<{ repasse: CarteiraRepasse }>(`/api/carteiras/${carteiraId}/repasses`, { method: 'POST', body: dados }),
  editarRepasse: (carteiraId: number, repasseId: number, dados: Partial<{ nome: string | null; tipo: TipoRepasse; percentual: number; ativo: boolean }>) =>
    api<{ repasse: CarteiraRepasse }>(`/api/carteiras/${carteiraId}/repasses/${repasseId}`, { method: 'PATCH', body: dados }),
  apagarRepasse: (carteiraId: number, repasseId: number) =>
    api<{ ok: boolean }>(`/api/carteiras/${carteiraId}/repasses/${repasseId}`, { method: 'DELETE' }),
};

export const repassesApi = {
  listar: (filtro: FiltroRepasses = {}) =>
    api<{ repasses: RepasseCalculado[]; resumo: { a_pagar_centavos: number; pago_centavos: number } }>(`/api/repasses${qs(filtro)}`),
  marcarSituacao: (id: number, situacao: SituacaoRepasse) =>
    api<{ repasse: RepasseCalculado }>(`/api/repasses/${id}`, { method: 'PATCH', body: { situacao } }),
};
