-- Explicit, prospective classifications only. Existing companies and items remain unconfigured.
ALTER TABLE "configuracoes_fiscais_empresas" ADD COLUMN "nfceRtcConfig" JSONB;
ALTER TABLE "configuracoes_fiscais_itens" ADD COLUMN "nfceRtcItem" JSONB;
