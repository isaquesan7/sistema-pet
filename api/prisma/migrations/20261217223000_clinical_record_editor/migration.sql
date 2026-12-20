-- Additive: legacy structured notes and clinical records remain unchanged.
ALTER TABLE "atendimentos_clinicos" ADD COLUMN "registroClinico" JSONB;
