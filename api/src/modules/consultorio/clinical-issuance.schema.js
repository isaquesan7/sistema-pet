import {z} from "zod";
import {validClinicalRecord} from "./clinical-record.js";
const field=z.string().trim().max(500).optional().default("");
const rich=z.custom(validClinicalRecord,"Conteúdo inválido ou muito extenso.");
const common={
 chaveEmissao:z.string().uuid(),
 contextoHash:z.string().regex(/^[a-f0-9]{64}$/),
 identificacao:z.object({crmv:z.string().trim().max(40).optional().default(""),registroEstabelecimento:z.string().trim().max(80).optional().default(""),cpfTutor:field,enderecoTutor:field,idadePet:field,telefoneProfissional:field,enderecoProfissional:field,confirmaResponsabilidade:z.literal(true)}),
};
export const emitirReceitaSchema=z.object({...common,modalidade:z.literal("SIMPLES"),itens:z.array(z.object({
 itemCatalogoId:z.string().trim().max(100).nullable().optional(),medicamento:z.string().trim().min(1).max(240),formula:z.enum(["FARMACIA","FARMACIA_HUMANA","FARMACIA_VETERINARIA","MANIPULADA"]),concentracao:field,dose:field,via:z.string().trim().min(1).max(100),frequencia:field,duracao:field,quantidade:z.string().trim().min(1).max(100),orientacao:z.string().trim().min(1).max(4000)
})).min(1).max(30),orientacoes:rich});
export const emitirDocumentoSchema=z.object({...common,tipoId:z.string().trim().min(1).max(100),tituloOutro:z.string().trim().max(120).optional().default(""),conteudo:rich,visivelCliente:z.boolean().default(false)});
export const tipoDocumentoSchema=z.object({nome:z.string().trim().min(2).max(80)});

export const configurarEstabelecimentoClinicoSchema=z.object({
 registroCrmv:z.string().trim().max(80),
 enderecoClinico:z.string().trim().max(500),
 telefoneClinico:z.string().trim().max(40),
}).strict();
export const configurarCrmvProfissionalSchema=z.object({crmv:z.string().trim().toUpperCase().max(40).refine(v=>!v||/^CRMV-[A-Z]{2}\s+\d{1,12}(?:[-/][A-Z0-9]+)?$/.test(v),"Informe no formato CRMV-UF 12345.")}).strict();
