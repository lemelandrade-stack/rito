// Visão integral de uma carteira (pedido da Letícia): tudo que está ligado a ela — clientes, processos, tarefas,
// documentos — e a configuração (dados básicos + repasses, já existentes; e os modelos de documento/timbrado
// próprios da parceria, que são diferentes do timbrado da Letícia).
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Briefcase, Check, FileText, FilePlus2, FileUp, Loader2, Pencil, Settings2, Trash2, Users,
} from 'lucide-react';
import { arquivosApi, equipeApi, ErroApi, pecasApi, type MembroEquipe, type ModeloPeca, type SessaoRito } from '../lib/api';
import { carteirasApi, TIPO_CARTEIRA, type Carteira, type FichaCarteira } from '../lib/api-carteiras';
import { CamposCarteira, type Rascunho } from './CarteirasDoEscritorio';
import { dataBr, Grupo, Kpi, Pagina, Pilula, Topo, Vazio } from '../ui/kit';

const erroMsg = (e: unknown, padrao: string) => (e instanceof ErroApi ? e.message : padrao);
const abrirCliente = (id: number) => window.dispatchEvent(new CustomEvent('rito:abrir-cliente', { detail: id }));
const abrirProcesso = (id: number) => window.dispatchEvent(new CustomEvent('rito:abrir-processo', { detail: id }));

