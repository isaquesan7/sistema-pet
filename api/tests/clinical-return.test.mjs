import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {retornoSchema} from "../src/modules/consultorio/consultorio.schema.js";
import {reservarHorarioClinico,fimHorarioClinico} from "../src/modules/consultorio/consultorio-agenda.js";
test("return requires request key, timezone-aware date, and responsible professional",()=>{
 const data={chaveRetorno:randomUUID(),agendadoPara:"2027-01-01T12:00:00-03:00",veterinarioId:"vet"};
 assert.deepEqual(retornoSchema.parse(data),data);
 for(const bad of [{chaveRetorno:"bad"},{agendadoPara:"2027-01-01T12:00:00"},{veterinarioId:" "}])assert.equal(retornoSchema.safeParse({...data,...bad}).success,false);
});
test("locks company and professional agendas, and checks overlap in either company or assigned professional",async()=>{
 const locks=[];let where;
 const tx={$queryRaw:async(_,...params)=>locks.push(...params),agendaClinicaConfiguracao:{findUnique:async()=>null},agendaClinicaBloqueio:{findFirst:async()=>null},atendimentoClinico:{findFirst:async q=>{where=q.where;return {id:"occupied"};}}};
 const inicio=new Date("2027-01-01T12:00:00Z"),fim=fimHorarioClinico(inicio,30);
 await assert.rejects(reservarHorarioClinico(tx,{empresaId:"co",organizacaoId:"org",veterinarioId:"vet",inicio,fim}),/HORARIO_INDISPONIVEL/);
 assert.deepEqual(locks,["pointvet-clinic-agenda:co","pointvet-clinic-vet:org:vet"]);assert.deepEqual(where.AND,[{OR:[{empresaId:"co"},{veterinarioId:"vet",empresa:{organizacaoId:"org"}}]}]);assert.equal(+fim-+inicio,1800000);
});
