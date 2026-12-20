-- Additive, no rewrite of existing orders. One protected immutable snapshot per OS.
CREATE TABLE "checklists_entrada_banho_tosa" (
    "ordemId" TEXT NOT NULL,
    "dados" JSONB NOT NULL,
    CONSTRAINT "checklists_entrada_banho_tosa_pkey" PRIMARY KEY ("ordemId")
);
ALTER TABLE "checklists_entrada_banho_tosa" ADD CONSTRAINT "checklists_entrada_banho_tosa_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico_banho_tosa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
