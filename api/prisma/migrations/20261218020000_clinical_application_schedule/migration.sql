-- Additive: existing vaccinations and deworming records are not rewritten.
ALTER TABLE "vacinas_aplicacoes" ADD COLUMN "chaveAplicacao" TEXT, ADD COLUMN "registroAplicacao" JSONB;
ALTER TABLE "vermifugacoes_aplicacoes" ADD COLUMN "chaveAplicacao" TEXT, ADD COLUMN "registroAplicacao" JSONB;
CREATE UNIQUE INDEX "vacinas_aplicacoes_chaveAplicacao_key" ON "vacinas_aplicacoes"("chaveAplicacao");
CREATE UNIQUE INDEX "vermifugacoes_aplicacoes_chaveAplicacao_key" ON "vermifugacoes_aplicacoes"("chaveAplicacao");
CREATE TABLE "agendamentos_aplicacoes_clinicas" (
  "id" TEXT NOT NULL,
  "chave" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "origemId" TEXT NOT NULL,
  "atendimentoId" TEXT NOT NULL,
  "itemCatalogoId" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "nomeProduto" TEXT NOT NULL,
  "responsavelId" TEXT NOT NULL,
  "responsavelNome" TEXT NOT NULL,
  "observacoes" TEXT,
  "confirmadaEm" TIMESTAMP(3),
  "aplicacaoId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agendamentos_aplicacoes_clinicas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "agendamentos_aplicacoes_clinicas_chave_key" ON "agendamentos_aplicacoes_clinicas"("chave");
CREATE UNIQUE INDEX "agendamentos_aplicacoes_clinicas_atendimentoId_key" ON "agendamentos_aplicacoes_clinicas"("atendimentoId");
CREATE INDEX "agendamentos_aplicacoes_clinicas_origemId_idx" ON "agendamentos_aplicacoes_clinicas"("origemId");
CREATE INDEX "agendamentos_aplicacoes_clinicas_itemCatalogoId_idx" ON "agendamentos_aplicacoes_clinicas"("itemCatalogoId");
ALTER TABLE "agendamentos_aplicacoes_clinicas" ADD CONSTRAINT "agendamentos_aplicacoes_clinicas_origemId_fkey" FOREIGN KEY ("origemId") REFERENCES "atendimentos_clinicos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agendamentos_aplicacoes_clinicas" ADD CONSTRAINT "agendamentos_aplicacoes_clinicas_atendimentoId_fkey" FOREIGN KEY ("atendimentoId") REFERENCES "atendimentos_clinicos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agendamentos_aplicacoes_clinicas" ADD CONSTRAINT "agendamentos_aplicacoes_clinicas_itemCatalogoId_fkey" FOREIGN KEY ("itemCatalogoId") REFERENCES "itens_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
