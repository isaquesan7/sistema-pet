import {test} from "node:test";
import assert from "node:assert/strict";
import {periodoAtendimento,fimHorarioClinico,reservarHorarioClinico} from "../src/modules/consultorio/consultorio-agenda.js";
import {validarQuantidadeClinica,exigirAtendimentoNaoCancelado,exigirLoteDoProduto} from "../src/modules/consultorio/consultorio-integridade.js";
test("fila clínica usa dia agendado ou criação para espontâneo; intervalos exclusivos",()=>{
 const inicio="2026-12-16T03:00:00Z",fim="2026-12-17T03:00:00Z";
 const range={gte:new Date(inicio),lt:new Date(fim)};
 assert.deepEqual(periodoAtendimento(inicio,fim),{OR:[{agendadoPara:range},{agendadoPara:null,createdAt:range}]});
 assert.deepEqual(periodoAtendimento(),{});
 assert.throws(()=>periodoAtendimento(fim,inicio),/PERIODO_INVALIDO/);
 assert.throws(()=>periodoAtendimento("invalid",fim),/PERIODO_INVALIDO/);
 assert.equal(fimHorarioClinico(inicio,10).toISOString(),"2026-12-16T03:15:00.000Z");
 assert.equal(fimHorarioClinico(inicio,45).toISOString(),"2026-12-16T03:45:00.000Z");
});
test("agenda adquire trava por empresa ANTES de conferir sobreposição",async()=>{
 const eventos=[];const inicio=new Date("2026-12-16T12:00Z"),fim=fimHorarioClinico(inicio,30);
 let conflito=false;
 const tx={$queryRaw:async(...args)=>eventos.push(["lock",args[1]]),agendaClinicaConfiguracao:{findUnique:async()=>null},agendaClinicaBloqueio:{findFirst:async()=>null},atendimentoClinico:{findFirst:async q=>{eventos.push(["read",q.where]);return conflito?{id:"ocupado"}:null;}}};
 await reservarHorarioClinico(tx,{empresaId:"CI",inicio,fim,ignorarId:"self"});
 assert.deepEqual(eventos[0],["lock","pointvet-clinic-agenda:CI"]);
 assert.equal(eventos[1][1].empresaId,"CI");assert.deepEqual(eventos[1][1].id,{not:"self"});
 assert.deepEqual(eventos[1][1].agendadoPara,{lt:fim});
 conflito=true;await assert.rejects(()=>reservarHorarioClinico(tx,{empresaId:"CI",inicio,fim}),/HORARIO_INDISPONIVEL/);
});
test("procedimento serviço inteiro; precisão e unidade de produtos preservadas",()=>{
 const servico={tipo:"SERVICO"};
 for(const q of [0,-1,0.5,1.5,NaN,1.00001])assert.throws(()=>validarQuantidadeClinica(servico,q));
 assert.equal(validarQuantidadeClinica(servico,2),2);
 assert.equal(validarQuantidadeClinica({tipo:"PRODUTO",produto:{unidade:"QUILOGRAMA"}},0.333),.333);
 assert.throws(()=>validarQuantidadeClinica({tipo:"PRODUTO",produto:{unidade:"GRAMA"}},.333));
 assert.throws(()=>validarQuantidadeClinica({tipo:"PRODUTO"},.3333));
});
test("lote deve pertencer ao produto; atendimento cancelado não recebe registros",()=>{
 const item={produto:{lotes:[{id:"lote-a"}]}};
 assert.doesNotThrow(()=>exigirLoteDoProduto(item,"lote-a"));
 assert.throws(()=>exigirLoteDoProduto(item,"lote-b"),/LOTE_INVALIDO/);
 assert.throws(()=>exigirLoteDoProduto(null,"lote-a"),/LOTE_INVALIDO/);
 assert.doesNotThrow(()=>exigirLoteDoProduto(null,null));
 assert.throws(()=>exigirAtendimentoNaoCancelado({status:"CANCELADO"}),/ATENDIMENTO_ENCERRADO/);
 assert.doesNotThrow(()=>exigirAtendimentoNaoCancelado({status:"FINALIZADO"}));
});

