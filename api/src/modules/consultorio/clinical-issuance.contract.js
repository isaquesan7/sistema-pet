import {createHash} from "node:crypto";
import {validClinicalRecord} from "./clinical-record.js";
export const DOCUMENT_TYPES=Object.freeze([{id:"ATESTADO",nome:"Atestado"},{id:"RELATORIO",nome:"Relatório"},{id:"ORIENTACAO",nome:"Orientação"},{id:"OUTRO",nome:"Outro"}]);
export const typeKey=value=>String(value||"").trim().normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/\s+/g," ");
export const fingerprint=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function plainClinicalText(doc){
 if(!validClinicalRecord(doc))throw Error("EMISSAO_CONTEUDO_INVALIDO");
 const walk=n=>n.t==="text"?n.v:n.t==="br"?"\n":(n.c||[]).map(walk).join("")+ (["p","div","h2","h3","h4","li","blockquote","tr"].includes(n.t)?"\n": ["td","th"].includes(n.t)?" ":"");
 return doc.children.map(walk).join("").trim();
}
export function addressOf(p){return [ [p.logradouro,p.numero].filter(Boolean).join(", "),p.complemento,p.bairro,[p.cidade,p.estado].filter(Boolean).join(" - "),p.cep? "CEP "+p.cep:""].filter(Boolean).join(" · ");}
export function completeIdentity(context,fields){
 const clean=x=>String(x||"").trim();
 const cpf=clean(context.tutor.cpf).replace(/\D/g,"");
 const suppliedCpf=clean(fields.cpfTutor).replace(/\D/g,"");
 const tutor={...context.tutor,cpf:cpf.length===11?context.tutor.cpf:suppliedCpf,endereco:context.tutor.enderecoCompleto?context.tutor.endereco:clean(fields.enderecoTutor)};
 const pet={...context.pet,idadeInformada:context.pet.nascimento?null:clean(fields.idadePet)||null};
 // Never accept professional registration or institutional identity from a prescription payload.
 const profissional={...context.profissional,crmv:clean(context.profissional.crmv).toUpperCase(),telefone:clean(context.profissional.telefone),endereco:clean(context.profissional.endereco)};
 const empresa={...context.empresa,registroCrmv:clean(context.empresa.registroCrmv)};
 if(!/^CRMV-[A-Z]{2}\s+\d{1,12}(?:[-/][A-Z0-9]+)?$/.test(profissional.crmv)||!fields.confirmaResponsabilidade||!empresa.registroCrmv||!profissional.telefone||!profissional.endereco||!profissional.email||!profissional.nome||!tutor.nome||String(tutor.cpf||"").replace(/\D/g,"").length!==11||!tutor.endereco||(!pet.nascimento&&!pet.idadeInformada))throw Error("EMISSAO_IDENTIFICACAO_INCOMPLETA");
 return {empresa,tutor,pet,profissional};
}
export function validateTypeName(value){
 const nome=String(value||"").trim().replace(/\s+/g," "),chave=typeKey(nome);
 if(nome.length<2||nome.length>80||[...DOCUMENT_TYPES.map(t=>typeKey(t.nome)),"receita","receituario","prescricao"].includes(chave))throw Error("TIPO_DOCUMENTO_INVALIDO");
 return {nome,chave};
}
