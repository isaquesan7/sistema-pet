-- NFC-e native foundation. Additive; no activation, credentials, numbering or
-- updates to historic sales/documents. CRT backfill touches only the new field.
ALTER TYPE "StatusDocumentoFiscal" ADD VALUE IF NOT EXISTS 'CONTINGENCIA';

ALTER TABLE "configuracoes_fiscais_empresas"
  ADD COLUMN "crt" INTEGER,
  ADD COLUMN "nfceHabilitada" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "nfceMeiSobDemanda" BOOLEAN NOT NULL DEFAULT true;

-- Regime is the existing source of truth, not a second independently editable value.
CREATE FUNCTION pointvet_fiscal_crt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."crt" := CASE NEW."regime"
    WHEN 'MEI' THEN 4 WHEN 'SIMPLES_NACIONAL' THEN 1
    WHEN 'LUCRO_PRESUMIDO' THEN 3 WHEN 'LUCRO_REAL' THEN 3 ELSE NULL END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pointvet_fiscal_crt_sync BEFORE INSERT OR UPDATE OF "regime", "crt"
ON "configuracoes_fiscais_empresas" FOR EACH ROW EXECUTE FUNCTION pointvet_fiscal_crt();
UPDATE "configuracoes_fiscais_empresas" SET "crt" = NULL;
ALTER TABLE "configuracoes_fiscais_empresas"
  ADD CONSTRAINT "fiscal_nfce_regime_supported" CHECK (
    NOT "nfceHabilitada" OR ("crt" IS NOT NULL AND "crt" IN (1,4))
  );

CREATE UNIQUE INDEX "caixas_empresaId_id_key" ON "caixas"("empresaId","id");

CREATE TABLE "credenciais_nfce" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "ambiente" "AmbienteFiscal" NOT NULL,
  "uf" CHAR(2) NOT NULL,
  "certificadoA1Cifrado" BYTEA NOT NULL,
  "senhaA1Cifrada" BYTEA NOT NULL,
  "idCsc" VARCHAR(6) NOT NULL,
  "tokenCscCifrado" BYTEA NOT NULL,
  "versaoChave" VARCHAR(80) NOT NULL,
  "certificadoFingerprint" CHAR(64) NOT NULL,
  "certificadoValidoAte" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "credenciais_nfce_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "credenciais_nfce_empresa_fkey" FOREIGN KEY ("organizacaoId","empresaId")
    REFERENCES "empresas"("organizacaoId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "credenciais_nfce_uf_check" CHECK ("uf" IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  CONSTRAINT "credenciais_nfce_envelope_check" CHECK (
    octet_length("certificadoA1Cifrado") > 28 AND octet_length("senhaA1Cifrada") >= 28
    AND octet_length("tokenCscCifrado") > 28 AND length(trim("versaoChave")) > 0
    AND "certificadoFingerprint" ~ '^[0-9a-f]{64}$'
    AND "idCsc" ~ '^[0-9]{1,6}$' AND "idCsc" !~ '^0+$'
  )
);
CREATE UNIQUE INDEX "credenciais_nfce_empresaId_ambiente_key" ON "credenciais_nfce"("empresaId","ambiente");
CREATE INDEX "credenciais_nfce_organizacaoId_empresaId_idx" ON "credenciais_nfce"("organizacaoId","empresaId");

