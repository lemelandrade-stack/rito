-- Carteiras (pedido da Letícia): agrupam clientes por frente de trabalho — o escritório dela mesma, uma parceria
-- com outro escritório, a Defensoria, etc. — cada uma com seu próprio percentual de repasse: quem recebe uma fatia
-- do que entra (o responsável da carteira, a equipe, ou um parceiro externo sem login no Rito).
-- Toda conta já ganha uma carteira "Meu escritório" e todo cliente existente é ligado a ela, para que nada mude
-- visualmente para quem nunca precisar de mais de uma carteira.

CREATE TABLE carteiras (
  id                    serial PRIMARY KEY,
  conta_id              integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  nome                  text NOT NULL,
  tipo                  text NOT NULL DEFAULT 'propria' CHECK (tipo IN ('propria', 'parceria', 'defensoria', 'outro')),
  cor                   text,
  descricao             text,
  carteira_pai_id       integer,                     -- sub-carteira (ex.: "MAIRA" dentro de "Advocacia Rabelo")
  pasta_documentos_url  text,
  ativa                 boolean NOT NULL DEFAULT true,
  criado_por            integer,
  criado_em             timestamptz NOT NULL DEFAULT now(),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, carteira_pai_id) REFERENCES carteiras (conta_id, id) ON DELETE SET NULL (carteira_pai_id),
  FOREIGN KEY (conta_id, criado_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (criado_por)
);
CREATE UNIQUE INDEX carteiras_nome ON carteiras (conta_id, lower(nome));
ALTER TABLE carteiras ENABLE ROW LEVEL SECURITY;
ALTER TABLE carteiras FORCE ROW LEVEL SECURITY;
CREATE POLICY isolamento ON carteiras USING (conta_id = conta_atual()) WITH CHECK (conta_id = conta_atual());

-- Quem recebe uma fatia do que entra numa carteira. usuario_id ligado = alguém da equipe (vê o nome por ali);
-- usuario_id nulo = parceiro externo, identificado só pelo nome livre (ex.: "Advocacia Rabelo", "Dra. Maira").
CREATE TABLE carteira_repasses (
  id            serial PRIMARY KEY,
  conta_id      integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  carteira_id   integer NOT NULL,
  usuario_id    integer,
  nome          text,
  tipo          text NOT NULL DEFAULT 'equipe' CHECK (tipo IN ('responsavel_carteira', 'equipe', 'parceiro_externo')),
  percentual    numeric(5,2) NOT NULL CHECK (percentual > 0 AND percentual <= 100),
  ativo         boolean NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  CHECK (usuario_id IS NOT NULL OR nome IS NOT NULL),
  FOREIGN KEY (conta_id, carteira_id) REFERENCES carteiras (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, usuario_id) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (usuario_id)
);
CREATE INDEX carteira_repasses_carteira ON carteira_repasses (conta_id, carteira_id) WHERE ativo;
ALTER TABLE carteira_repasses ENABLE ROW LEVEL SECURITY;
ALTER TABLE carteira_repasses FORCE ROW LEVEL SECURITY;
CREATE POLICY isolamento ON carteira_repasses USING (conta_id = conta_atual()) WITH CHECK (conta_id = conta_atual());

-- Snapshot do repasse no momento em que um pagamento de honorário é baixado: guarda o percentual e o valor
-- daquele momento, para que mudar o percentual configurado depois não altere repasses já calculados (ou já pagos).
CREATE TABLE honorarios_pagamentos_repasses (
  id                  serial PRIMARY KEY,
  conta_id            integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  pagamento_id        integer NOT NULL,
  carteira_repasse_id integer,
  nome                text NOT NULL,
  percentual          numeric(5,2) NOT NULL,
  valor_centavos      integer NOT NULL CHECK (valor_centavos >= 0),
  situacao            text NOT NULL DEFAULT 'a_pagar' CHECK (situacao IN ('a_pagar', 'pago')),
  pago_em             timestamptz,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, pagamento_id) REFERENCES honorarios_pagamentos (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, carteira_repasse_id) REFERENCES carteira_repasses (conta_id, id) ON DELETE SET NULL (carteira_repasse_id)
);
CREATE INDEX repasses_pagamento ON honorarios_pagamentos_repasses (conta_id, pagamento_id);
ALTER TABLE honorarios_pagamentos_repasses ENABLE ROW LEVEL SECURITY;
ALTER TABLE honorarios_pagamentos_repasses FORCE ROW LEVEL SECURITY;
CREATE POLICY isolamento ON honorarios_pagamentos_repasses USING (conta_id = conta_atual()) WITH CHECK (conta_id = conta_atual());

-- Cliente passa a pertencer a uma carteira.
ALTER TABLE clientes ADD COLUMN carteira_id integer;

-- Cria a carteira "Meu escritório" em cada conta já existente e liga todo cliente a ela.
INSERT INTO carteiras (conta_id, nome, tipo)
SELECT id, 'Meu escritório', 'propria' FROM contas;

UPDATE clientes c SET carteira_id = k.id
FROM carteiras k
WHERE k.conta_id = c.conta_id AND k.nome = 'Meu escritório' AND c.carteira_id IS NULL;

ALTER TABLE clientes ADD CONSTRAINT clientes_carteira_fk
  FOREIGN KEY (conta_id, carteira_id) REFERENCES carteiras (conta_id, id) ON DELETE SET NULL (carteira_id);
CREATE INDEX clientes_carteira ON clientes (conta_id, carteira_id) WHERE carteira_id IS NOT NULL;