export function CarteiraDetalhe({ sessao: _sessao, id, onVoltar }: { sessao: SessaoRito; id: number; onVoltar: () => void }) {
  const [ficha, setFicha] = useState<FichaCarteira | null>(null);
  const [outrasCarteiras, setOutrasCarteiras] = useState<Carteira[]>([]);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);

  async function carregar() {
    try {
      const [f, e, todas] = await Promise.all([
        carteirasApi.ler(id),
        equipeApi.listar().catch(() => ({ equipe: [] as MembroEquipe[] })),
        carteirasApi.listar(true),
      ]);
      setFicha(f);
      setRascunho((r) => (r && r.id === f.carteira.id ? r : { ...f.carteira }));
      setEquipe(e.equipe);
      setOutrasCarteiras(todas.carteiras.filter((c) => c.id !== id));
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível abrir a carteira.'));
    }
  }
  useEffect(() => { void carregar(); }, [id]);

  if (!ficha || !rascunho) {
    return (
      <Pagina>
        <button type="button" className="sl-btn-claro w-fit" onClick={onVoltar}><ArrowLeft className="w-4 h-4" /> Carteiras</button>
        <div className="k-grupo"><div className="k-vazio">{erro || 'Carregando…'}</div></div>
      </Pagina>
    );
  }
  const c = ficha.carteira;
  const tarefasAbertas = ficha.tarefas.filter((t) => t.situacao === 'aberta').length;
  const processosAtivos = ficha.processos.filter((p) => !p.arquivado).length;
  const somaRepasses = ficha.repasses.filter((r) => r.ativo).reduce((s, r) => s + Number(r.percentual), 0);

  async function salvarConfig() {
    if (!rascunho) return;
    setSalvando(true);
    setErro(null);
    try {
      await carteirasApi.atualizar(id, {
        nome: rascunho.nome, tipo: rascunho.tipo, cor: rascunho.cor, descricao: rascunho.descricao,
        carteira_pai_id: rascunho.carteira_pai_id, pasta_documentos_url: rascunho.pasta_documentos_url,
      });
      setAviso('Configuração salva.');
      await carregar();
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível salvar.'));
    } finally {
      setSalvando(false);
    }
  }

  async function apagar() {
    try {
      await carteirasApi.apagar(id);
      onVoltar();
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível apagar.'));
      setConfirmarApagar(false);
    }
  }

  return (
    <Pagina>
      <button type="button" className="sl-btn-claro w-fit" onClick={onVoltar}><ArrowLeft className="w-4 h-4" /> Carteiras</button>
      <Topo
        linha={<><span className="k-cargo-icone" style={{ background: c.cor || '#3f3f46' }}><Briefcase className="w-4 h-4" strokeWidth={1.8} /></span>
          <Pilula semPonto>{TIPO_CARTEIRA[c.tipo]}</Pilula>{!c.ativa && <Pilula tom="suave">Inativa</Pilula>}</>}
        titulo={c.nome}
        sub={c.descricao || `carteira desde ${dataBr(c.criado_em)}`}
      />

      {aviso && <div className="k-aviso" data-tom="ok"><Check className="w-4 h-4 mt-0.5" />{aviso}</div>}
      {erro && <div className="k-aviso" data-tom="urgente">{erro}</div>}

      <Grupo icone={Briefcase} titulo="Resumo">
        <div className="k-grade k-g4">
          <Kpi icone={Users} rotulo="Clientes" valor={ficha.clientes.length} />
          <Kpi icone={Briefcase} rotulo="Processos" valor={ficha.processos.length} nota={`${processosAtivos} ativos`} />
          <Kpi icone={FileText} rotulo="Tarefas em aberto" valor={tarefasAbertas} />
          <Kpi icone={Settings2} rotulo="Repassado" valor={`${somaRepasses.toFixed(0)}%`} nota={somaRepasses > 0 ? `fica ${Math.max(0, 100 - somaRepasses).toFixed(0)}% com o escritório` : 'tudo fica com o escritório'} />
        </div>
      </Grupo>

      <div className="k-grade k-g-2-1">
        <div className="k-grade">
          <Grupo icone={Users} titulo="Clientes vinculados">
            {ficha.clientes.length ? (
              <div className="k-lista">
                {ficha.clientes.map((cl) => (
                  <button key={cl.id} type="button" className="k-linha" onClick={() => abrirCliente(cl.id)}>
                    <span className="k-linha-corpo"><b>{cl.nome}</b><small>{cl.tipo_pessoa === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}{cl.telefone ? ` · ${cl.telefone}` : ''}</small></span>
                    {!cl.ativo && <Pilula tom="suave">Inativo</Pilula>}
                    <ArrowRight className="w-4 h-4 k-suave" />
                  </button>
                ))}
              </div>
            ) : <div className="k-lista"><div className="k-vazio">Nenhum cliente nesta carteira ainda.</div></div>}
          </Grupo>

          <Grupo icone={Briefcase} titulo="Processos">
            {ficha.processos.length ? (
              <div className="k-lista">
                {ficha.processos.map((p) => (
                  <button key={p.id} type="button" className="k-linha" onClick={() => abrirProcesso(p.id)}>
                    <span className="sl-mini-icone"><Briefcase className="w-[15px] h-[15px]" strokeWidth={1.7} /></span>
                    <span className="k-linha-corpo"><b className="k-mono">{p.numero_cnj}</b><small>{(p.tribunal || '').toUpperCase()}</small></span>
                    {p.arquivado ? <Pilula tom="suave">Arquivado</Pilula> : <Pilula tom="ok">Ativo</Pilula>}
                    <ArrowRight className="w-4 h-4 k-suave" />
                  </button>
                ))}
              </div>
            ) : <div className="k-lista"><div className="k-vazio">Nenhum processo ligado aos clientes desta carteira.</div></div>}
          </Grupo>

          <Grupo icone={FileText} titulo="Tarefas em aberto">
            {ficha.tarefas.length ? (
              <div className="k-lista">
                {ficha.tarefas.map((t) => (
                  <div key={t.id} className="k-linha">
                    <span className="k-linha-corpo"><b>{t.titulo}</b><small>{t.cliente_nome || 'sem cliente'}</small></span>
                    {t.vencimento ? <Pilula>{dataBr(t.vencimento)}</Pilula> : <Pilula tom="suave">sem data</Pilula>}
                  </div>
                ))}
              </div>
            ) : <div className="k-lista"><div className="k-vazio">Nenhuma tarefa aberta.</div></div>}
          </Grupo>

          <Grupo icone={FileText} titulo="Documentos">
            {ficha.documentos.length ? (
              <div className="k-lista">
                {ficha.documentos.map((d) => (
                  <a key={d.id} href={arquivosApi.urlDownload(d.id)} target="_blank" rel="noreferrer" className="k-linha">
                    <span className="k-linha-corpo"><b>{d.titulo}</b><small>{d.cliente_nome} · {dataBr(d.criado_em)}</small></span>
                  </a>
                ))}
              </div>
            ) : <div className="k-lista"><div className="k-vazio">Nenhum documento guardado para os clientes desta carteira.</div></div>}
          </Grupo>
        </div>

        <div className="k-grade">
          <Grupo icone={Settings2} titulo="Configuração">
            <div className="k-lista py-3">
              <CamposCarteira
                rascunho={rascunho}
                carteiras={outrasCarteiras}
                equipe={equipe}
                erro={null}
                onMudar={setRascunho}
                onRecarregarRepasses={async () => { const r = await carteirasApi.ler(id); setFicha(r); return r.repasses; }}
              />
              <div className="flex justify-between items-center mt-4 pt-3 border-t border-[var(--sl-linha)]">
                {!ficha.clientes.length ? (
                  confirmarApagar ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] k-suave">Apagar de vez?</span>
                      <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" onClick={() => setConfirmarApagar(false)}>Cancelar</button>
                      <button type="button" className="sl-btn-claro k-texto-urgente border border-[var(--sl-linha)]" onClick={() => void apagar()}>Confirmar</button>
                    </div>
                  ) : (
                    <button type="button" className="sl-btn-claro k-texto-urgente border border-[var(--sl-linha)]" onClick={() => setConfirmarApagar(true)}><Trash2 className="w-4 h-4" /> Apagar carteira</button>
                  )
                ) : <span />}
                <button type="button" className="sl-btn-escuro" disabled={salvando || !rascunho.nome.trim()} onClick={() => void salvarConfig()}>
                  <Pencil className="w-4 h-4" /> {salvando ? 'Salvando…' : 'Salvar configuração'}
                </button>
              </div>
            </div>
          </Grupo>

          <Grupo icone={FileText} titulo="Modelos de documentos (timbrado da carteira)">
            <div className="k-lista py-3">
              <ModelosDaCarteira carteiraId={id} />
            </div>
          </Grupo>
        </div>
      </div>
    </Pagina>
  );
}

