import test from "node:test";
import assert from "node:assert/strict";
import {completeIdentity,fingerprint,plainClinicalText,validateTypeName} from "../src/modules/consultorio/clinical-issuance.contract.js";
import {configurarCrmvProfissionalSchema,configurarEstabelecimentoClinicoSchema} from "../src/modules/consultorio/clinical-issuance.schema.js";
test("clinical settings validate CRMV format and reject foreign scope fields",()=>{assert.equal(configurarCrmvProfissionalSchema.parse({crmv:" crmv-ba 123 "}).crmv,"CRMV-BA 123");assert.equal(configurarCrmvProfissionalSchema.safeParse({crmv:"invalid"}).success,false);assert.equal(configurarCrmvProfissionalSchema.safeParse({crmv:"CRMV-BA 123",empresaId:"other"}).success,false);assert.equal(configurarEstabelecimentoClinicoSchema.safeParse({registroCrmv:"Registro",enderecoClinico:"",telefoneClinico:"",empresaId:"other"}).success,false);});
const doc={version:1,children:[{t:"p",c:[{t:"strong",c:[{t:"text",v:"Texto clínico"}]}]},{t:"p",c:[{t:"text",v:"Segunda linha"}]}]};
const data={empresa:{nome:"Clínica",endereco:"Rua C, 1",enderecoCompleto:true,registroCrmv:"CRMV-BA 123 PJ"},tutor:{nome:"Tutor",cpf:"12345678901",endereco:"Rua A, 2",enderecoCompleto:true},pet:{nome:"Paciente",nascimento:"2020-04-01"},profissional:{id:"vet",nome:"Veterinário",email:"vet@example.test",telefone:"12345",crmv:"CRMV-BA 123",endereco:"Rua C, 1"}};
const fields={crmv:"CRMV-SP 999",registroEstabelecimento:"Registro indevido",enderecoProfissional:"Endereço indevido",confirmaResponsabilidade:true,cpfTutor:"99999999999",enderecoTutor:"Não sobrescrever",idadePet:"12 anos"};
test("document identity uses existing data and refuses missing physician identification",()=>{
 const id=completeIdentity(data,fields);assert.equal(id.tutor.cpf,"12345678901");assert.equal(id.tutor.endereco,"Rua A, 2");assert.equal(id.profissional.crmv,"CRMV-BA 123");assert.equal(id.profissional.endereco,"Rua C, 1");assert.equal(id.pet.idadeInformada,null);
 assert.equal(id.empresa.registroCrmv,"CRMV-BA 123 PJ");
 assert.throws(()=>completeIdentity({...data,profissional:{...data.profissional,crmv:null}},fields),/EMISSAO_IDENTIFICACAO_INCOMPLETA/);
 assert.throws(()=>completeIdentity({...data,empresa:{...data.empresa,registroCrmv:null}},fields),/EMISSAO_IDENTIFICACAO_INCOMPLETA/);
 assert.throws(()=>completeIdentity(data,{...fields,confirmaResponsabilidade:false}),/EMISSAO_IDENTIFICACAO_INCOMPLETA/);
 const missing={...data,tutor:{nome:"Tutor",cpf:null,enderecoCompleto:false},pet:{nome:"Pet"},profissional:{...data.profissional,telefone:null}};
 assert.equal(completeIdentity({...missing,profissional:{...missing.profissional,telefone:"12345"}},fields).tutor.cpf,"99999999999");
 assert.throws(()=>completeIdentity(missing,{...fields,telefoneProfissional:"12345"}),/EMISSAO_IDENTIFICACAO_INCOMPLETA/);
 assert.throws(()=>completeIdentity(missing,fields),/EMISSAO_IDENTIFICACAO_INCOMPLETA/);
});
test("rich-text plain legacy representation, digest and custom category normalization",()=>{
 assert.equal(plainClinicalText(doc),"Texto clínico\nSegunda linha");
 assert.throws(()=>plainClinicalText({version:1,children:[{t:"script",c:[]}]}),/EMISSAO_CONTEUDO_INVALIDO/);
 assert.notEqual(fingerprint(data),fingerprint({...data,tutor:{...data.tutor,nome:"Novo"}}));
 assert.deepEqual(validateTypeName(" Declaração   de comparecimento "),{nome:"Declaração de comparecimento",chave:"declaracao de comparecimento"});
 assert.throws(()=>validateTypeName(" RELATÓRIO "),/TIPO_DOCUMENTO_INVALIDO/);
});
