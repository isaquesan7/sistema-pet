import test from "node:test";
import assert from "node:assert/strict";
import {calculateFromPrice,calculateFromMarkup,normalizeItem,catalogPayload,catalogSummary,isInternalSupply} from "../src/lib/catalogRegistration.js";
test("Pricing preserves round-trip markup, sale price, gross profit and margin",()=>{
 assert.deepEqual(calculateFromMarkup("10","50"),{custo:10,preco:15,lucro:5,markup:50,margem:33.3333});
 assert.deepEqual(calculateFromPrice("12","18"),{custo:12,preco:18,lucro:6,markup:50,margem:33.3333});
 assert.equal(calculateFromPrice("10","7").margem,-42.8571);
 assert.equal(calculateFromPrice("0","50").margem,100);
 assert.equal(calculateFromMarkup("3","33.33").preco,4);
});
test("Product and service payloads keep their original operational fields and immutable type",()=>{
 const product=normalizeItem({tipo:"PRODUTO",nome:"Ração",categoriaId:"cat",precoVenda:15,custoReferencia:10,produto:{unidade:"QUILOGRAMA",marca:"Marca",estoqueMinimo:1.25,controlaEstoque:false,controlaLote:true,controlaValidade:true},ativo:false});
 const pp=catalogPayload(product,true);
 assert.ok(!Object.hasOwn(pp,"tipo")&&!Object.hasOwn(pp,"servico")&&!Object.hasOwn(pp,"markupPercentual"));
 assert.deepEqual(pp.produto,{unidade:"QUILOGRAMA",marca:"Marca",estoqueMinimo:1.25,somenteInsumo:false,controlaEstoque:false,controlaLote:true,controlaValidade:true});assert.equal(pp.ativo,false);
 const service=normalizeItem({tipo:"SERVICO",nome:"Banho",servico:{duracaoMinutos:45,geraComissao:true,percentualComissao:12.5,permiteAgendamento:false,exigePet:true,exigeProfissional:true}});
 const sp=catalogPayload(service);
 assert.equal(sp.tipo,"SERVICO");assert.ok(!Object.hasOwn(sp,"produto"));
 assert.deepEqual(sp.servico,{insumos:[],duracaoMinutos:45,geraComissao:true,percentualComissao:12.5,permiteAgendamento:false,exigePet:true,exigeProfissional:true});
 service.servico.geraComissao=false;assert.equal(catalogPayload(service).servico.percentualComissao,null);
});
test("Summary excludes unknown margins instead of coercing null to zero",()=>{
 assert.deepEqual(catalogSummary([{ativo:true,margemBrutaPercentual:100},{ativo:false,margemBrutaPercentual:null},{ativo:true,margemBrutaPercentual:"0"},{ativo:true,margemBrutaPercentual:-10}]),{total:4,active:3,avgMargin:30});
 assert.deepEqual(catalogSummary([]),{total:0,active:0,avgMargin:null});
});

test("Internal supplies retain cost, omit commercial pricing and do not affect average margins",()=>{
 const form=normalizeItem({tipo:"PRODUTO",nome:"Vacina V10",custoReferencia:38,precoVenda:80,markupPercentual:110.53,margemBrutaPercentual:52.5,produto:{somenteInsumo:true,controlaEstoque:true}});
 assert.ok(isInternalSupply(form));
 assert.equal(form.precoVenda,"0");assert.equal(form.markupPercentual,"0");assert.equal(form.custoReferencia,"38");
 form.precoVenda="80";form.markupPercentual="110.53";
 const payload=catalogPayload(form,true);
 assert.equal(payload.custoReferencia,38);assert.equal(payload.produto.somenteInsumo,true);
 assert.ok(!Object.hasOwn(payload,"precoVenda")&&!Object.hasOwn(payload,"markupPercentual"));
 assert.deepEqual(catalogSummary([{tipo:"PRODUTO",ativo:true,produto:{somenteInsumo:true},margemBrutaPercentual:52.5},{tipo:"SERVICO",ativo:true,margemBrutaPercentual:40}]),{total:2,active:2,avgMargin:40});
});
