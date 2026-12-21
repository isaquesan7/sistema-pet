-- No historical sale is opted in. The native worker does not backfill old sales.
ALTER TABLE "vendas" ADD COLUMN "nfceAutoPendente" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "nfceAutoAtivacao" TEXT;
ALTER TABLE "configuracoes_fiscais_empresas" ADD COLUMN "nfceAutoAtivacao" TEXT;
CREATE INDEX "vendas_nfce_auto_pendente_idx" ON "vendas" ("empresaId","finalizadaEm","id") WHERE "nfceAutoPendente";
CREATE FUNCTION pointvet_nfce_capture_intent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" = 'FINALIZADA' AND (TG_OP = 'INSERT' OR OLD."status" IS DISTINCT FROM NEW."status") THEN
    NEW."nfceAutoAtivacao" := (
      SELECT f."nfceAutoAtivacao" FROM "configuracoes_fiscais_empresas" f JOIN "empresas" e ON e."id"=f."empresaId"
      WHERE f."empresaId"=NEW."empresaId" AND e."ativo" AND e."estado"='BA'
        AND f."nfceHabilitada" AND f."ambiente"='HOMOLOGACAO' AND f."emissaoAutomaticaVenda"
        AND f."nfceAutoAtivacao" IS NOT NULL AND f."tipoDocumentoPadrao"='NFCE' AND (f."crt"=1 OR (f."crt"=4 AND NOT f."nfceMeiSobDemanda"))
    );
    NEW."nfceAutoPendente" := NEW."nfceAutoAtivacao" IS NOT NULL;
  ELSIF NEW."status" <> 'FINALIZADA' THEN
    NEW."nfceAutoPendente" := false;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER vendas_nfce_capture_intent BEFORE INSERT OR UPDATE OF "status" ON "vendas"
  FOR EACH ROW EXECUTE FUNCTION pointvet_nfce_capture_intent();
