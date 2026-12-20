import { z } from "zod";
import { validClinicalRecord } from "./clinical-record.js";

const texto = z.string().trim().optional().nullable();
const dataHora = z.string().datetime().optional().nullable();
const data = z.string().optional().nullable();
const numeroPositivo = z.coerce.number().positive();

export const atendimentoSchema = z.object({
  comandaId: z.string().trim().min(1).optional().nullable(),
  clienteId: z.string().min(1, "Cliente é obrigatório."),
  petId: z.string().min(1, "Pet é obrigatório."),
  queixaPrincipal: texto,
  agendadoPara: dataHora,
  peso: z.coerce.number().positive().optional().nullable(),
  itemConsultaId: z.string().optional().nullable(),
  lancarComanda: z.boolean().optional().default(true),
});

export const cancelarAtendimentoSchema=z.object({
 motivo:z.string().trim().min(5).max(250),
 token:z.string().regex(/^[a-f0-9]{64}$/),
 confirmouSemExecucao:z.literal(true)
}).strict();

export const retornoSchema = z.object({
  chaveRetorno:z.string().uuid(),
  agendadoPara:z.string().datetime({offset:true}),
  veterinarioId:z.string().trim().min(1),
});

export const atendimentoAtualizarSchema = z.object({
  registroClinico: z.custom(validClinicalRecord, "Registro clínico inválido ou muito extenso.").optional(),
  versaoProntuario: z.string().datetime({offset:true}).optional(),
  queixaPrincipal: texto,
  anamnese: texto,
  exameFisico: texto,
  diagnostico: texto,
  conduta: texto,
  observacoesInternas: texto,
  temperatura: z.coerce.number().min(20).max(50).optional().nullable(),
  frequenciaCardiaca: z.coerce.number().int().positive().optional().nullable(),
  frequenciaRespiratoria: z.coerce.number().int().positive().optional().nullable(),
  hidratacao: texto,
  mucosas: texto,
  tpcSegundos: z.coerce.number().min(0).max(30).optional().nullable(),
  peso: z.coerce.number().positive().optional().nullable(),
  agendadoPara: dataHora,
});

export const prescricaoSchema = z.object({
  orientacoes: texto,
  itens: z.array(z.object({
    itemCatalogoId: z.string().optional().nullable(),
    medicamento: z.string().trim().min(1, "Medicamento é obrigatório."),
    concentracao: texto,
    dose: texto,
    via: texto,
    frequencia: texto,
    duracao: texto,
    quantidade: texto,
    orientacao: texto,
  })).min(1, "Adicione pelo menos um medicamento."),
});

const applicationDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable();
const applicationText = z.string().trim().max(500).optional().nullable();
const applicationSelection=z.enum(["PRODUTO","SERVICO"]).optional();
const clinicalApplicationSchema = z.object({
  chaveAplicacao: z.string().uuid(),
  itemCatalogoId: z.string().min(1),
  tipoSelecao:applicationSelection,
  comandaItemPendenteId:z.string().min(1).optional().nullable(),
  responsavelId: z.string().min(1),
  loteProdutoId: z.string().min(1).optional().nullable(),
  numeroLote: applicationText,
  dataValidade: applicationDate,
  dose: applicationText,
  aplicadaEm: z.string().datetime().optional().nullable(),
  proximaDose: applicationDate,
  observacoes: z.string().trim().max(10000).optional().nullable(),
  consumirEstoque: z.boolean(),
  quantidadeEstoque: numeroPositivo.optional().default(1),
  confirmarAgendamento: z.boolean().optional().default(false),
});
export const vacinaSchema = clinicalApplicationSchema.extend({fabricante:applicationText,via:applicationText,local:applicationText});
export const vermifugacaoSchema = clinicalApplicationSchema.extend({principioAtivo:applicationText});
export const agendarAplicacaoSchema = z.object({
  chaveAplicacao:z.string().uuid(),
  tipo:z.enum(["VACINA","VERMIFUGO"]),
  itemCatalogoId:z.string().min(1),
  tipoSelecao:applicationSelection,
  responsavelId:z.string().min(1),
  agendadoPara:z.string().datetime(),
  observacoes:z.string().trim().max(10000).optional().nullable(),
});

const lancamentoClinicoSchema = z.object({
  chaveLancamento: z.string().uuid(),
  itemCatalogoId: z.string().trim().min(1,"Selecione um serviço do catálogo."),
  observacoes: z.string().trim().max(10000).optional().nullable(),
  precoEsperado: z.number().finite().min(0).max(9999999999.99),
  lancarComanda: z.literal(true).optional().default(true),
});
export const exameSchema = lancamentoClinicoSchema;
 
export const exameAtualizarSchema = z.object({
  status: z.enum(["SOLICITADO", "COLETADO", "EM_PROCESSAMENTO", "RESULTADO_DISPONIVEL", "CANCELADO"]).optional(),
  resultadoTexto: texto,
  arquivoUrl: texto,
  observacoes: texto,
});

export const procedimentoSchema = lancamentoClinicoSchema.extend({
  quantidade: z.coerce.number().int().min(1).max(999999).default(1),
});

export const documentoSchema = z.object({
  tipo: z.enum(["RECEITA", "ATESTADO", "RELATORIO", "ORIENTACAO", "OUTRO"]),
  titulo: z.string().trim().min(1, "Título é obrigatório."),
  conteudo: z.string().trim().min(1, "Conteúdo é obrigatório."),
  arquivoUrl: texto,
  visivelCliente: z.boolean().optional().default(true),
});

export const anexoClinicoSchema = z.object({
  nomeOriginal: z.string().trim().min(1).max(180),
  mimeType: z.enum(["image/jpeg","image/png","image/webp","application/pdf"]),
  base64: z.string().min(4).max(13981016),
});

const agendaDate=z.string().datetime({offset:true});
const agendaVet=z.string().trim().min(1);
export const agendaCreateSchema=z.object({
 chaveAgenda:z.string().uuid(),clienteId:z.string().min(1),petId:z.string().min(1),
 itemCatalogoId:z.string().min(1),veterinarioId:agendaVet,agendadoPara:agendaDate,
 queixaPrincipal:z.string().trim().max(2000).optional().nullable(),
});
export const agendaMoveSchema=z.object({agendadoPara:agendaDate,veterinarioId:agendaVet,versao:z.string().datetime({offset:true})});
export const agendaConfirmSchema=z.object({versao:z.string().datetime({offset:true})});
export const agendaConfigSchema=z.object({horarios:z.array(z.object({dia:z.number().int().min(0).max(6),inicio:z.string(),fim:z.string()})).max(14),versao:z.string().datetime({offset:true}).nullable()});
export const agendaBlockSchema=z.object({inicio:agendaDate,fim:agendaDate,veterinarioId:agendaVet.optional().nullable(),motivo:z.string().trim().min(1).max(200)});

