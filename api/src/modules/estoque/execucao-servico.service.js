import {money,quantityMillis,validateSupplyQuantity} from "../catalogo/servico-insumos.contract.js";
import {includeServiceSupplies} from "../catalogo/servico-insumos.service.js";

const today=()=>new Date(new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())+"T00:00:00.000Z");
const fail=(code,item)=>{const error=Error(code);error.itemNome=item;throw error;};
export async function loadExecutableService(tx,{empresaId,itemCatalogoId}){
 await tx.$queryRaw`SELECT "id" FROM "servicos" WHERE "itemId"=${itemCatalogoId} FOR SHARE`;
 const item=await tx.itemCatalogo.findFirst({where:{id:itemCatalogoId,empresaId,tipo:"SERVICO",ativo:true},include:{servico:{include:includeServiceSupplies}}});
 if(!item?.servico)throw Error("ITEM_NAO_ENCONTRADO");
 return item;
}

// Must run inside the transaction confirming the actual operational event.
// Not called from payment/financial reversal. The physical consumption is permanent.
export async function executarServicoComInsumos(tx,{empresaId,usuarioId,itemCatalogoId,quantidade,origemTipo,origemId,comandaItemId=null,vendaItemId=null,pacoteClienteId=null,valorPrevisto,aplicacao=null}){
 const prev=await tx.execucaoServico.findUnique({where:{empresaId_origemTipo_origemId:{empresaId,origemTipo,origemId}}});
 if(prev){
  if(prev.itemCatalogoId!==itemCatalogoId||Number(prev.quantidade)!==Number(quantidade)||prev.comandaItemId!==comandaItemId||prev.vendaItemId!==vendaItemId||prev.pacoteClienteId!==pacoteClienteId)throw Error("EXECUCAO_SERVICO_CONFLITO");
  return prev;
 }
 const item=await loadExecutableService(tx,{empresaId,itemCatalogoId});
 const recipe=item.servico.insumos;
 if(!recipe.length)return null;
 const count=Number(quantidade);
 if(!Number.isInteger(count)||count<=0)throw Error("QUANTIDADE_SERVICO_INTEIRA");
 const primary=recipe.find(i=>i.aplicacaoClinica);
 if(primary&&!aplicacao)throw Error("APLICACAO_SERVICO_EXIGE_CONSULTORIO");
 if(aplicacao&&(!primary||primary.produtoId!==aplicacao.produtoId||quantityMillis(primary.quantidade)*count!==quantityMillis(aplicacao.quantidade)))throw Error("INSUMO_APLICACAO_QUANTIDADE");
 const ordered=[...recipe].sort((a,b)=>a.produtoId.localeCompare(b.produtoId));
 for(const row of ordered){
  await tx.$queryRaw`SELECT "id" FROM "produtos" WHERE "id"=${row.produtoId} FOR SHARE`;
  await tx.$queryRaw`SELECT "id" FROM "estoque_saldos" WHERE "produtoId"=${row.produtoId} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "lotes_produtos" WHERE "produtoId"=${row.produtoId} ORDER BY "id" FOR UPDATE`;
 }
 const prepared=[];
 for(const row of ordered){
  const product=await tx.produto.findFirst({where:{id:row.produtoId,controlaEstoque:true,item:{empresaId,ativo:true}},include:{item:{select:{nome:true}}}});
  if(!product)fail("INSUMO_PRODUTO_INVALIDO",row.produto.item.nome);
  const qty=validateSupplyQuantity(product.unidade,Number(row.quantidade)*count),milli=quantityMillis(qty);
  const saldo=await tx.estoqueSaldo.findUnique({where:{produtoId:product.id}});
  if(!saldo||Math.round(Number(saldo.quantidade)*1000)<milli)fail("ESTOQUE_INSUFICIENTE",product.item.nome);
  const parts=[];
  if(product.controlaLote||product.controlaValidade||aplicacao?.produtoId===product.id&&aplicacao.loteId){
   const lotId=aplicacao?.produtoId===product.id?aplicacao.loteId:null;
   const valid=product.controlaValidade?{dataValidade:{gte:today()}}:{OR:[{dataValidade:null},{dataValidade:{gte:today()}}]};
   const lots=await tx.loteProduto.findMany({where:{produtoId:product.id,quantidadeAtual:{gt:0},...(lotId?{id:lotId}:{}),...valid},orderBy:[{dataValidade:"asc"},{createdAt:"asc"},{id:"asc"}]});
   let remaining=milli;
   for(const lot of lots){
    const take=Math.min(remaining,Math.round(Number(lot.quantidadeAtual)*1000));
    if(take>0){parts.push({lot,milli:take});remaining-=take;}
    if(!remaining)break;
   }
   if(remaining)fail("ESTOQUE_INSUFICIENTE",product.item.nome);
  }else parts.push({lot:null,milli});
  prepared.push({product,qty,milli,saldo,parts});
 }
 const custoInsumos=money(prepared.reduce((sum,x)=>sum+x.qty*Number(x.product.custoMedio),0));
 const custoAdicional=money(Number(item.custoReferencia)*count);
 // Create before movements to enforce idempotency at the database boundary.
 const execution=await tx.execucaoServico.create({data:{empresaId,itemCatalogoId,nomeServico:item.nome,comandaItemId,vendaItemId,pacoteClienteId,origemTipo,origemId,usuarioId,quantidade:count,custoInsumos,custoAdicional,custoTotal:money(custoInsumos+custoAdicional),valorPrevisto:money(valorPrevisto??Number(item.precoVenda)*count),materiais:[]}});
 const materials=[];
 for(const {product,qty,milli,saldo,parts} of prepared){
  const changed=await tx.estoqueSaldo.updateMany({where:{produtoId:product.id,quantidade:{gte:qty}},data:{quantidade:{decrement:qty}}});
  if(changed.count!==1)fail("ESTOQUE_INSUFICIENTE",product.item.nome);
  let balance=Math.round(Number(saldo.quantidade)*1000);
  for(const part of parts){
   const amount=part.milli/1000;
   if(part.lot){
    const updated=await tx.loteProduto.updateMany({where:{id:part.lot.id,quantidadeAtual:{gte:amount}},data:{quantidadeAtual:{decrement:amount}}});
    if(updated.count!==1)fail("ESTOQUE_INSUFICIENTE",product.item.nome);
   }
   const movement=await tx.movimentacaoEstoque.create({data:{empresaId,produtoId:product.id,loteId:part.lot?.id||null,usuarioId,tipo:"CONSUMO_INTERNO",quantidade:amount,saldoAnterior:balance/1000,saldoPosterior:(balance-part.milli)/1000,custoUnitario:product.custoMedio,origemTipo:"EXECUCAO_SERVICO",origemId:execution.id,observacao:"Insumo: "+item.nome}});
   materials.push({produtoId:product.id,nome:product.item.nome,unidade:product.unidade,quantidade:amount,custoUnitario:Number(product.custoMedio),loteId:part.lot?.id||null,lote:part.lot?.numeroLote||null,movimentacaoId:movement.id});
   balance-=part.milli;
  }
 }
 return tx.execucaoServico.update({where:{id:execution.id},data:{materiais:materials}});
}
