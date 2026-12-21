import { z } from "zod";

const optionalText = (max = 180) => z.string().trim().max(max).optional().nullable();
const optionalCode = (max = 30) => z.string().trim().max(max).optional().nullable();
const optionalPercent = z.union([z.number(), z.string()]).transform(Number).refine((value) => Number.isFinite(value) && value >= 0 && value <= 100, "Alíquota inválida.").optional().nullable();

// Only the explicitly confirmed 2027 ordinary retail profile is supported.
const rtcReference = z.string().trim().min(3).max(180);
const rtcRate = z.string().trim().regex(/^\d{1,3}(?:\.\d{1,4})?$/).refine(v => Number(v)>0 && Number(v)<=100, "Alíquota efetiva positiva obrigatória.").transform(v=>Number(v).toFixed(4));
export const nfceRtcCompanySchema = z.discriminatedUnion("modo", [
  z.object({modo:z.literal("DAS"),competencia:z.string().regex(/^2027-(0[1-9]|1[0-2])$/),referencia:rtcReference,aliquotaIbs:rtcRate,aliquotaCbs:rtcRate}).strict(),
  z.object({modo:z.literal("REGULAR"),referencia:rtcReference}).strict()
]).refine(v=>v.modo!=="DAS"||Number(v.aliquotaIbs)+Number(v.aliquotaCbs)<=100,"Soma de alíquotas inválida.");
export const nfceRtcItemSchema = z.object({
  cAtivSN:z.literal("01"),cst:z.literal("000"),cClassTrib:z.literal("000001"),referencia:rtcReference,
  ncm:z.string().regex(/^\d{8}$/),cfop:z.enum(["5102","5405"]),csosn:z.enum(["102","500"]),cest:z.string().regex(/^\d{7}$/).nullable(),origem:z.string().regex(/^[0-8]$/)
}).strict().refine(v=>(v.cfop==="5102"&&v.csosn==="102")||(v.cfop==="5405"&&v.csosn==="500"&&v.cest!==null),"Classificação incompatível.");

export const configuracaoEmpresaSchema = z.object({
  nfceRtcConfig: nfceRtcCompanySchema.optional().nullable(),
  regime: z.enum(["SIMPLES_NACIONAL", "LUCRO_PRESUMIDO", "LUCRO_REAL", "MEI", "OUTRO"]),
  ambiente: z.enum(["HOMOLOGACAO", "PRODUCAO"]),
  provedorFiscal: optionalCode(80),
  provedorContaReferencia: optionalCode(160),
  serieNfe: optionalCode(20),
  serieNfce: optionalCode(20),
  serieNfse: optionalCode(20),
  tipoDocumentoPadrao: z.enum(["NFCE", "NFE", "NFSE", "RECIBO"]).optional().nullable(),
  emissaoAutomaticaVenda: z.boolean().optional(),
  naturezaOperacaoPadrao: optionalText(160),
  codigoMunicipioIbge: z.string().trim().regex(/^\d{7}$/, "Código IBGE deve possuir 7 dígitos.").optional().nullable().or(z.literal("")),
  certificadoReferencia: optionalText(240),
  certificadoValidoAte: z.string().optional().nullable().or(z.literal("")),
});

// Explicit retention amounts per catalogue unit, supplied by the fiscal accountant.
const stValue = z.string().trim().regex(/^\d{1,9}(?:\.\d{1,4})?$/, "Informe um valor decimal com até 4 casas.");
const stRate = stValue.refine(v => Number(v) <= 100, "Alíquota inválida.");
export const nfceStSchema = z.object({
  referencia: z.string().trim().min(3).max(180),
  baseUnit: stValue,
  aliquota: stRate,
  substitutoUnit: stValue,
  retidoUnit: stValue,
  fcp: z.object({ baseUnit: stValue, aliquota: stRate, retidoUnit: stValue }).strict().nullable(),
}).strict();

export const configuracaoItemSchema = z.object({
  ncm: z.string().trim().regex(/^\d{8}$/, "NCM deve possuir 8 dígitos.").optional().nullable().or(z.literal("")),
  cest: z.string().trim().regex(/^\d{7}$/, "CEST deve possuir 7 dígitos.").optional().nullable().or(z.literal("")),
  cfop: z.string().trim().regex(/^\d{4}$/, "CFOP deve possuir 4 dígitos.").optional().nullable().or(z.literal("")),
  origemMercadoria: z.string().trim().regex(/^\d$/, "Origem deve possuir 1 dígito.").optional().nullable().or(z.literal("")),
  cstCsosn: optionalCode(4),
  codigoServicoMunicipal: optionalCode(40),
  aliquotaIcms: optionalPercent,
  aliquotaIss: optionalPercent,
  nfceRtcItem: nfceRtcItemSchema.optional().nullable(),
  nfceIcmsSt: nfceStSchema.optional().nullable(),
});

export const criarDocumentoSchema = z.object({
  vendaId: z.string().min(1),
  tipo: z.enum(["NFCE", "NFE", "NFSE", "RECIBO"]),
  processarAgora: z.boolean().optional().default(false),
  motivoContingencia: z.string().trim().min(15).max(255).optional(),
});

export const cancelarDocumentoSchema = z.object({
  motivo: z.string().trim().min(5).max(500),
});

