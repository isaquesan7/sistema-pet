-- Additive, only explicitly requested native BA homologation documents.
ALTER TABLE "documentos_fiscais"
 ADD COLUMN "nfceContingenciaMotivo" TEXT,
 ADD COLUMN "nfceContingenciaPreparadaEm" TIMESTAMP(3),
 ADD CONSTRAINT "documentos_fiscais_nfce_contingencia_check" CHECK (
  ("nfceContingenciaMotivo" IS NULL AND "nfceContingenciaPreparadaEm" IS NULL AND "nfceTipoEmissao" IS DISTINCT FROM 9)
  OR ("nfceContingenciaMotivo" IS NOT NULL AND length(btrim("nfceContingenciaMotivo")) BETWEEN 15 AND 255
    AND "tipo"='NFCE' AND "provedorReferencia"='POINTVET-NFCE' AND NOT "simulado" AND "ambiente"='HOMOLOGACAO'
    AND ("nfceTipoEmissao" IS NULL OR "nfceTipoEmissao"=9)
    AND ("nfceContingenciaPreparadaEm" IS NULL OR ("nfceTipoEmissao"=9 AND "nfceXmlAssinadoRef" IS NOT NULL AND "chave" IS NOT NULL))
  )
 );
CREATE OR REPLACE FUNCTION pointvet_nfce_documento_proteger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."nfceSerieId" IS NULL THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'NFCE_NUMERO_JA_RESERVADO' USING ERRCODE='23514'; END IF;
  IF (NEW."empresaId",NEW."vendaId",NEW."ambiente",NEW."tipo",NEW."nfceSerieId",NEW."nfceNumero",NEW."serie",NEW."nfceTipoEmissao",NEW."nfceContingenciaMotivo")
     IS DISTINCT FROM (OLD."empresaId",OLD."vendaId",OLD."ambiente",OLD."tipo",OLD."nfceSerieId",OLD."nfceNumero",OLD."serie",OLD."nfceTipoEmissao",OLD."nfceContingenciaMotivo") THEN
    RAISE EXCEPTION 'NFCE_NUMERO_JA_RESERVADO' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION pointvet_nfce_reservar_numero(
  p_organizacao TEXT, p_empresa TEXT, p_caixa TEXT, p_documento TEXT
) RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE doc "documentos_fiscais"%ROWTYPE; serie "series_nfce_caixas"%ROWTYPE; reservado INTEGER;
BEGIN
  SELECT d.* INTO doc FROM "documentos_fiscais" d
    JOIN "empresas" e ON e."id"=d."empresaId"
    WHERE d."id"=p_documento AND d."empresaId"=p_empresa AND e."organizacaoId"=p_organizacao
      AND d."tipo"='NFCE' AND NOT d."simulado"
    FOR UPDATE OF d;
  IF NOT FOUND THEN RAISE EXCEPTION 'NFCE_DOCUMENTO_INVALIDO'; END IF;
  IF doc."nfceSerieId" IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM "series_nfce_caixas" s
      WHERE s."id"=doc."nfceSerieId" AND s."organizacaoId"=p_organizacao
        AND s."empresaId"=p_empresa AND s."caixaId"=p_caixa) THEN
      RAISE EXCEPTION 'NFCE_CAIXA_DIVERGENTE';
    END IF;
    RETURN doc."nfceNumero";
  END IF;
  IF doc."status" <> 'PENDENTE' OR doc."numero" IS NOT NULL OR doc."chave" IS NOT NULL OR doc."protocolo" IS NOT NULL
    OR NOT EXISTS (SELECT 1 FROM "vendas" v WHERE v."id"=doc."vendaId" AND v."empresaId"=p_empresa AND v."status"='FINALIZADA') THEN
    RAISE EXCEPTION 'NFCE_DOCUMENTO_NAO_RESERVAVEL';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "configuracoes_fiscais_empresas" c
    WHERE c."empresaId"=p_empresa AND c."nfceHabilitada" AND c."ambiente"=doc."ambiente") THEN
    RAISE EXCEPTION 'NFCE_DESABILITADA';
  END IF;
  SELECT s.* INTO serie FROM "series_nfce_caixas" s
    JOIN "caixas" c ON c."id"=s."caixaId" AND c."empresaId"=s."empresaId"
    WHERE s."organizacaoId"=p_organizacao AND s."empresaId"=p_empresa AND s."caixaId"=p_caixa
      AND s."ambiente"=doc."ambiente" AND s."ativo" AND c."ativo"
    FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'NFCE_SERIE_NAO_CONFIGURADA'; END IF;
  IF serie."ultimoNumeroNfce" >= 999999999 THEN RAISE EXCEPTION 'NFCE_SERIE_ESGOTADA'; END IF;
  reservado := serie."ultimoNumeroNfce" + 1;
  IF EXISTS (SELECT 1 FROM "inutilizacoes_nfce" i WHERE i."serieNfceId"=serie."id"
    AND reservado BETWEEN i."numeroInicial" AND i."numeroFinal" AND i."status"<>'REJEITADO') THEN
    RAISE EXCEPTION 'NFCE_NUMERO_EM_INUTILIZACAO';
  END IF;
  UPDATE "series_nfce_caixas" SET "ultimoNumeroNfce"=reservado,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=serie."id";
  UPDATE "documentos_fiscais" SET "nfceSerieId"=serie."id","nfceNumero"=reservado,"nfceTipoEmissao"=CASE WHEN doc."nfceContingenciaMotivo" IS NULL THEN 1 ELSE 9 END,
    "numero"=reservado::text,"serie"=serie."serieNfce"::text,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=doc."id";
  RETURN reservado;
END;
$$;