CREATE TABLE "series_nfce_caixas" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "caixaId" TEXT NOT NULL,
  "ambiente" "AmbienteFiscal" NOT NULL,
  "serieNfce" INTEGER NOT NULL,
  "ultimoNumeroNfce" INTEGER NOT NULL DEFAULT 0,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "series_nfce_caixas_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "series_nfce_empresa_fkey" FOREIGN KEY ("organizacaoId","empresaId")
    REFERENCES "empresas"("organizacaoId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "series_nfce_caixa_fkey" FOREIGN KEY ("empresaId","caixaId")
    REFERENCES "caixas"("empresaId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "series_nfce_valid_range" CHECK ("serieNfce" >= 0 AND "serieNfce" <= 889 AND "ultimoNumeroNfce" >= 0 AND "ultimoNumeroNfce" <= 999999999)
);
CREATE UNIQUE INDEX "series_nfce_caixas_empresaId_ambiente_serieNfce_key" ON "series_nfce_caixas"("empresaId","ambiente","serieNfce");
CREATE INDEX "series_nfce_caixas_empresaId_ambiente_caixaId_idx" ON "series_nfce_caixas"("empresaId","ambiente","caixaId");
CREATE UNIQUE INDEX "series_nfce_caixas_terminal_ativo_key" ON "series_nfce_caixas"("empresaId","ambiente","caixaId") WHERE "ativo";
CREATE UNIQUE INDEX "series_nfce_caixas_empresaId_ambiente_id_key" ON "series_nfce_caixas"("empresaId","ambiente","id");
CREATE INDEX "series_nfce_caixas_organizacaoId_empresaId_idx" ON "series_nfce_caixas"("organizacaoId","empresaId");

-- Never reset or transfer a used series, even if the last number was imported
-- from a previous issuer and no corresponding documents exist in PointVet.
CREATE FUNCTION pointvet_nfce_serie_proteger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."ultimoNumeroNfce" > 0 THEN RAISE EXCEPTION 'NFCE_SERIE_JA_UTILIZADA' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;
  IF NEW."ultimoNumeroNfce" < OLD."ultimoNumeroNfce" OR
    (OLD."ultimoNumeroNfce" > 0 AND (NEW."id",NEW."organizacaoId",NEW."empresaId",NEW."caixaId",NEW."ambiente",NEW."serieNfce")
     IS DISTINCT FROM (OLD."id",OLD."organizacaoId",OLD."empresaId",OLD."caixaId",OLD."ambiente",OLD."serieNfce")) THEN
    RAISE EXCEPTION 'NFCE_SERIE_JA_UTILIZADA' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pointvet_nfce_serie_guard BEFORE UPDATE OR DELETE ON "series_nfce_caixas"
FOR EACH ROW EXECUTE FUNCTION pointvet_nfce_serie_proteger();

CREATE TABLE "inutilizacoes_nfce" (
  "id" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "ambiente" "AmbienteFiscal" NOT NULL,
  "serieNfceId" TEXT NOT NULL,
  "ano" INTEGER NOT NULL,
  "numeroInicial" INTEGER NOT NULL,
  "numeroFinal" INTEGER NOT NULL,
  "motivo" VARCHAR(255) NOT NULL,
  "status" "StatusDocumentoFiscal" NOT NULL DEFAULT 'PENDENTE',
  "protocolo" TEXT,
  "cStat" INTEGER,
  "respostaSefaz" JSONB,
  "xmlUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inutilizacoes_nfce_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inutilizacoes_nfce_serie_fkey" FOREIGN KEY ("empresaId","ambiente","serieNfceId")
    REFERENCES "series_nfce_caixas"("empresaId","ambiente","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "inutilizacoes_nfce_range_check" CHECK (
    "ano" >= 2000 AND "ano" <= 2099 AND "numeroInicial" >= 1 AND "numeroInicial" <= 999999999
    AND "numeroFinal" >= "numeroInicial" AND "numeroFinal" <= 999999999 AND length(trim("motivo")) >= 15
  )
);
CREATE UNIQUE INDEX "inutilizacoes_nfce_faixa_key"
  ON "inutilizacoes_nfce"("serieNfceId","ano","numeroInicial","numeroFinal");
CREATE INDEX "inutilizacoes_nfce_empresaId_ambiente_status_idx" ON "inutilizacoes_nfce"("empresaId","ambiente","status");

ALTER TABLE "documentos_fiscais"
  ADD COLUMN "nfceSerieId" TEXT,
  ADD COLUMN "nfceNumero" INTEGER,
  ADD COLUMN "nfceTipoEmissao" INTEGER,
  ADD COLUMN "nfceCStat" INTEGER,
  ADD COLUMN "nfceXmlAssinadoRef" TEXT,
  ADD COLUMN "nfceXmlSha256" CHAR(64),
  ADD COLUMN "nfceProximaTentativaEm" TIMESTAMP(3),
  ADD CONSTRAINT "documentos_fiscais_nfce_serie_fkey" FOREIGN KEY ("empresaId","ambiente","nfceSerieId")
    REFERENCES "series_nfce_caixas"("empresaId","ambiente","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "documentos_fiscais_nfce_numero_check" CHECK (
    ("nfceSerieId" IS NULL AND "nfceNumero" IS NULL AND "nfceTipoEmissao" IS NULL)
    OR ("tipo"='NFCE' AND NOT "simulado" AND "vendaId" IS NOT NULL
      AND "nfceSerieId" IS NOT NULL AND "nfceNumero" IS NOT NULL AND "nfceNumero" >= 1 AND "nfceNumero" <= 999999999
      AND "nfceTipoEmissao" IS NOT NULL AND "nfceTipoEmissao" IN (1,9)
      AND "numero" IS NOT NULL AND "numero" = "nfceNumero"::text)
  ),
  ADD CONSTRAINT "documentos_fiscais_nfce_chave_check" CHECK (
    "nfceSerieId" IS NULL OR "chave" IS NULL OR "chave" ~ '^[0-9]{44}$'
  ),
  ADD CONSTRAINT "documentos_fiscais_nfce_autorizado_check" CHECK (
    "nfceSerieId" IS NULL OR "status" <> 'AUTORIZADO' OR
    ("chave" IS NOT NULL AND "protocolo" IS NOT NULL AND length("protocolo") > 0
     AND "xmlUrl" IS NOT NULL AND length("xmlUrl") > 0 AND "nfceXmlSha256" IS NOT NULL)
  ),
  ADD CONSTRAINT "documentos_fiscais_nfce_xml_hash_check" CHECK (
    "nfceXmlSha256" IS NULL OR "nfceXmlSha256" ~ '^[0-9a-f]{64}$'
  );
CREATE UNIQUE INDEX "documentos_fiscais_nfceSerieId_nfceNumero_key"
  ON "documentos_fiscais"("nfceSerieId","nfceNumero");
-- Indexes only for native records; no new uniqueness constraint on legacy docs.
CREATE UNIQUE INDEX "documentos_fiscais_nfce_chave_ambiente_key"
  ON "documentos_fiscais"("ambiente","chave") WHERE "nfceSerieId" IS NOT NULL AND "chave" IS NOT NULL;
CREATE UNIQUE INDEX "documentos_fiscais_nfce_venda_ativa_key"
  ON "documentos_fiscais"("empresaId","ambiente","vendaId") WHERE "nfceSerieId" IS NOT NULL AND "status" <> 'CANCELADO';
CREATE INDEX "documentos_fiscais_nfce_fila_idx"
  ON "documentos_fiscais"("empresaId","ambiente","status","nfceProximaTentativaEm");

-- Preserve identity of every reserved number, even after rejection or cancellation.
CREATE FUNCTION pointvet_nfce_documento_proteger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."nfceSerieId" IS NULL THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'NFCE_NUMERO_JA_RESERVADO' USING ERRCODE='23514'; END IF;
  IF (NEW."empresaId",NEW."vendaId",NEW."ambiente",NEW."tipo",NEW."nfceSerieId",NEW."nfceNumero",NEW."serie")
     IS DISTINCT FROM (OLD."empresaId",OLD."vendaId",OLD."ambiente",OLD."tipo",OLD."nfceSerieId",OLD."nfceNumero",OLD."serie") THEN
    RAISE EXCEPTION 'NFCE_NUMERO_JA_RESERVADO' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pointvet_nfce_documento_guard BEFORE UPDATE OR DELETE ON "documentos_fiscais"
FOR EACH ROW EXECUTE FUNCTION pointvet_nfce_documento_proteger();

-- Validate the native reservation link independently of the application.
CREATE FUNCTION pointvet_nfce_documento_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."nfceSerieId" IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM "vendas" v WHERE v."id"=NEW."vendaId" AND v."empresaId"=NEW."empresaId") OR
       NOT EXISTS (SELECT 1 FROM "series_nfce_caixas" s WHERE s."id"=NEW."nfceSerieId"
         AND s."empresaId"=NEW."empresaId" AND s."ambiente"=NEW."ambiente"
         AND s."serieNfce"::text=NEW."serie" AND s."ultimoNumeroNfce">=NEW."nfceNumero") THEN
      RAISE EXCEPTION 'NFCE_VINCULO_INVALIDO' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pointvet_nfce_documento_validate BEFORE INSERT OR UPDATE OF "nfceSerieId","nfceNumero","serie","empresaId","vendaId","ambiente"
ON "documentos_fiscais" FOR EACH ROW EXECUTE FUNCTION pointvet_nfce_documento_validar();

-- Reservation is atomic and idempotent. Called only by the native adapter
-- after the sale/payment transaction commits, never by checkout or legacy routes.
-- No external request, signing, authorization or cancellation occurs here.
CREATE FUNCTION pointvet_nfce_reservar_numero(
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
  UPDATE "documentos_fiscais" SET "nfceSerieId"=serie."id","nfceNumero"=reservado,"nfceTipoEmissao"=1,
    "numero"=reservado::text,"serie"=serie."serieNfce"::text,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=doc."id";
  RETURN reservado;
END;
$$;
