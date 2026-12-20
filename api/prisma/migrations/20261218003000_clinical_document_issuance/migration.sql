-- Add immutable issuance snapshots without rewriting legacy prescriptions/documents.
ALTER TABLE "prescricoes_clinicas" ADD COLUMN "chaveEmissao" TEXT, ADD COLUMN "emissao" JSONB;
CREATE UNIQUE INDEX "prescricoes_clinicas_chaveEmissao_key" ON "prescricoes_clinicas"("chaveEmissao");
ALTER TABLE "documentos_clinicos" ADD COLUMN "chaveEmissao" TEXT, ADD COLUMN "emissao" JSONB;
CREATE UNIQUE INDEX "documentos_clinicos_chaveEmissao_key" ON "documentos_clinicos"("chaveEmissao");
CREATE TABLE "tipos_documento_clinico_personalizados" (
  "id" TEXT NOT NULL, "empresaId" TEXT NOT NULL, "nome" TEXT NOT NULL, "chave" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tipos_documento_clinico_personalizados_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tipos_documento_clinico_personalizados_empresaId_chave_key" ON "tipos_documento_clinico_personalizados"("empresaId","chave");
CREATE INDEX "tipos_documento_clinico_personalizados_empresaId_idx" ON "tipos_documento_clinico_personalizados"("empresaId");
ALTER TABLE "tipos_documento_clinico_personalizados" ADD CONSTRAINT "tipos_documento_clinico_personalizados_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
