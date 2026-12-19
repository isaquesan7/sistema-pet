ALTER TABLE "produtos" ADD COLUMN "somenteInsumo" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "servicos_insumos" (
  "id" TEXT NOT NULL,
  "servicoId" TEXT NOT NULL,
  "produtoId" TEXT NOT NULL,
  "quantidade" DECIMAL(14,3) NOT NULL,
  "aplicacaoClinica" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "servicos_insumos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "servicos_insumos_quantidade_check" CHECK ("quantidade" > 0),
  CONSTRAINT "servicos_insumos_servicoId_fkey" FOREIGN KEY ("servicoId") REFERENCES "servicos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "servicos_insumos_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "servicos_insumos_servicoId_produtoId_key" ON "servicos_insumos"("servicoId","produtoId");
CREATE INDEX "servicos_insumos_produtoId_idx" ON "servicos_insumos"("produtoId");
-- Uma aplicação automática por produto e um produto principal por serviço.
CREATE UNIQUE INDEX "servicos_insumos_aplicacao_produto_key" ON "servicos_insumos"("produtoId") WHERE "aplicacaoClinica";
CREATE UNIQUE INDEX "servicos_insumos_aplicacao_servico_key" ON "servicos_insumos"("servicoId") WHERE "aplicacaoClinica";

CREATE TABLE "execucoes_servicos" (
  "id" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "itemCatalogoId" TEXT NOT NULL,
  "nomeServico" TEXT NOT NULL,
  "comandaItemId" TEXT,
  "vendaItemId" TEXT,
  "pacoteClienteId" TEXT,
  "origemTipo" TEXT NOT NULL,
  "origemId" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "quantidade" DECIMAL(12,3) NOT NULL,
  "custoInsumos" DECIMAL(14,2) NOT NULL,
  "custoAdicional" DECIMAL(14,2) NOT NULL,
  "custoTotal" DECIMAL(14,2) NOT NULL,
  "valorPrevisto" DECIMAL(14,2) NOT NULL,
  "materiais" JSONB NOT NULL,
  "executadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "execucoes_servicos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "execucoes_servicos_quantidade_check" CHECK ("quantidade" > 0),
  CONSTRAINT "execucoes_servicos_custo_check" CHECK ("custoInsumos" >= 0 AND "custoAdicional" >= 0 AND "custoTotal" = "custoInsumos" + "custoAdicional")
);
CREATE UNIQUE INDEX "execucoes_servicos_vendaItemId_key" ON "execucoes_servicos"("vendaItemId");
CREATE UNIQUE INDEX "execucoes_servicos_comandaItemId_key" ON "execucoes_servicos"("comandaItemId");
CREATE UNIQUE INDEX "execucoes_servicos_empresaId_origemTipo_origemId_key" ON "execucoes_servicos"("empresaId","origemTipo","origemId");
CREATE INDEX "execucoes_servicos_empresaId_executadoEm_idx" ON "execucoes_servicos"("empresaId","executadoEm");
