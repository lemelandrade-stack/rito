// Carteiras (Financeiro › Carteiras): frentes de trabalho — o escritório, uma parceria, a Defensoria — e quem
// recebe que fatia do que entra em cada uma (responsável da carteira, equipe, parceiro externo sem login no Rito).
// A API confere tudo de novo em cada requisição (api/src/rotas-carteiras.js): aqui é só a tela.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Briefcase, Check, Plus, Trash2, Users } from 'lucide-react';
import {
  carteirasApi, TIPO_CARTEIRA, TIPO_REPASSE, type Carteira, type CarteiraRepasse, type TipoCarteira, type TipoRepasse,
} from '../lib/api-carteiras';
import { equipeApi, ErroApi, type MembroEquipe } from '../lib/api';
import { Botao, Modal, Vazio } from '../ui/kit';

const CORES = ['#27272a', '#3f3f46', '#52525b', '#71717a', '#3f6212', '#1f3b57', '#7c2d12', '#581c87'];

export type Rascunho = Partial<Carteira> & { nome: string };
const vazio = (): Rascunho => ({ nome: '', tipo: 'propria', cor: '#3f3f46' });

// alvoAcoes: portal para o botão "Nova carteira" (usado quando a lista fica dentro de outra tela, ex.: Financeiro).
// onAbrir: se passado, clicar num card chama isso (navega para a tela de detalhe) em vez de abrir o modal de edição
// rápida — é o que a página Carteiras usa; sem ele, clicar abre o modal de sempre (edição completa ali mesmo).
export function CarteirasDoEscritorio({ alvoAcoes, onAbrir }: { alvoAcoes?: HTMLElement | null; onAbrir?: (c: Carteira) => void }) {
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    try {
      const [c, e] = await Promise.all([carteirasApi.listar(true), equipeApi.listar().catch(() => ({ equipe: [] }))]);
      setCarteiras(c.carteiras);
      setEquipe(e.equipe);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível carregar as carteiras.');
    }
  }
  useEffect(() => { void carregar(); }, []);

  async function salvar(r: Rascunho) {
    setSalvando(true);
    setErro(null);
    try {
      const dados = { nome: r.nome, tipo: r.tipo, cor: r.cor, descricao: r.descricao, carteira_pai_id: r.carteira_pai_id, pasta_documentos_url: r.pasta_documentos_url };
      const resp = r.id ? await carteirasApi.atualizar(r.id, dados) : await carteirasApi.criar(dados);
      await carregar();
      if (!r.id && onAbrir) { setEditando(null); onAbrir(resp.carteira); return; }
      setEditando({ ...resp.carteira });
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível salvar a carteira.');
    } finally {
      setSalvando(false);
    }
  }

  async function apagar(id: number) {
    setSalvando(true);
    try {
      await carteirasApi.apagar(id);
      setEditando(null);
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível apagar.');
    } finally {
      setSalvando(false);
    }
  }

  const acoes = <Botao escuro icone={Plus} onClick={() => { setErro(null); setEditando(vazio()); }}>Nova carteira</Botao>;

  return (
    <div className="space-y-5">
      {alvoAcoes ? createPortal(acoes, alvoAcoes) : <div className="flex justify-end">{acoes}</div>}
      {erro && !editando && <div className="k-aviso-linha" data-tom="urgente">{erro}</div>}

      {carteiras.length === 0 && (
        <Vazio icone={Briefcase} titulo="Nenhuma carteira ainda">
          O escritório inteiro cai na carteira padrão até você criar outra — para uma parceria, a Defensoria, ou qualquer outra frente.
        </Vazio>
      )}

      {carteiras.length > 0 && (
        <div className="k-cargos">
          {carteiras.map((c) => (
            <button key={c.id} type="button" className="k-cargo" onClick={() => (onAbrir ? onAbrir(c) : (setErro(null), setEditando({ ...c })))}>
              <div className="k-cargo-topo">
                <span className="k-cargo-icone" style={{ background: c.cor || '#3f3f46' }}><Briefcase className="w-4 h-4" strokeWidth={1.8} /></span>
                <div className="min-w-0 flex-1">
                  <b>{c.nome}</b>
                  <small>{TIPO_CARTEIRA[c.tipo]}{!c.ativa ? ' · inativa' : ''}</small>
                </div>
                <span className="k-cargo-pessoas"><Users className="w-3.5 h-3.5" />{c.clientes_qtd ?? 0}</span>
              </div>
              {c.descricao && <p className="k-cargo-desc">{c.descricao}</p>}
            </button>
          ))}
        </div>
      )}

      {editando && (
        <EditorCarteira
          rascunho={editando}
          carteiras={carteiras.filter((c) => c.id !== editando.id)}
          equipe={equipe}
          erro={erro}
          salvando={salvando}
          onMudar={setEditando}
          onSalvar={(r) => void salvar(r)}
          onApagar={editando.id && !editando.clientes_qtd ? () => void apagar(editando.id as number) : undefined}
          onFechar={() => setEditando(null)}
          onRecarregarRepasses={async () => {
            if (!editando.id) return;
            const r = await carteirasApi.ler(editando.id);
            setEditando({ ...r.carteira });
            return r.repasses;
          }}
        />
      )}
    </div>
  );
}

