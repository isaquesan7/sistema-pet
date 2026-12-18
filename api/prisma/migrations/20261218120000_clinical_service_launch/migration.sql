-- Preserve all legacy clinical and commercial rows. No inferred historical links.
ALTER TABLE "exames_clinicos" ADD COLUMN "procedimentoId" TEXT;
ALTER TABLE "procedimentos_clinicos" ADD COLUMN "chaveLancamento" TEXT, ADD COLUMN "hashLancamento" TEXT;
CREATE UNIQUE INDEX "exames_clinicos_procedimentoId_key" ON "exames_clinicos"("procedimentoId");
CREATE UNIQUE INDEX "procedimento_clinico_lancamento_key" ON "procedimentos_clinicos"("atendimentoId", "chaveLancamento");
ALTER TABLE "exames_clinicos" ADD CONSTRAINT "exames_clinicos_procedimentoId_fkey" FOREIGN KEY ("procedimentoId") REFERENCES "procedimentos_clinicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
