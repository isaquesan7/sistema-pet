import test from "node:test";
import assert from "node:assert/strict";
import {validWeeklyWindows,withinClinicHours,agendaRange,serviceAgendaKind} from "../src/modules/consultorio/agenda-clinica-contract.js";
import {reservarHorarioClinico} from "../src/modules/consultorio/consultorio-agenda.js";
test("weekly shifts and boundaries in Brazilian time, including split shift",()=>{
 const rows=[{dia:1,inicio:"09:00",fim:"12:00"},{dia:1,inicio:"13:00",fim:"17:00"}];
 assert.equal(validWeeklyWindows(rows),true);
 assert.equal(validWeeklyWindows([...rows,{dia:1,inicio:"11:00",fim:"12:30"}]),false);
 assert.equal(validWeeklyWindows([{dia:1,inicio:"17:00",fim:"09:00"}]),false);
 assert.equal(withinClinicHours(rows,new Date("2027-01-04T12:00Z"),new Date("2027-01-04T12:30Z")),true);
 assert.equal(withinClinicHours(rows,new Date("2027-01-04T14:45Z"),new Date("2027-01-04T15:15Z")),false);
 assert.equal(withinClinicHours([],new Date("2027-01-04T12:00Z"),new Date("2027-01-04T12:30Z")),false);
 assert.equal(withinClinicHours(null,new Date("2027-01-04T12:00Z"),new Date("2027-01-04T12:30Z")),true);
 assert.throws(()=>agendaRange("2027-01-01","2027-03-01"),/PERIODO_INVALIDO/);
 assert.equal(serviceAgendaKind({categoria:{nome:"Vermífugos"}}),"VERMIFUGO");
});
test("reservation checks settings and private blocks under lock before inserting",async()=>{
 const lock=[],tx={$queryRaw:async(_,...p)=>lock.push(...p),agendaClinicaConfiguracao:{findUnique:async()=>({horarios:[]})},agendaClinicaBloqueio:{findFirst:async()=>null},atendimentoClinico:{findFirst:async()=>null}};
 const ctx={empresaId:"co",organizacaoId:"org",veterinarioId:"vet",inicio:new Date("2027-01-04T12:00Z"),fim:new Date("2027-01-04T12:30Z")};
 await assert.rejects(reservarHorarioClinico(tx,ctx),/HORARIO_INDISPONIVEL/);assert.equal(lock.length,2);
 tx.agendaClinicaConfiguracao.findUnique=async()=>null;
 tx.agendaClinicaBloqueio.findFirst=async q=>{assert.equal(q.where.OR.at(-1).veterinarioId,"vet");return {id:"block"}};
 await assert.rejects(reservarHorarioClinico(tx,ctx),/HORARIO_INDISPONIVEL/);
});