function EditorCarteira({ rascunho: r, carteiras, equipe, erro, salvando, onMudar, onSalvar, onApagar, onFechar, onRecarregarRepasses }: {
  rascunho: Rascunho; carteiras: Carteira[]; equipe: MembroEquipe[]; erro: string | null; salvando: boolean;
  onMudar: (r: Rascunho) => void; onSalvar: (r: Rascunho) => void; onApagar?: () => void; onFechar: () => void;
  onRecarregarRepasses: () => Promise<CarteiraRepasse[] | undefined>;
}) {
  return (
    <Modal
      titulo={r.id ? `Carteira: ${r.nome}` : r.nome ? `Nova carteira: ${r.nome}` : 'Nova carteira'}
      onFechar={onFechar}
      largura={760}
      rodape={
        <>
          {onApagar && <Botao icone={Trash2} onClick={onApagar} disabled={salvando} className="mr-auto">Apagar carteira</Botao>}
          <Botao onClick={onFechar}>Fechar</Botao>
          <Botao escuro icone={Check} onClick={() => onSalvar(r)} disabled={salvando || !r.nome.trim()}>{salvando ? 'Salvando…' : 'Salvar carteira'}</Botao>
        </>
      }
    >
      <CamposCarteira rascunho={r} carteiras={carteiras} equipe={equipe} erro={erro} onMudar={onMudar} onRecarregarRepasses={onRecarregarRepasses} />
    </Modal>
  );
}

