import { z } from "zod";
import { registrationErrors } from "./clientes.validacao.js";

const textoOpcional = z
  .string()
  .trim()
  .optional()
  .nullable();

const clienteBaseSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(2, "Nome deve possuir pelo menos 2 caracteres.")
    .max(150),

  cpfCnpj: textoOpcional,

  telefone: textoOpcional,
  whatsapp: textoOpcional,

  email: z
    .string()
    .trim()
    .email("E-mail inválido.")
    .optional()
    .nullable()
    .or(z.literal("")),

  dataNascimento: z
    .string()
    .optional()
    .nullable(),

  cep: textoOpcional,
  logradouro: textoOpcional,
  numero: textoOpcional,
  complemento: textoOpcional,
  bairro: textoOpcional,
  cidade: textoOpcional,
  estado: textoOpcional,

  observacoes: textoOpcional,
});

export const criarClienteSchema = clienteBaseSchema.superRefine((data,ctx)=>{
  for(const [field,message] of Object.entries(registrationErrors(data)))ctx.addIssue({code:"custom",path:[field],message});
});
export const atualizarClienteSchema = clienteBaseSchema.partial();
