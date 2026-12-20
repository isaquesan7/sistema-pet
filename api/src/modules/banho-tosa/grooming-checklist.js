import { z } from "zod";

export const checklistQuestions = [
  ["alergico","alergiaDescricao"],["pulgas"],["carrapatos"],["lesao","lesaoDescricao"],
  ["problemaSaude","saudeDescricao"],["quedaRecente","quedaDescricao"],["agressivoReativoMedroso"],
  ["emboloNo"],["itemDeixado","itemDescricao"],
];
const fields=Object.fromEntries(checklistQuestions.flatMap(([key,description])=>[[key,z.boolean()],...(description?[[description,z.string().trim().max(2000).optional()]]:[])]));
export const checklistSchema=z.object({...fields,observacoes:z.string().trim().max(4000).optional()}).strict()
 .superRefine((data,ctx)=>{
  for(const [key,description] of checklistQuestions)if(description&&data[key]&&!data[description]?.trim())
   ctx.addIssue({code:"custom",path:[description],message:"Descreva a resposta afirmativa."});
 })
 .transform(data=>Object.fromEntries([...checklistQuestions.flatMap(([key,description])=>[[key,data[key]],...(description?[[description,data[key]?data[description]:""]]:[])]),["observacoes",data.observacoes||""]]));

export function createChecklistSnapshot(input,{usuarioId,usuarioNome,now=new Date()}){
 const parsed=checklistSchema.safeParse(input);
 if(!parsed.success)throw Error("CHECKLIST_ENTRADA_INCOMPLETO");
 return {versao:1,registradoEm:now.toISOString(),usuarioId,usuarioNome:usuarioNome||null,...parsed.data};
}
