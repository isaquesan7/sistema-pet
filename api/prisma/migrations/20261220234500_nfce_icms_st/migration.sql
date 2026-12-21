-- No retroactive classification or assumed tax values.
ALTER TABLE "configuracoes_fiscais_itens" ADD COLUMN "nfceIcmsSt" JSONB;
