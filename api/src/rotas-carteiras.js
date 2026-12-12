// Carteiras (pedido da Letícia): agrupam clientes por frente de trabalho — o escritório dela mesma, uma parceria
// com outro escritório, a Defensoria, outra frente qualquer — e definem como o que entra é repassado: para o
// responsável da carteira, para a equipe, ou para um parceiro externo que não loga no Rito.
//
// Acesso: a lista simples (/api/carteiras, GET) é livre para qualquer pessoa logada — é só o nome/cor para escolher
// no cadastro do cliente, sem valor nenhum. Tudo que toca percentual, repasse ou valor usa a mesma permissão do
// Financeiro (exigirFaturar), igual honorários e faturamento: quem já vê R$ ali vê aqui também.
import { linha, linhas, query, transacao } from './db.js';
import { data, falha, inteiro, opcao, texto } from './http.js';
import { exigirFaturar } from './rotas-cobranca.js';
import { hoje } from './datas.js';
import { registrarAuditoria } from './auditoria.js';

const TIPOS_CARTEIRA = ['propria', 'parceria', 'defensoria', 'outro'];
const TIPOS_REPASSE = ['responsavel_carteira', 'equipe', 'parceiro_externo'];
const SITUACOES_REPASSE = ['a_pagar', 'pago'];

function decimal(v, { campo, min = 0, max = 100 } = {}) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) falha(400, `${campo} inválido.`);
  return Math.round(n * 100) / 100;
}

function cor(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v);
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) falha(400, 'Cor inválida.');
  return s;
}

const SELECT_CARTEIRA = `SELECT k.*, (SELECT count(*)::int FROM clientes c WHERE c.carteira_id = k.id) AS clientes_qtd FROM carteiras k`;
const SELECT_REPASSE = `SELECT r.*, us.nome AS usuario_nome FROM carteira_repasses r LEFT JOIN usuarios us ON us.id = r.usuario_id`;

function dadosCarteira(b, parcial = false) {
  const out = {};
  if (!parcial || b.nome !== undefined) out.nome = texto(b.nome, { campo: 'o nome da carteira', max: 120, obrigatorio: true });
  if (!parcial || b.tipo !== undefined) out.tipo = opcao(b.tipo, TIPOS_CARTEIRA, { campo: 'o tipo da carteira', padrao: 'propria' });
  if (!parcial || b.cor !== undefined) out.cor = cor(b.cor);
  if (!parcial || b.descricao !== undefined) out.descricao = texto(b.descricao, { campo: 'a descrição', max: 500 }) || null;
  if (!parcial || b.pasta_documentos_url !== undefined) {
    out.pasta_documentos_url = texto(b.pasta_documentos_url, { campo: 'o link da pasta de documentos', max: 500 }) || null;
  }
  return out;
}

async function carregarRepasses(carteiraId) {
  return linhas(`${SELECT_REPASSE} WHERE r.carteira_id = $1 ORDER BY r.tipo, r.nome, us.nome`, [carteiraId]);
}

