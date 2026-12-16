import {test} from "node:test";
import assert from "node:assert/strict";
import {checklistSchema,createChecklistSnapshot,checklistQuestions} from "../src/modules/banho-tosa/grooming-checklist.js";
import {checkinSchema,ordemDiretaSchema} from "../src/modules/banho-tosa/banho-tosa.schema.js";
const blank=Object.fromEntries(checklistQuestions.map(([key])=>[key,false]));
test("all nine boolean answers are required, including actual false values",()=>{
 assert(checklistSchema.safeParse(blank).success);
 for(const [key] of checklistQuestions){const missing={...blank};delete missing[key];assert(!checklistSchema.safeParse(missing).success);assert(!checklistSchema.safeParse({...blank,[key]:"false"}).success);}
 assert(!checkinSchema.safeParse({}).success);
 assert(!ordemDiretaSchema.safeParse({clienteId:"c",petId:"p",itens:[{itemCatalogoId:"s"}]}).success);
 assert(checkinSchema.safeParse({checklist:blank}).success);
});
test("affirmative answers conditionally require descriptions; skipped fields are cleaned",()=>{
 for(const [key,desc] of checklistQuestions.filter(q=>q[1])){
  assert(!checklistSchema.safeParse({...blank,[key]:true}).success);
  assert(!checklistSchema.safeParse({...blank,[key]:true,[desc]:"   "}).success);
  assert.equal(checklistSchema.parse({...blank,[key]:true,[desc]:" descrição "})[desc],"descrição");
  assert.equal(checklistSchema.parse({...blank,[desc]:"stale"})[desc],"");
 }
 for(const [key] of checklistQuestions.filter(q=>!q[1]))assert(checklistSchema.safeParse({...blank,[key]:true}).success);
 assert(!checklistSchema.safeParse({...blank,usuarioId:"forged"}).success);
});
test("immutable snapshot carries independent entries and server provenance",()=>{
 const a=createChecklistSnapshot({...blank,alergico:true,alergiaDescricao:"Alergia A"},{usuarioId:"u1",usuarioNome:"Operador",now:new Date("2026-12-15T12:00:00Z")});
 const b=createChecklistSnapshot({...blank,pulgas:true},{usuarioId:"u2",now:new Date("2026-12-15T13:00:00Z")});
 assert.equal(a.alergiaDescricao,"Alergia A");assert.equal(b.alergiaDescricao,"");assert.equal(a.pulgas,false);assert.equal(b.pulgas,true);assert.equal(a.versao,1);assert.equal(a.usuarioId,"u1");assert.equal(b.registradoEm,"2026-12-15T13:00:00.000Z");
});
