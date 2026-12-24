-- Additive: identity is supplied by the organization manager, never inferred from legacy receipts.
ALTER TABLE "empresas" ADD COLUMN "registroCrmv" TEXT, ADD COLUMN "enderecoClinico" TEXT, ADD COLUMN "telefoneClinico" TEXT;
ALTER TABLE "usuario_empresas" ADD COLUMN "crmv" TEXT;
