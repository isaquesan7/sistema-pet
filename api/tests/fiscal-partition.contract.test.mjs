import test from "node:test";
import assert from "node:assert/strict";
import {partitionFiscalSale,selectFiscalPartition,partitionSummary} from "../src/modules/fiscal/fiscal-partition.js";
const line=(id,tipo,value,extra={})=>({id,quantidade:1,valorUnitario:value,desconto:0,valorTotal:value,itemCatalogo:{empresaId:"a",tipo,...(tipo==="PRODUTO"?{produto:{somenteInsumo:false}}:{servico:{}})},...extra});
const pay=(id,forma,valor,status="APROVADO")=>({id,forma,valor,status,sessaoCaixa:{caixa:{empresaId:"a"},caixaId:"cx"}});
function sale(){return {id:"sale",empresaId:"a",status:"FINALIZADA",subtotal:210,desconto:0,acrescimo:0,valorTotal:210,itens:[line("a","PRODUTO",50),line("b","SERVICO",80),line("c","SERVICO",80)],pagamentos:[pay("a","PIX",210)]}}
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
test("one commercial sale, NFC-e/NF-e and NFS-e receive disjoint items and tender; receipt is not a third fiscal part",()=>{
 const s=sale(),before=structuredClone(s),p=partitionFiscalSale(s),goods=selectFiscalPartition(p,"NFCE"),services=selectFiscalPartition(p,"NFSE"),receipt=selectFiscalPartition(p,"RECIBO");
 assert.deepEqual(s,before);
 assert.deepEqual(partitionSummary(p),{totalVenda:210,mercadorias:50,servicos:160,naoClassificados:0,itensNaoClassificados:0,desconto:0,acrescimo:0});
 assert.deepEqual(goods.lines.map(x=>x.line.id),["a"]);assert.deepEqual(services.lines.map(x=>x.line.id),["b","c"]);
 assert.equal(goods.total,5000);assert.equal(services.total,16000);assert.equal(receipt.total,21000);
 assert.equal(goods.payments[0].value,5000);assert.equal(services.payments[0].value,16000);assert.equal(receipt.payments[0].value,21000);
 assert.equal(goods.payments[0].payment.id,services.payments[0].payment.id);assert.equal(goods.payments[0].original,21000);
 assert.deepEqual(selectFiscalPartition(p,"NFE"),goods);
});
test("cent-exact partition for discounts, surcharges, mixed tenders and fractional quantity",()=>{
 const s=sale();s.itens=[line("z","PRODUTO","0.03"),line("a","SERVICO","0.05"),line("b","PRODUTO","0.08",{quantidade:"0.125",valorUnitario:"0.72",desconto:"0.01"})];
 s.subtotal="0.16";s.desconto="0.03";s.acrescimo="0.02";s.valorTotal="0.15";s.pagamentos=[pay("2","PIX","0.07"),pay("1","DINHEIRO","0.08"),pay("3","PIX","10.00","RECUSADO")];
 const p=partitionFiscalSale(s);assert.equal(sum(p.groups,g=>g.total),15);assert.equal(sum(p.groups,g=>g.discount),3);assert.equal(sum(p.groups,g=>g.surcharge),2);
 assert.deepEqual(partitionSummary(p),{totalVenda:0.15,mercadorias:0.10,servicos:0.05,naoClassificados:0,itensNaoClassificados:0,desconto:0.03,acrescimo:0.02});
 for(const g of p.groups){assert.equal(sum(g.lines,l=>l.total),g.total);assert.equal(sum(g.payments,q=>q.value),g.total);}
 for(const tender of p.payments){assert.equal(sum(p.groups,g=>sum(g.payments,x=>x.payment.id===tender.payment.id?x.value:0)),tender.original);}
 const reversed=partitionFiscalSale({...s,itens:[...s.itens].reverse(),pagamentos:[...s.pagamentos].reverse()});assert.deepEqual(reversed,p);
});
test("conservation for many small-cent splits and three groups, no negative or invented tender",()=>{
 for(let x=1;x<25;x++)for(let y=1;y<14;y++){
   const s=sale(),total=x+y+1,discount=(x+y)%total;
   s.itens=[line("p","PRODUTO",(x/100).toFixed(2)),line("s","SERVICO",(y/100).toFixed(2)),line("other",null,"0.01",{itemCatalogo:null})];
   s.subtotal=(total/100).toFixed(2);s.desconto=(discount/100).toFixed(2);s.valorTotal=((total-discount)/100).toFixed(2);
   const paid=total-discount,first=Math.floor(paid/2);s.pagamentos=[pay("1","PIX",(first/100).toFixed(2)),pay("2","DINHEIRO",((paid-first)/100).toFixed(2))];
   const p=partitionFiscalSale(s);assert.equal(sum(p.groups,g=>g.total),paid);
   for(const g of p.groups){assert.equal(sum(g.payments,t=>t.value),g.total);assert.ok(g.lines.every(l=>l.total>=0));}
   for(const t of p.payments)assert.equal(sum(p.groups,g=>sum(g.payments,q=>q.payment.id===t.payment.id?q.value:0)),t.original);
   assert.throws(()=>selectFiscalPartition(p,"NFCE"),/FISCAL_ITEM_NAO_CLASSIFICADO/);
 }
});
test("fail closed on unknown or internal item, mismatched CNPJ, malformed sale, insufficient payment; preserve receipts and pending credit",()=>{
 for(const [mutate,code] of [
  [s=>s.itens[0].itemCatalogo.empresaId="b","FISCAL_ITEM_OUTRO_CNPJ"],
  [s=>s.pagamentos[0].sessaoCaixa.caixa.empresaId="b","FISCAL_PAGAMENTO_OUTRO_CNPJ"],
  [s=>s.pagamentos[0].valor=209.99,"FISCAL_PAGAMENTOS_DIVERGENTES"],
  [s=>s.pagamentos[0].status="PENDENTE","FISCAL_PAGAMENTOS_DIVERGENTES"],
  [s=>s.itens[0].valorTotal=49.99,"FISCAL_VALORES_DIVERGENTES"],
  [s=>s.desconto=1,"FISCAL_VALORES_DIVERGENTES"],
  [s=>s.status="CANCELADA","FISCAL_VENDA_INCOMPATIVEL"]
 ]){const s=sale();mutate(s);assert.throws(()=>partitionFiscalSale(s),new RegExp(code));}
 for(const mutate of [s=>s.itens[0].itemCatalogo.produto.somenteInsumo=true,s=>s.itens[0].itemCatalogo=null]){
   const s=sale();mutate(s);const p=partitionFiscalSale(s);
   assert.throws(()=>selectFiscalPartition(p,"NFSE"),/FISCAL_ITEM_NAO_CLASSIFICADO/);assert.equal(selectFiscalPartition(p,"RECIBO").total,21000);
 }
 const s=sale();s.pagamentos=[pay("f","CREDITO_CLIENTE",210,"PENDENTE")];const p=partitionFiscalSale(s);
 assert.equal(selectFiscalPartition(p,"NFSE").payments[0].payment.status,"PENDENTE");
 const zero=sale();zero.desconto=210;zero.valorTotal=0;zero.pagamentos=[];assert.throws(()=>selectFiscalPartition(partitionFiscalSale(zero),"NFCE"),/FISCAL_PARCELA_SEM_VALOR/);
});
