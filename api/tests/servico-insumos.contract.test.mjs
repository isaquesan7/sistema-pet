import test from "node:test";
import assert from "node:assert/strict";
import {validateSupplyQuantity, compositionCost, isApplicationProduct, quantityMillis} from "../src/modules/catalogo/servico-insumos.contract.js";
import {allocateNetRevenue,summarizeExecutions} from "../src/modules/relatorios/servico-execucao-report.js";
import {requireCommandSupplyReadiness,supplyCommandStates} from "../src/modules/pdv/pdv-insumos.service.js";

test("quantities respect fractional liquids and indivisible units",()=>{
 assert.equal(validateSupplyQuantity("MILILITRO",0.5),0.5);
 assert.equal(validateSupplyQuantity("QUILOGRAMA",0.001),0.001);
 assert.throws(()=>validateSupplyQuantity("UNIDADE",0.5),/INSUMO_QUANTIDADE/);
 assert.throws(()=>validateSupplyQuantity("GRAMA",0.5),/INSUMO_QUANTIDADE/);
 for(const bad of [0,-1,Infinity,NaN,0.0001])assert.throws(()=>quantityMillis(bad),/INSUMO_QUANTIDADE/);
 assert.ok(isApplicationProduct({categoria:{nome:"Vermífugos",tipo:"PRODUTO",ativo:true}}));
 assert.ok(!isApplicationProduct({categoria:{nome:"Vacinas",tipo:"SERVICO",ativo:true}}));
 assert.equal(compositionCost([{quantidade:1,produto:{custoMedio:30}},{quantidade:.005,produto:{custoMedio:50}},{quantidade:1,produto:{custoMedio:1.5}}],2),63.5);
});
test("sale-level discount and rounding allocated exactly in cents",()=>{
 const allocation=allocateNetRevenue({valorTotal:80,itens:[{id:"z",valorTotal:50},{id:"a",valorTotal:50},{id:"b",valorTotal:50}]});
 assert.equal(allocation.get("a"),26.67);assert.equal(allocation.get("b"),26.67);assert.equal(allocation.get("z"),26.66);
 assert.equal([...allocation.values()].reduce((s,n)=>Math.round((s+n)*100)/100,0),80);
});
test("refunded execution preserves historical cost and negative direct result",()=>{
 const {resultado,custoTotal,resumo}=summarizeExecutions([{empresaId:"a",empresa:"a",itemCatalogoId:"s",nomeServico:"Vacina",quantidade:1,receita:0,custoInsumos:31.5,custoAdicional:4,custoTotal:35.5,situacao:"ESTORNADO"}]);
 assert.equal(resultado,-35.5);assert.equal(custoTotal,35.5);assert.equal(resumo[0].estornados,1);
});
test("readiness distinguishes operational origins, confirmed execution and internal-use products",async()=>{
 const lines=[{id:"service-line",empresaId:"a",itemCatalogoId:"service",quantidade:1,origemTipo:null}];
 const db={execucaoServico:{findMany:async()=>[]},servicoInsumo:{findMany:async()=>[{aplicacaoClinica:false,servico:{itemId:"service"}}]},produto:{findMany:async()=>[]}};
 assert.equal((await supplyCommandStates(db,lines))[0].insumos.configurados,true);
 await assert.rejects(requireCommandSupplyReadiness(db,lines),/EXECUCAO_SERVICO_OBRIGATORIA/);
 await requireCommandSupplyReadiness(db,[{...lines[0],origemTipo:"BANHO_TOSA_OS"}]);
 db.execucaoServico.findMany=async()=>[{comandaItemId:"service-line",empresaId:"a",itemCatalogoId:"service",quantidade:1}];
 await requireCommandSupplyReadiness(db,lines);
 db.produto.findMany=async()=>[{itemId:"service"}];
 await assert.rejects(requireCommandSupplyReadiness(db,lines),/PRODUTO_SOMENTE_INSUMO/);
});
