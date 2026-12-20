import { z } from "zod";

const texto = z.string().trim().optional().nullable();

export const atualizarConfiguracaoSchema = z.object({
  nomeExibicao: texto,
  logoUrl: texto,
  logoArquivo: z.object({ mimeType: z.string(), base64: z.string() }).strict().optional(),
  corPrimaria: texto,
  corSecundaria: texto,
  telefone: texto,
  whatsapp: texto,
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  site: texto,
  timezone: z.string().trim().min(1).optional(),
  locale: z.string().trim().min(2).optional(),
  moeda: z.string().trim().length(3).optional(),
  pdvUnificadoHabilitado: z.boolean().optional(),
  lgpdContatoEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
  retencaoAuditoriaDias: z.coerce.number().int().min(365).max(3650).optional(),
  retencaoArquivosExcluidosDias: z.coerce.number().int().min(1).max(365).optional(),
});

export const atualizarModuloSchema = z.object({
  habilitado: z.boolean(),
  configuracao: z.record(z.string(), z.unknown()).optional().nullable(),
});