// o miolo do formulário (dados básicos + repasses), sem moldura — usado tanto no modal de edição rápida (lista de
// carteiras) quanto embutido na aba "Configuração" da página de detalhe da carteira (components/CarteiraDetalhe.tsx).
export function CamposCarteira({ rascunho: r, carteiras, equipe, erro, onMudar, onRecarregarRepasses }: {
  rascunho: Rascunho; carteiras: Carteira[]; equipe: MembroEquipe[]; erro: string | null;
  onMudar: (r: Rascunho) => void; onRecarregarRepasses: () => Promise<CarteiraRepasse[] | undefined>;
}) {
  const [repasses, setRepasses] = useState<CarteiraRepasse[]>([]);
  const [erroRepasse, setErroRepasse] = useState<string | null>(null);

  useEffect(() => {
    if (!r.id) { setRepasses([]); return; }
    carteirasApi.ler(r.id).then((d) => setRepasses(d.repasses)).catch(() => setRepasses([]));
  }, [r.id]);

  const somaAtivos = useMemo(() => repasses.filter((x) => x.ativo).reduce((s, x) => s + Number(x.percentual), 0), [repasses]);

  async function recarregar() {
    const d = await onRecarregarRepasses();
    if (d) setRepasses(d);
  }

  return (
    <div className="k-editor-cargo">
      {erro && <div className="k-aviso-linha" data-tom="urgente">{erro}</div>}
      <div className="k-editor-linha">
        <label className="k-campo flex-1">
          <span>Nome</span>
          <input className="k-input" value={r.nome} maxLength={120} onChange={(e) => onMudar({ ...r, nome: e.target.value })} placeholder="Ex.: Advocacia Rabelo" autoFocus />
        </label>
        <div className="k-campo">
          <span>Cor</span>
          <div className="k-cores">
            {CORES.map((c) => (
              <button key={c} type="button" aria-label={`Cor ${c}`} data-ativo={r.cor === c} style={{ background: c }} onClick={() => onMudar({ ...r, cor: c })} />
            ))}
          </div>
        </div>
      </div>
      <div className="k-editor-linha">
        <div className="k-campo flex-1">
          <span>Tipo</span>
          <div className="k-segmento">
            {(Object.keys(TIPO_CARTEIRA) as TipoCarteira[]).map((id) => (
              <button key={id} type="button" data-ativo={r.tipo === id} onClick={() => onMudar({ ...r, tipo: id })}>{TIPO_CARTEIRA[id]}</button>
            ))}
          </div>
        </div>
        {carteiras.length > 0 && (
          <label className="k-campo">
            <span>Dentro de</span>
            <select className="k-select" value={r.carteira_pai_id ?? ''} onChange={(e) => onMudar({ ...r, carteira_pai_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Nenhuma (carteira de topo)</option>
              {carteiras.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        )}
      </div>
      <label className="k-campo">
        <span>Descrição</span>
        <input className="k-input" value={r.descricao || ''} maxLength={500} onChange={(e) => onMudar({ ...r, descricao: e.target.value })} placeholder="Uma linha sobre esta frente de trabalho" />
      </label>
      <label className="k-campo">
        <span>Pasta de documentos (link do Drive ou similar)</span>
        <input className="k-input" value={r.pasta_documentos_url || ''} maxLength={500} onChange={(e) => onMudar({ ...r, pasta_documentos_url: e.target.value })} placeholder="https://…" />
      </label>

      {r.id ? (
        <div className="k-campo">
          <span>Repasses — quem recebe o quê do que entra nesta carteira</span>
          {erroRepasse && <div className="k-aviso-linha" data-tom="urgente">{erroRepasse}</div>}
          <div className="space-y-2">
            {repasses.map((rp) => (
              <LinhaRepasse
                key={rp.id}
                repasse={rp}
                carteiraId={r.id as number}
                onErro={setErroRepasse}
                onMudou={() => void recarregar()}
              />
            ))}
            <NovaLinhaRepasse carteiraId={r.id as number} equipe={equipe} onErro={setErroRepasse} onCriado={() => void recarregar()} />
          </div>
          <small className={`k-campo-dica ${somaAtivos > 100.001 ? 'k-texto-urgente' : ''}`}>
            {somaAtivos > 0 ? `Repassado: ${somaAtivos.toFixed(2)}% · fica com o escritório: ${Math.max(0, 100 - somaAtivos).toFixed(2)}%` : 'Sem repasse configurado: tudo fica com o escritório.'}
          </small>
        </div>
      ) : (
        <small className="k-campo-dica"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />Salve a carteira para configurar os repasses.</small>
      )}
    </div>
  );
}

function LinhaRepasse({ repasse, carteiraId, onErro, onMudou }: {
  repasse: CarteiraRepasse; carteiraId: number; onErro: (m: string | null) => void; onMudou: () => void;
}) {
  const [percentual, setPercentual] = useState(String(repasse.percentual));
  async function mudarPercentual() {
    const n = Number(percentual.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return;
    try { await carteirasApi.editarRepasse(carteiraId, repasse.id, { percentual: n }); onErro(null); onMudou(); }
    catch (e) { onErro(e instanceof ErroApi ? e.message : 'Não foi possível salvar o percentual.'); }
  }
  async function apagar() {
    try { await carteirasApi.apagarRepasse(carteiraId, repasse.id); onErro(null); onMudou(); }
    catch (e) { onErro(e instanceof ErroApi ? e.message : 'Não foi possível apagar.'); }
  }
  return (
    <div className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg border border-[var(--sl-linha)]">
      <div className="min-w-0 flex-1">
        <b>{repasse.nome || repasse.usuario_nome}</b>
        <small className="k-suave ml-1.5">{TIPO_REPASSE[repasse.tipo]}</small>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <input className="k-input w-20 text-right" value={percentual} onChange={(e) => setPercentual(e.target.value)} onBlur={() => void mudarPercentual()} />
        <span className="k-suave">%</span>
        <button type="button" className="sl-icone-btn" title="Apagar" aria-label="Apagar repasse" onClick={() => void apagar()}><Trash2 className="w-3.5 h-3.5" /></button>
      </div>
    </div>
  );
}

function NovaLinhaRepasse({ carteiraId, equipe, onErro, onCriado }: {
  carteiraId: number; equipe: MembroEquipe[]; onErro: (m: string | null) => void; onCriado: () => void;
}) {
  const [tipo, setTipo] = useState<TipoRepasse>('equipe');
  const [usuarioId, setUsuarioId] = useState('');
  const [nome, setNome] = useState('');
  const [percentual, setPercentual] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function criar() {
    const n = Number(percentual.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) { onErro('Informe o percentual.'); return; }
    if (tipo !== 'parceiro_externo' && !usuarioId) { onErro('Escolha a pessoa da equipe.'); return; }
    if (tipo === 'parceiro_externo' && !nome.trim()) { onErro('Informe o nome do parceiro externo.'); return; }
    setSalvando(true);
    try {
      await carteirasApi.criarRepasse(carteiraId, {
        tipo, percentual: n,
        usuario_id: tipo !== 'parceiro_externo' ? Number(usuarioId) : null,
        nome: tipo === 'parceiro_externo' ? nome.trim() : null,
      });
      onErro(null);
      setNome(''); setPercentual(''); setUsuarioId('');
      onCriado();
    } catch (e) {
      onErro(e instanceof ErroApi ? e.message : 'Não foi possível adicionar o repasse.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="k-editor-linha items-end">
      <label className="k-campo">
        <span>Tipo</span>
        <select className="k-select" value={tipo} onChange={(e) => setTipo(e.target.value as TipoRepasse)}>
          {(Object.keys(TIPO_REPASSE) as TipoRepasse[]).map((t) => <option key={t} value={t}>{TIPO_REPASSE[t]}</option>)}
        </select>
      </label>
      {tipo === 'parceiro_externo' ? (
        <label className="k-campo flex-1">
          <span>Nome do parceiro</span>
          <input className="k-input" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Advocacia Rabelo" />
        </label>
      ) : (
        <label className="k-campo flex-1">
          <span>Pessoa da equipe</span>
          <select className="k-select" value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Escolha…</option>
            {equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </label>
      )}
      <label className="k-campo">
        <span>%</span>
        <input className="k-input w-20 text-right" value={percentual} onChange={(e) => setPercentual(e.target.value)} placeholder="0" />
      </label>
      <Botao escuro icone={Plus} onClick={() => void criar()} disabled={salvando}>Adicionar</Botao>
    </div>
  );
}
