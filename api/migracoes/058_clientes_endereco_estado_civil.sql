-- Cadastro de cliente mais completo (pedido da Letícia): endereço estruturado (logradouro, número e CEP
-- em campos separados, em vez de uma linha só) e estado civil / RG da pessoa física.
-- O campo "endereco" (uma linha só) continua existindo e sendo preenchido automaticamente a partir dos campos
-- novos: é o que as petições, o WhatsApp e a exportação de dados (LGPD) já usam, então nada quebra.

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS logradouro text;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS cep text;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS estado_civil text;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS rg text;
