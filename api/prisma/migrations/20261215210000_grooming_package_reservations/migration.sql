-- Additive only. Existing OS credits were already consumed at check-in;
-- the false default preserves that historical behavior.
ALTER TABLE "agendamento_banho_tosa_itens" ADD COLUMN "pacoteClienteItemId" TEXT;
ALTER TABLE "ordem_servico_banho_tosa_itens" ADD COLUMN "creditoPendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "agendamento_banho_tosa_itens_pacoteClienteItemId_idx" ON "agendamento_banho_tosa_itens"("pacoteClienteItemId");
ALTER TABLE "agendamento_banho_tosa_itens" ADD CONSTRAINT "agendamento_banho_tosa_itens_pacoteClienteItemId_fkey" FOREIGN KEY ("pacoteClienteItemId") REFERENCES "pacote_cliente_itens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
