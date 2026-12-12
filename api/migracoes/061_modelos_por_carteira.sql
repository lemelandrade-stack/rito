-- Modelos de peça (timbrado) por carteira: uma parceria como a Advocacia Rabelo tem o timbrado dela, diferente do
-- timbrado padrão do escritório da Letícia. Em vez de um sistema novo, o modelo .docx importado em "Modelos de
-- Peça" ganha uma carteira dona (nula = modelo geral do escritório, como já era).
ALTER TABLE pecas_modelos ADD COLUMN carteira_id integer;
ALTER TABLE pecas_modelos ADD FOREIGN KEY (conta_id, carteira_id) REFERENCES carteiras (conta_id, id) ON DELETE SET NULL (carteira_id);
CREATE INDEX pecas_modelos_carteira ON pecas_modelos (conta_id, carteira_id) WHERE carteira_id IS NOT NULL;
