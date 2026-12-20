import test from "node:test";
import assert from "node:assert/strict";
import {matchesClinicalService,clinicalLaunchHash,assertClinicalLaunch} from "../src/modules/consultorio/clinical-service.contract.js";
import {exameSchema,procedimentoSchema} from "../src/modules/consultorio/consultorio.schema.js";
import {randomUUID} from "node:crypto";
const service={ativo:true,tipo:"SERVICO",precoVenda:"80.00",categoria:{ativo:true,tipo:"SERVICO",organizacaoId:"org",nome:"  EXAMES  "}};
test("category exact, normalized, active and organization-scoped",()=>{
 assert.equal(matchesClinicalService(service,"EXAME","org"),true);
 assert.equal(matchesClinicalService(service,"PROCEDIMENTO","org"),false);
 for(const item of [{...service,ativo:false},{...service,tipo:"PRODUTO"},{...service,categoria:null},{...service,categoria:{...service.categoria,ativo:false}},{...service,categoria:{...service.categoria,nome:"Pré-exames"}},{...service,categoria:{...service.categoria,organizacaoId:"other"}},{...service,categoria:{...service.categoria,tipo:"PRODUTO"}}])assert.equal(matchesClinicalService(item,"EXAME","org"),false);
 assert.equal(matchesClinicalService({...service,categoria:{...service.categoria,nome:"Procedimentos"}},"PROCEDIMENTO","org"),true);
});
test("service price confirmation, integer quantity, required linked service and request key",()=>{
 const body={chaveLancamento:randomUUID(),itemCatalogoId:"id",precoEsperado:80};
 assert.equal(exameSchema.parse(body).lancarComanda,true);
 for(const patch of [{lancarComanda:false},{itemCatalogoId:null},{chaveLancamento:undefined},{precoEsperado:-1}])assert.equal(exameSchema.safeParse({...body,...patch}).success,false);
 for(const q of [0,-1,.5,1.5,1000000])assert.equal(procedimentoSchema.safeParse({...body,quantidade:q}).success,false);
 assert.equal(procedimentoSchema.parse({...body,quantidade:"2"}).quantidade,2);
 assert.doesNotThrow(()=>assertClinicalLaunch(service,"EXAME","org",1,80));
 assert.throws(()=>assertClinicalLaunch(service,"EXAME","org",1,81),/PRECO_CLINICO_ALTERADO/);
 assert.throws(()=>assertClinicalLaunch(service,"PROCEDIMENTO","org",1,80),/CATEGORIA_SERVICO_CLINICO_INVALIDA/);
 assert.throws(()=>assertClinicalLaunch(service,"EXAME","org",1.5,80),/QUANTIDADE_INVALIDA/);
 assert.notEqual(clinicalLaunchHash("EXAME",body,1),clinicalLaunchHash("PROCEDIMENTO",body,1));
 assert.notEqual(clinicalLaunchHash("EXAME",body,1),clinicalLaunchHash("EXAME",{...body,observacoes:"new"},1));
});
