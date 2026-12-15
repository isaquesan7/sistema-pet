/** M.5.71 — histórico unificado e estorno são do PDV, não de venda-filha.
 * Testes de regressão do caminho usado pelo operador no staging. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rehydrateUnifiedDraft} from "../src/lib/unifiedDraft.js";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const page=read("../src/pages/PdvPage.jsx");
const unified=read("../src/pages/UnifiedPdvPreviewPage.jsx");
const css=read("../src/pdv.css");
const backend=read("../../api/src/modules/pdv/pdv-unificado.routes.js");

test("Histórico principal oferece vendas unificadas sem confundir com venda por CNPJ",()=>{
 assert.match(page,/tab === "HISTORICO"/);
 assert.doesNotMatch(page,/Vendas unificadas concluídas/);
 assert.match(page,/buildPdvHistoryRows\(sales,/);
 assert.match(page,/Histórico de vendas/);
 assert.match(page,/api\.get\("\/pdv-unificado\/rascunhos-concluidos"\)/);
 assert.match(page,/pdv-history-polish/);
 assert.match(page,/setClosedUnifiedOrder\(row\.order\)/);
 assert.match(page,/<PdvUnifiedClosedSaleModal/);
 assert.doesNotMatch(page,/Abrir comanda para estorno integral/);
 assert.match(page,/unifiedOrderForSelectedSale/);
 assert.match(css,/\.pdv-page \.pdv-history-table/);
 assert.match(backend,/r\.get\("\/rascunhos-concluidos",exigirPermissao\("pdv\.cancelar_venda"\)/);
});
test("o histórico explica as duas permissões sem habilitar cancelamento isolado",()=>{
 const modal=read("../src/components/PdvClosedSaleModal.jsx");
 assert.match(modal,/p\.pdvAcessar&&p\.pdvCancelarVenda/);
 assert.match(page,/pdv\.cancelar_venda/);
 assert.match(page,/estornoUnificadoDisponivel/);
 assert.match(modal,/Não é permitido estornar vendas individuais desta comanda/);
});
test("recuperação do PDV inteligente busca tanto ABERTA quanto FECHADA",()=>{
 assert.match(unified,/const saved=\(draftList\.data\|\|\[\]\)\.find\(x=>x\.id===openDraftId\)\|\|\(completedList\.data\|\|\[\]\)\.find\(x=>x\.id===openDraftId\)/);
 assert.match(unified,/\[openDraftId,draftList\.data,completedList\.data\]/);
 assert.match(unified,/reversalEnabled=\{reversalEnabled\}/);
});
test("FATURADO só é mostrado na comanda FECHADA, nunca em rascunho aberto",()=>{
 const base={id:"i-1",empresaId:"e-1",itemCatalogoId:"sku",status:"FATURADO",quantidade:1,descricao:"Item de teste",valorUnitario:20,valorTotal:20,empresaNome:"Loja",tipo:"PRODUTO"};
 assert.equal(rehydrateUnifiedDraft({status:"ABERTA",itens:[base]}).length,0);
 const closed=rehydrateUnifiedDraft({status:"FECHADA",itens:[base]});
 assert.equal(closed.length,1);
 assert.equal(closed[0].nome,"Item de teste");
 assert.equal(closed[0].empresaId,"e-1");
 assert.equal(closed[0].quantidade,1);
 assert.equal(rehydrateUnifiedDraft({status:"FECHADA",itens:[{...base,status:"CANCELADO"}]}).length,0);
});

test("estorno integral na modal usa vínculo confirmado, permissões por CNPJ e confirmação externa",()=>{
 const modal=read("../src/components/PdvClosedSaleModal.jsx");
 for(const marker of ["diagnostico-recuperacao","preparacao-execucao","reservaId!==reservation.id","op.vendaId===selectedSale.id","p.pdvAcessar&&p.pdvCancelarVenda","VINCULO_CONFIRMADO","confirmouDevolucaoExterna:true","/estornar-manual","retry:false","Não repita a devolução"])assert.ok(modal.includes(marker),marker);
 assert.match(modal,/reversal.isSuccess\?/);
 assert.match(page,/ordinarySaleConfirmed/);
 assert.match(page,/ordinaryClosedQuery.data\?\.id===saleDetailQuery.data.comandaId/);
 assert.doesNotMatch(modal,/setTab\("VENDA"\)|PdvSaleLayout/);
});

import {buildPdvHistoryRows} from "../src/lib/pdvHistoryRows.js";
test("histórico único agrupa vendas autorizadas sem esconder canceladas ou vendas de origem desconhecida",()=>{
 const order={id:"c",numero:8,createdAt:"2026-12-14T12:00:00Z",itens:[{status:"FATURADO",valorTotal:80,empresaNome:"Pet King"},{status:"FATURADO",valorTotal:50,empresaNome:"Banho e Tosa"}]};
 const sales=[{id:"a",comandaId:"c",status:"FINALIZADA",valorTotal:80,createdAt:"2026-12-14T13:00:00Z"},{id:"b",comandaId:"unknown",status:"FINALIZADA",valorTotal:25},{id:"d",comandaId:"c",status:"ESTORNADA",valorTotal:30}];
 const rows=buildPdvHistoryRows(sales,[order]);
 assert.equal(rows.length,3);
 assert.equal(rows.find(r=>r.kind==="UNIFICADA").total,130);
 assert.equal(rows.find(r=>r.kind==="UNIFICADA").dateKind,"Venda");
 assert.ok(rows.some(r=>r.sale?.id==="b"));
 assert.ok(rows.some(r=>r.sale?.id==="d"));
 assert.equal(buildPdvHistoryRows(sales,[]).length,3);
 assert.equal(buildPdvHistoryRows([], [order])[0].dateKind,"Abertura");
 assert.doesNotMatch(unified,/Histórico de estornos integrais|Vendas unificadas concluídas — estorno integral/);
 assert.match(backend,/rascunhos-estornados/);
});
