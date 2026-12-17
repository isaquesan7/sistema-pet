import test from "node:test";
import assert from "node:assert/strict";
import {validClinicalRecord,assertClinicalRevision} from "../src/modules/consultorio/clinical-record.js";
const doc=(...children)=>({version:1,children});
const text=v=>({t:"text",v});
test("bounded structured clinical record accepts formatting, lists and safe links",()=>{
 assert.ok(validClinicalRecord(doc({t:"h2",c:[text("Anamnese")]},{t:"p",c:[{t:"strong",c:[text("Avaliação")]}]},{t:"ul",c:[{t:"li",c:[text("Retorno")]}]},{t:"a",href:"https://example.test",c:[text("Laudo")]})));
 assert.ok(validClinicalRecord(doc()));
});
test("clinical document rejects arbitrary tags, event handlers, links and size abuse",()=>{
 for(const payload of [null,"<script>",doc({t:"script",c:[]}),doc({t:"p",onclick:"alert(1)",c:[]}),doc({t:"a",href:"javascript:alert(1)",c:[]}),doc({t:"a",href:"https://user:pass@example.test",c:[]}),doc(text("a".repeat(100001))),doc(...Array.from({length:3001},()=>text("a"))),doc(Array.from({length:18}).reduce(c=>({t:"p",c:[c]}),text("x"))),doc({t:"br",c:[text("x")]})]) assert.equal(validClinicalRecord(payload),false);
});
test("revision prevents lost concurrent edits and locks closed records",()=>{
 const updatedAt=new Date("2026-12-17T00:00:00Z");
 assert.doesNotThrow(()=>assertClinicalRevision({status:"EM_ATENDIMENTO",updatedAt},updatedAt.toISOString()));
 assert.throws(()=>assertClinicalRevision({status:"EM_ATENDIMENTO",updatedAt},"2026-12-16T00:00:00Z"),/PRONTUARIO_DESATUALIZADO/);
 for(const status of ["FINALIZADO","CANCELADO"])assert.throws(()=>assertClinicalRevision({status,updatedAt},updatedAt.toISOString()),/ATENDIMENTO_ENCERRADO/);
});
