import test from "node:test";
import assert from "node:assert/strict";
import {matchesApplicationCategory,validateAppliedDates,brazilDay,clinicalDate,applicationHash} from "../src/modules/consultorio/clinical-application.contract.js";
import {vacinaSchema,agendarAplicacaoSchema} from "../src/modules/consultorio/consultorio.schema.js";
const cat=(nome,tipo="PRODUTO",ativo=true)=>({nome,tipo,ativo});
test("only exact vaccine/dewormer product categories, with accent/case normalization",()=>{
 assert.equal(matchesApplicationCategory(cat(" VACÍNAS "),"VACINA"),true);
 assert.equal(matchesApplicationCategory(cat("Vermífugos"),"VERMIFUGO"),true);
 for(const c of [cat("Medicamentos"),cat("Vacinação"),cat("Vacina","SERVICO"),cat("Vacina","PRODUTO",false),null])assert.equal(matchesApplicationCategory(c,"VACINA"),false);
 assert.equal(matchesApplicationCategory(cat("Vacina"),"VERMIFUGO"),false);
});
test("application dates use Brazilian calendar; expired or future doses and invalid calendar dates rejected",()=>{
 const now=new Date("2026-12-18T01:30:00Z");
 assert.equal(brazilDay(now),"2026-12-17");
 assert.equal(validateAppliedDates({dataValidade:"2026-12-17",proximaDose:"2026-12-18"},now).at,now);
 assert.throws(()=>validateAppliedDates({dataValidade:"2026-12-16"},now),/LOTE_VENCIDO/);
 assert.throws(()=>validateAppliedDates({aplicadaEm:"2026-12-19T01:30:00Z"},now),/DATA_APLICACAO_INVALIDA/);
 assert.throws(()=>validateAppliedDates({proximaDose:"2026-12-17"},now),/DATA_APLICACAO_INVALIDA/);
 assert.throws(()=>clinicalDate("2026-02-30"),/DATA_APLICACAO_INVALIDA/);
});
test("catalogue, responsible, action key and explicit stock decision required; schedule cannot apply stock",()=>{
 const payload={chaveAplicacao:"1b120bf0-4079-47e5-aa38-e941d3f81cb8",itemCatalogoId:"cat",responsavelId:"vet",consumirEstoque:false};
 assert.equal(vacinaSchema.safeParse(payload).success,true);
 assert.equal(vacinaSchema.safeParse({...payload,itemCatalogoId:""}).success,false);
 assert.equal(vacinaSchema.safeParse({...payload,responsavelId:undefined}).success,false);
 assert.equal(vacinaSchema.safeParse({...payload,consumirEstoque:undefined}).success,false);
 const plan=agendarAplicacaoSchema.parse({...payload,tipo:"VACINA",agendadoPara:"2027-01-02T12:00:00Z",consumirEstoque:true});
 assert.equal(Object.hasOwn(plan,"consumirEstoque"),false);
 assert.equal(applicationHash(plan),applicationHash({...plan}));
});
