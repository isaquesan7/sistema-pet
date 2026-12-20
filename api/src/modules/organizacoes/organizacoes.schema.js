import { z } from "zod";

const texto = z.string().trim().optional().nullable();
const telefone = z.string().trim().transform((value, ctx) => {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  const local = value.startsWith("+55")
    ? digits.slice(2) : digits;
  if (!/^(?:\+55)?[0-9()\s-]+$/.test(value) || !/^[1-9][1-9](?:[2-5]\d{7}|9\d{8})$/.test(local)) {
    ctx.addIssue({ code: "custom", message: "Informe um número válido com DDD (10 ou 11 dígitos)." });
    return z.NEVER;
  }
  return local;
}).optional().nullable();

export const atualizarConfiguracaoSchema = z.object({
  nomeExibicao: texto,
  logoUrl: texto,
  logoArquivo: z.object({ mimeType: z.string(), base64: z.string() }).strict().optional(),
  corPrimaria: texto,
  corSecundaria: texto,
  telefone,
  whatsapp: telefone,
  email: z.string().trim().pipe(z.string().email().or(z.literal(""))).optional().nullable(),
  site: texto,
  timezone: z.string().trim().pipe(z.enum(["America/Sao_Paulo", "America/Bahia"])).optional(),
  locale: z.string().trim().min(2).optional(),
  moeda: z.string().trim().pipe(z.literal("BRL")).optional(),
  pdvUnificadoHabilitado: z.boolean().optional(),
  lgpdContatoEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
  retencaoAuditoriaDias: z.coerce.number().int().min(365).max(3650).optional(),
  retencaoArquivosExcluidosDias: z.coerce.number().int().min(1).max(365).optional(),
});

export const atualizarModuloSchema = z.object({
  habilitado: z.boolean(),
  configuracao: z.record(z.string(), z.unknown()).optional().nullable(),
});