// visão integral da carteira: tudo que está vinculado a ela, para a tela de detalhe (clientes, processos, tarefas,
// documentos) — além dos repasses, que já tinham sua própria consulta.
async function carregarFicha(carteiraId) {
  const clientes = await linhas(
    `SELECT id, nome, tipo_pessoa, telefone, email, ativo FROM clientes WHERE carteira_id = $1 ORDER BY lower(nome)`,
    [carteiraId],
  );
  const processos = await linhas(
    `SELECT p.id, p.numero_cnj, p.tribunal, p.arquivado_em IS NOT NULL AS arquivado
     FROM processos p WHERE EXISTS (
       SELECT 1 FROM processo_clientes pc JOIN clientes c ON c.id = pc.cliente_id
       WHERE pc.processo_id = p.id AND c.carteira_id = $1
     ) ORDER BY p.criado_em DESC LIMIT 200`,
    [carteiraId],
  );
  const tarefas = await linhas(
    `SELECT t.id, t.titulo, t.vencimento, t.situacao, c.nome AS cliente_nome
     FROM tarefas t LEFT JOIN clientes c ON c.id = t.cliente_id
     WHERE t.situacao = 'aberta' AND (c.carteira_id = $1 OR EXISTS (
       SELECT 1 FROM processo_clientes pc JOIN clientes c2 ON c2.id = pc.cliente_id
       WHERE pc.processo_id = t.processo_id AND c2.carteira_id = $1
     )) ORDER BY t.vencimento NULLS LAST LIMIT 200`,
    [carteiraId],
  );
  const documentos = await linhas(
    `SELECT d.id, d.titulo, d.nome_arquivo, d.cliente_id, c.nome AS cliente_nome, d.criado_em
     FROM documentos_arquivos d JOIN clientes c ON c.id = d.cliente_id
     WHERE c.carteira_id = $1 AND d.documento_pai_id IS NULL
     ORDER BY d.criado_em DESC LIMIT 100`,
    [carteiraId],
  );
  return { clientes, processos, tarefas, documentos };
}

// soma dos percentuais ativos da carteira, sem contar (opcionalmente) um repasse específico — usada para validar
// que a soma não passa de 100% a cada criação/edição
async function somaPercentuaisAtivos(carteiraId, ignorarId = null) {
  const r = await linha(
    `SELECT COALESCE(sum(percentual), 0) AS soma FROM carteira_repasses WHERE carteira_id = $1 AND ativo ${ignorarId ? 'AND id <> $2' : ''}`,
    ignorarId ? [carteiraId, ignorarId] : [carteiraId],
  );
  return Number(r.soma);
}

