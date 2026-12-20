-- New visits are linked to their originating clinical record; legacy visits stay unchanged.
ALTER TABLE "atendimentos_clinicos" ADD COLUMN "retornoOrigemId" TEXT, ADD COLUMN "chaveRetorno" TEXT;
CREATE INDEX "atendimentos_clinicos_retornoOrigemId_idx" ON "atendimentos_clinicos"("retornoOrigemId");
CREATE UNIQUE INDEX "atendimento_retorno_chave_key" ON "atendimentos_clinicos"("retornoOrigemId","chaveRetorno");
ALTER TABLE "atendimentos_clinicos" ADD CONSTRAINT "atendimentos_clinicos_retornoOrigemId_fkey" FOREIGN KEY ("retornoOrigemId") REFERENCES "atendimentos_clinicos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
