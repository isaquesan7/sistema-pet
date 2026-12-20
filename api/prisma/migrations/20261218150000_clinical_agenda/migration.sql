ALTER TABLE "atendimentos_clinicos" ADD COLUMN "chaveAgenda" TEXT, ADD COLUMN "confirmadoEm" TIMESTAMP(3);
CREATE UNIQUE INDEX "atendimento_agenda_chave_key" ON "atendimentos_clinicos"("empresaId","chaveAgenda");
CREATE TABLE "agenda_clinica_configuracoes" (
 "empresaId" TEXT NOT NULL PRIMARY KEY,
 "horarios" JSONB NOT NULL,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "agenda_clinica_configuracoes_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "agenda_clinica_bloqueios" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "empresaId" TEXT NOT NULL,
 "veterinarioId" TEXT,
 "inicio" TIMESTAMP(3) NOT NULL,
 "fim" TIMESTAMP(3) NOT NULL,
 "motivo" TEXT NOT NULL,
 "canceladoEm" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "agenda_clinica_bloqueios_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "agenda_clinica_bloqueios_empresaId_inicio_fim_idx" ON "agenda_clinica_bloqueios"("empresaId","inicio","fim");
CREATE INDEX "agenda_clinica_bloqueios_veterinarioId_inicio_fim_idx" ON "agenda_clinica_bloqueios"("veterinarioId","inicio","fim");