export async function rotasCarteiras(req, caminho, corpo, u, params) {
  const m = req.method;
  let r;

  // ---------- lista simples: para o seletor de carteira no cadastro de cliente (sem valores/percentuais) ----------
  if (caminho === '/api/carteiras' && m === 'GET') {
    const incluirInativas = params.get('todas') === '1';
    const carteiras = await linhas(
      `SELECT k.id, k.nome, k.tipo, k.cor, k.carteira_pai_id, k.ativa, (SELECT count(*)::int FROM clientes c WHERE c.carteira_id = k.id) AS clientes_qtd
       FROM carteiras k ${incluirInativas ? '' : 'WHERE ativa'} ORDER BY nome`,
    );
    return [200, { carteiras }];
  }

  // a partir daqui é tudo Financeiro: criar/editar carteira, ver e mexer em repasses e percentuais
  if (caminho === '/api/carteiras' && m === 'POST') {
    await exigirFaturar(u);
    const d = dadosCarteira(corpo);
    if (corpo.carteira_pai_id != null) {
      const paiId = inteiro(corpo.carteira_pai_id, { campo: 'a carteira-mãe' });
      if (paiId && !(await linha('SELECT 1 FROM carteiras WHERE id = $1', [paiId]))) falha(400, 'Carteira-mãe não encontrada.');
      d.carteira_pai_id = paiId || null;
    }
    const novo = await linha(
      `INSERT INTO carteiras (nome, tipo, cor, descricao, carteira_pai_id, pasta_documentos_url, criado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [d.nome, d.tipo, d.cor, d.descricao, d.carteira_pai_id || null, d.pasta_documentos_url, u.id],
    ).catch((e) => { if (e.code === '23505') falha(409, 'Já existe uma carteira com esse nome.'); throw e; });
    const completo = await linha(`${SELECT_CARTEIRA} WHERE k.id = $1`, [novo.id]);
    await registrarAuditoria({ usuario: u, acao: 'carteira.criar', entidade: 'carteira', entidadeId: novo.id, depois: { nome: d.nome, tipo: d.tipo }, req });
    return [201, { carteira: completo, repasses: [] }];
  }

  if ((r = caminho.match(/^\/api\/carteiras\/(\d+)$/))) {
    const id = Number(r[1]);
    const atual = await linha(`${SELECT_CARTEIRA} WHERE k.id = $1`, [id]);
    if (!atual) falha(404, 'Carteira não encontrada.');
    await exigirFaturar(u);
    if (m === 'GET') {
      return [200, { carteira: atual, repasses: await carregarRepasses(id), ...(await carregarFicha(id)) }];
    }
    if (m === 'PATCH') {
      const d = dadosCarteira(corpo, true);
      if (corpo.carteira_pai_id !== undefined) {
        const paiId = corpo.carteira_pai_id === null ? null : inteiro(corpo.carteira_pai_id, { campo: 'a carteira-mãe' });
        if (paiId === id) falha(400, 'Uma carteira não pode ser mãe dela mesma.');
        if (paiId && !(await linha('SELECT 1 FROM carteiras WHERE id = $1', [paiId]))) falha(400, 'Carteira-mãe não encontrada.');
        d.carteira_pai_id = paiId;
      }
      if (corpo.ativa !== undefined) d.ativa = !!corpo.ativa;
      const campos = Object.keys(d);
      if (!campos.length) falha(400, 'Nada para alterar.');
      const sets = campos.map((c, i) => `${c} = $${i + 2}`);
      await query(`UPDATE carteiras SET ${sets.join(', ')}, atualizado_em = now() WHERE id = $1`, [id, ...campos.map((c) => d[c])])
        .catch((e) => { if (e.code === '23505') falha(409, 'Já existe uma carteira com esse nome.'); throw e; });
      const depois = await linha(`${SELECT_CARTEIRA} WHERE k.id = $1`, [id]);
      await registrarAuditoria({ usuario: u, acao: 'carteira.editar', entidade: 'carteira', entidadeId: id, antes: atual, depois, req });
      return [200, { carteira: depois, repasses: await carregarRepasses(id) }];
    }
    if (m === 'DELETE') {
      if (atual.clientes_qtd > 0) falha(409, `Mude os ${atual.clientes_qtd} cliente(s) desta carteira para outra antes de apagar.`);
      await query('DELETE FROM carteiras WHERE id = $1', [id]);
      await registrarAuditoria({ usuario: u, acao: 'carteira.apagar', entidade: 'carteira', entidadeId: id, antes: { nome: atual.nome }, req });
      return [200, { ok: true }];
    }
  }

  // ---------- repasses: quem recebe que fatia do que entra nesta carteira ----------
  if ((r = caminho.match(/^\/api\/carteiras\/(\d+)\/repasses$/)) && m === 'POST') {
    await exigirFaturar(u);
    const carteiraId = Number(r[1]);
    if (!(await linha('SELECT 1 FROM carteiras WHERE id = $1', [carteiraId]))) falha(404, 'Carteira não encontrada.');
    const tipo = opcao(corpo.tipo, TIPOS_REPASSE, { campo: 'o tipo de repasse', padrao: 'equipe' });
    const usuarioId = inteiro(corpo.usuario_id, { campo: 'a pessoa da equipe' });
    if (usuarioId && !(await linha('SELECT 1 FROM usuarios WHERE id = $1 AND ativo', [usuarioId]))) falha(400, 'Pessoa da equipe não encontrada.');
    const nome = texto(corpo.nome, { campo: 'o nome', max: 120 }) || null;
    if (!usuarioId && !nome) falha(400, 'Informe a pessoa da equipe ou um nome (para parceiro externo).');
    const percentual = decimal(corpo.percentual, { campo: 'o percentual', min: 0.01, max: 100 });
    if (percentual === null) falha(400, 'Informe o percentual.');
    const novo = await transacao(async () => {
      const soma = await somaPercentuaisAtivos(carteiraId);
      if (soma + percentual > 100.001) falha(400, `Os percentuais desta carteira já somam ${soma.toFixed(2)}%. Sobram ${(100 - soma).toFixed(2)}%.`);
      return linha(
        `INSERT INTO carteira_repasses (carteira_id, usuario_id, nome, tipo, percentual) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [carteiraId, usuarioId || null, nome, tipo, percentual],
      );
    });
    const completo = await linha(`${SELECT_REPASSE} WHERE r.id = $1`, [novo.id]);
    await registrarAuditoria({ usuario: u, acao: 'carteira.repasse.criar', entidade: 'carteira', entidadeId: carteiraId, depois: { repasse_id: novo.id, nome: nome || completo.usuario_nome, percentual }, req });
    return [201, { repasse: completo }];
  }

  if ((r = caminho.match(/^\/api\/carteiras\/(\d+)\/repasses\/(\d+)$/))) {
    await exigirFaturar(u);
    const carteiraId = Number(r[1]);
    const repasseId = Number(r[2]);
    const atual = await linha(`${SELECT_REPASSE} WHERE r.id = $1 AND r.carteira_id = $2`, [repasseId, carteiraId]);
    if (!atual) falha(404, 'Repasse não encontrado.');
    if (m === 'PATCH') {
      const sets = [];
      const vals = [repasseId];
      if (corpo.percentual !== undefined) {
        const percentual = decimal(corpo.percentual, { campo: 'o percentual', min: 0.01, max: 100 });
        if (percentual === null) falha(400, 'Percentual inválido.');
        await transacao(async () => {
          const soma = await somaPercentuaisAtivos(carteiraId, repasseId);
          if (soma + percentual > 100.001) falha(400, `Os percentuais desta carteira já somam ${soma.toFixed(2)}%. Sobram ${(100 - soma).toFixed(2)}%.`);
        });
        vals.push(percentual);
        sets.push(`percentual = $${vals.length}`);
      }
      if (corpo.nome !== undefined) { vals.push(texto(corpo.nome, { campo: 'o nome', max: 120 }) || null); sets.push(`nome = $${vals.length}`); }
      if (corpo.tipo !== undefined) { vals.push(opcao(corpo.tipo, TIPOS_REPASSE, { campo: 'o tipo de repasse' })); sets.push(`tipo = $${vals.length}`); }
      if (corpo.ativo !== undefined) { vals.push(!!corpo.ativo); sets.push(`ativo = $${vals.length}`); }
      if (!sets.length) falha(400, 'Nada para alterar.');
      sets.push('atualizado_em = now()');
      await query(`UPDATE carteira_repasses SET ${sets.join(', ')} WHERE id = $1`, vals);
      const depois = await linha(`${SELECT_REPASSE} WHERE r.id = $1`, [repasseId]);
      await registrarAuditoria({ usuario: u, acao: 'carteira.repasse.editar', entidade: 'carteira', entidadeId: carteiraId, antes: atual, depois, req });
      return [200, { repasse: depois }];
    }
    if (m === 'DELETE') {
      await query('DELETE FROM carteira_repasses WHERE id = $1', [repasseId]);
      await registrarAuditoria({ usuario: u, acao: 'carteira.repasse.apagar', entidade: 'carteira', entidadeId: carteiraId, antes: { nome: atual.nome || atual.usuario_nome, percentual: Number(atual.percentual) }, req });
      return [200, { ok: true }];
    }
  }

  // ---------- repasses calculados: o que ficou a pagar/pago a cada parte a cada pagamento recebido ----------
  if (caminho === '/api/repasses' && m === 'GET') {
    await exigirFaturar(u);
    const vals = [];
    const where = [];
    const carteiraId = inteiro(params.get('carteira'), { campo: 'carteira' });
    if (carteiraId) {
      vals.push(carteiraId);
      where.push(`c.carteira_id = $${vals.length}`);
    }
    const sit = opcao(params.get('situacao'), [...SITUACOES_REPASSE, 'todos'], { campo: 'situação', padrao: 'todos' });
    if (sit !== 'todos') { vals.push(sit); where.push(`rp.situacao = $${vals.length}`); }
    const de = data(params.get('de'), { campo: 'data inicial' });
    if (de) { vals.push(de); where.push(`rp.criado_em::date >= $${vals.length}`); }
    const ate = data(params.get('ate'), { campo: 'data final' });
    if (ate) { vals.push(ate); where.push(`rp.criado_em::date <= $${vals.length}`); }
    const linhasRepasse = await linhas(
      `SELECT rp.*, pg.data_pagamento, pg.honorario_id, h.cliente_id, cl.nome AS cliente_nome, c.id AS carteira_id, c.nome AS carteira_nome
       FROM honorarios_pagamentos_repasses rp
       JOIN honorarios_pagamentos pg ON pg.id = rp.pagamento_id
       JOIN honorarios h ON h.id = pg.honorario_id
       JOIN clientes cl ON cl.id = h.cliente_id
       LEFT JOIN carteira_repasses cr ON cr.id = rp.carteira_repasse_id
       LEFT JOIN carteiras c ON c.id = cr.carteira_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY rp.situacao = 'a_pagar' DESC, pg.data_pagamento DESC, rp.id DESC LIMIT 500`,
      vals,
    );
    const resumo = linhasRepasse.reduce((acc, x) => {
      const campo = x.situacao === 'pago' ? 'pago_centavos' : 'a_pagar_centavos';
      acc[campo] = (acc[campo] || 0) + Number(x.valor_centavos);
      return acc;
    }, { a_pagar_centavos: 0, pago_centavos: 0 });
    return [200, { repasses: linhasRepasse, resumo }];
  }

  if ((r = caminho.match(/^\/api\/repasses\/(\d+)$/)) && m === 'PATCH') {
    await exigirFaturar(u);
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM honorarios_pagamentos_repasses WHERE id = $1', [id]);
    if (!atual) falha(404, 'Repasse não encontrado.');
    const situacao = opcao(corpo.situacao, SITUACOES_REPASSE, { campo: 'situação', obrigatorio: true });
    await query(
      `UPDATE honorarios_pagamentos_repasses SET situacao = $2, pago_em = ${situacao === 'pago' ? 'now()' : 'NULL'} WHERE id = $1`,
      [id, situacao],
    );
    const depois = await linha('SELECT * FROM honorarios_pagamentos_repasses WHERE id = $1', [id]);
    await registrarAuditoria({ usuario: u, acao: 'carteira.repasse_pagamento.editar', entidade: 'carteira', entidadeId: atual.carteira_repasse_id, antes: { situacao: atual.situacao }, depois: { situacao: depois.situacao }, req });
    return [200, { repasse: depois }];
  }

  return null;
}