// o timbrado de uma parceria (Advocacia Rabelo etc.) é diferente do timbrado da Letícia: em vez de reinventar a
// importação de .docx, reaproveita a mesma tabela de "Modelos de Peça" (api/src/pecas.js), só que presa a esta
// carteira — não aparece na lista geral do escritório, nem a lista geral aparece aqui.
const paraBase64 = (f: File) => new Promise<string>((ok, erro) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => erro(new Error('Não foi possível ler o arquivo.'));
  r.readAsDataURL(f);
});
const LIMITE = 5 * 1024 * 1024;
const ACEITOS = '.docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown';

function ModelosDaCarteira({ carteiraId }: { carteiraId: number }) {
  const [modelos, setModelos] = useState<ModeloPeca[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);

  async function carregar() {
    try {
      const r = await pecasApi.modelos(carteiraId);
      setModelos(r.modelos.filter((m) => !m.padrao));
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível carregar os modelos.'));
    }
  }
  useEffect(() => { void carregar(); }, [carteiraId]);

  async function enviarArquivo(f: File) {
    if (f.size > LIMITE) { setErro('Arquivo muito grande (máximo 5 MB).'); return; }
    setEnviando(true);
    setErro(null);
    try {
      const base64 = await paraBase64(f);
      await pecasApi.importarModelo({ nome_arquivo: f.name, conteudo_base64: base64, carteira_id: carteiraId });
      await carregar();
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível importar o modelo.'));
    } finally {
      setEnviando(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  }

  async function apagar(id: string | number) {
    try { await pecasApi.apagarModelo(id); await carregar(); }
    catch (e) { setErro(erroMsg(e, 'Não foi possível apagar.')); }
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px] k-suave">O timbrado e os modelos de petição próprios desta parceria — diferentes dos modelos gerais do escritório.</p>
      {erro && <div className="k-aviso-linha" data-tom="urgente">{erro}</div>}

      {modelos.length ? (
        <div className="k-lista">
          {modelos.map((m) => (
            <div key={m.id} className="k-linha">
              <span className="sl-mini-icone"><FileText className="w-[15px] h-[15px]" strokeWidth={1.7} /></span>
              <span className="k-linha-corpo"><b>{m.nome}</b>{m.descricao && <small>{m.descricao}</small>}</span>
              <button type="button" className="sl-icone-btn" title="Apagar" aria-label="Apagar modelo" onClick={() => void apagar(m.id)}><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      ) : <Vazio icone={FilePlus2} titulo="Nenhum modelo próprio ainda">Suba o .docx com o timbrado desta carteira para usar nas peças dela.</Vazio>}

      <input ref={arquivoRef} type="file" accept={ACEITOS} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviarArquivo(f); }} />
      <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" disabled={enviando} onClick={() => arquivoRef.current?.click()}>
        {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />} {enviando ? 'Importando…' : 'Subir modelo (.docx)'}
      </button>
    </div>
  );
}
