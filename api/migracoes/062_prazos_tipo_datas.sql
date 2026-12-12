-- Rito: prazo ganha um "tipo" (fatal ou diligência) e duas datas extras (publicação e prazo interno),
-- para a Agenda mostrar o fluxo completo de prazos (igual ao esquema usado na Minha Mesa) sem mexer
-- no que já existe: "vencimento" continua sendo a data que todo o resto do sistema já usa (radar,
-- cálculo de dias úteis, histórico de adiamento). As colunas novas são só um complemento opcional.

ALTER TABLE prazos ADD COLUMN tipo text NOT NULL DEFAULT 'fatal' CHECK (tipo IN ('fatal', 'diligencia'));
ALTER TABLE prazos ADD COLUMN data_publicacao date;
ALTER TABLE prazos ADD COLUMN prazo_interno date;

CREATE INDEX prazos_publicacao ON prazos (conta_id, data_publicacao) WHERE data_publicacao IS NOT NULL;
CREATE INDEX prazos_interno ON prazos (conta_id, prazo_interno) WHERE prazo_interno IS NOT NULL;