/** Chamada por rotas-honorarios.js dentro da MESMA transação do pagamento: calcula e grava o repasse de cada parte
 *  da carteira do cliente, no percentual configurado NAQUELE momento (é um retrato — mudar o percentual depois não
 *  mexe em repasses já calculados). Sem carteira (cliente sem carteira, ou carteira sem partes configuradas): nada
 *  a fazer, silenciosamente — carteiras continuam opcionais. */
export async function calcularRepassesDoPagamento({ pagamentoId, clienteId, valorCentavos }) {
  const cliente = await linha('SELECT carteira_id FROM clientes WHERE id = $1', [clienteId]);
  if (!cliente?.carteira_id) return [];
  const partes = await linhas('SELECT id, nome, usuario_id, percentual FROM carteira_repasses WHERE carteira_id = $1 AND ativo', [cliente.carteira_id]);
  if (!partes.length) return [];
  const nomes = new Map();
  for (const p of partes) if (p.usuario_id && !p.nome) nomes.set(p.usuario_id, (await linha('SELECT nome FROM usuarios WHERE id = $1', [p.usuario_id]))?.nome);
  const criados = [];
  for (const p of partes) {
    const valor = Math.round((valorCentavos * Number(p.percentual)) / 100);
    if (valor <= 0) continue;
    const nome = p.nome || nomes.get(p.usuario_id) || 'Equipe';
    const novo = await linha(
      `INSERT INTO honorarios_pagamentos_repasses (pagamento_id, carteira_repasse_id, nome, percentual, valor_centavos)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [pagamentoId, p.id, nome, p.percentual, valor],
    );
    criados.push(novo);
  }
  return criados;
}
