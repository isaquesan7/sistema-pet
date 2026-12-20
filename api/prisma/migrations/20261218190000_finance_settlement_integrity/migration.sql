-- Additive settlement reversal metadata; original monetary entries remain immutable.
ALTER TYPE "OrigemConciliacaoFinanceira" ADD VALUE 'ESTORNO_BAIXA_TITULO';
ALTER TABLE "baixas_financeiras"
 ADD COLUMN "chaveOperacao" VARCHAR(100),
 ADD COLUMN "fingerprintOperacao" VARCHAR(64),
 ADD COLUMN "estornadoEm" TIMESTAMP(3),
 ADD COLUMN "estornadoPorId" TEXT,
 ADD COLUMN "motivoEstorno" VARCHAR(250);
ALTER TABLE "baixas_financeiras" ADD CONSTRAINT "baixas_financeiras_estornadoPorId_fkey" FOREIGN KEY ("estornadoPorId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "baixas_financeiras_tituloId_chaveOperacao_key" ON "baixas_financeiras"("tituloId", "chaveOperacao");
CREATE INDEX "baixas_financeiras_estornadoEm_idx" ON "baixas_financeiras"("estornadoEm");
ALTER TABLE "baixas_financeiras" ADD CONSTRAINT "baixas_financeiras_estorno_metadata_check" CHECK (
 ("estornadoEm" IS NULL AND "estornadoPorId" IS NULL AND "motivoEstorno" IS NULL)
 OR ("estornadoEm" IS NOT NULL AND "estornadoPorId" IS NOT NULL AND "motivoEstorno" IS NOT NULL AND char_length(trim("motivoEstorno")) >= 3)
);
