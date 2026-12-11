-- Caso ligado a honorários e a uma pasta de documentos (pedido da Letícia, parte 2 de #58):
--   • "honorarios" ganha caso_id: ao criar o caso já dá para registrar o combinado (valor, modalidade, parcelas,
--     % de êxito), em vez de cadastrar o honorário solto depois, sem ligação nenhuma com o caso.
--   • "casos" ganha pasta_documentos_url: um link (Google Drive ou outro) para a pasta de documentos do caso.
-- Nada obrigatório: um caso sem honorário e sem pasta continua funcionando como hoje.

ALTER TABLE honorarios ADD COLUMN IF NOT EXISTS caso_id integer;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'honorarios_caso_fk') THEN
    ALTER TABLE honorarios ADD CONSTRAINT honorarios_caso_fk FOREIGN KEY (conta_id, caso_id) REFERENCES casos (conta_id, id) ON DELETE SET NULL (caso_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS honorarios_caso ON honorarios (conta_id, caso_id) WHERE caso_id IS NOT NULL;

ALTER TABLE casos ADD COLUMN IF NOT EXISTS pasta_documentos_url text;
