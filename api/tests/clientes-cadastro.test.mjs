import test from 'node:test';
import assert from 'node:assert/strict';
import {criarClienteSchema,atualizarClienteSchema} from '../src/modules/clientes/clientes.schema.js';
import {registrationErrors,validDocument,validBirth,validPhone} from '../src/modules/clientes/clientes.validacao.js';
import * as ui from '../../admin-web/src/lib/clientRegistrationRules.js';
import {consultarCep} from '../src/modules/clientes/clientes.cep.js';
import {saleSummary} from '../../admin-web/src/lib/clientFinanceSummary.js';
const good={nome:'Tutor sintético',cpfCnpj:'529.982.247-25',dataNascimento:'1990-04-04',whatsapp:'(71) 98862-4423',email:'sintetico@example.invalid',cep:'40010-000'};
test('cadastro exige identificação, nascimento CPF, celular e email; CNPJ numérico dispensa nascimento',()=>{
 assert.ok(criarClienteSchema.safeParse(good).success);
 for(const field of ['nome','cpfCnpj','dataNascimento','whatsapp','email'])assert.equal(criarClienteSchema.safeParse({...good,[field]:null}).success,false,field);
 assert.ok(criarClienteSchema.safeParse({...good,cpfCnpj:'11.222.333/0001-81',dataNascimento:null}).success);
 assert.ok(atualizarClienteSchema.safeParse({nome:'Outra pessoa'}).success);
 assert.equal(criarClienteSchema.safeParse({...good,telefone:'abc'}).success,false);
});
test('CPF/CNPJ rejeitam dígitos errados, repetidos, incompletos e caracteres não permitidos',()=>{
 for(const bad of ['00000000000','11111111111','52998224726','529982247','52998224725abc','11222333000182'])assert.equal(validDocument(bad),false,bad);
 for(const valid of ['52998224725','529.982.247-25','11.222.333/0001-81'])assert.equal(validDocument(valid),true,valid);
});
test('datas reais e telefone nacional com DDD; máscaras preservam somente dígitos',()=>{
 assert.equal(validBirth('2026-02-30'),false);assert.equal(validBirth('2999-01-01'),false);
 assert.equal(validBirth('2000-02-29'),true);assert.equal(validPhone('71999999999'),true);assert.equal(validPhone('7133445566'),true);assert.equal(validPhone('12345678'),false);assert.equal(validPhone('abc(71)99999-9999'),false);
 assert.equal(ui.phoneMask('abc71988624423'),' (71) 98862-4423'.trim());assert.equal(ui.phoneMask('7133445566'),'(71) 3344-5566');assert.equal(ui.documentMask('52998224725'),'529.982.247-25');assert.equal(ui.cepMask('40010000'),'40010-000');
 for(const record of [good,{}, {...good,cpfCnpj:'99999',cep:'123'}])assert.deepEqual(ui.registrationErrors(record),registrationErrors(record));
});
test('ViaCEP: envia apenas CEP, valida resposta, inexistente e falha; fallback manual',async()=>{
 const data={cep:'40010-000',logradouro:'Rua sintética',bairro:'Centro',localidade:'Salvador',uf:'BA',complemento:'ignorar'};
 const mock=async(url,options)=>{assert.equal(url,'https://viacep.com.br/ws/40010000/json/');assert.equal(options.headers.Authorization,undefined);return {ok:true,json:async()=>data};};
 assert.deepEqual(await consultarCep('40010000',{fetcher:mock}),{cep:'40010000',logradouro:'Rua sintética',bairro:'Centro',cidade:'Salvador',estado:'BA'});
 await assert.rejects(consultarCep('123',{fetcher:mock}),/CEP_INVALIDO/);
 await assert.rejects(consultarCep('40010000',{fetcher:async()=>({ok:true,json:async()=>({erro:true})})}),/CEP_NAO_ENCONTRADO/);
 await assert.rejects(consultarCep('40010000',{fetcher:async()=>{throw Error('offline')}}),/CEP_SERVICO_INDISPONIVEL/);
});
test('resposta atrasada do CEP não sobrepõe CEP ou campos alterados e preserva número/complemento',()=>{
 const initial={cep:'40010000',logradouro:'',bairro:'',cidade:'',estado:'',numero:'12',complemento:'A'};
 const result={cep:'40010000',logradouro:'Rua CI',bairro:'Centro',cidade:'Salvador',estado:'BA'};
 assert.deepEqual(ui.mergeCepAddress({...initial,cep:'40020000'},initial,result),{...initial,cep:'40020000'});
 assert.deepEqual(ui.mergeCepAddress({...initial,logradouro:'Manual'},initial,result),{...initial,logradouro:'Manual',bairro:'Centro',cidade:'Salvador',estado:'BA'});
});
test('resumo ignora canceladas e estornadas sem eliminar registros históricos',()=>{
 assert.deepEqual(saleSummary([{status:'FINALIZADA',valorTotal:100,valorPago:80},{status:'CANCELADA',valorTotal:200,valorPago:0},{status:'ESTORNADA',valorTotal:500,valorPago:0},{status:'ABERTA',valorTotal:40,valorPago:0}]),{total:140,paid:80,open:60});
});
