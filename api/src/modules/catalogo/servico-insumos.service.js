import {compositionCost,validateSupplyQuantity,isApplicationProduct} from "./servico-insumos.contract.js";

export const includeServiceSupplies={insumos:{include:{produto:{include:{item:{select:{id:true,nome:true,ativo:true,empresaId:true,categoria:{select:{nome:true,tipo:true,ativo:true}}}}}}},orderBy:{id:"asc"}}};

export async function saveServiceSupplies(tx,{empresaId,servicoId,insumos}){
 if(insumos===undefined)return;
 await tx.$queryRaw`SELECT "id" FROM "servicos" WHERE "id"=${servicoId} FOR UPDATE`;
 if(new Set(insumos.map(i=>i.produtoId)).size!==insumos.length||insumos.filter(i=>i.aplicacaoClinica).length>1)throw Error("INSUMO_DUPLICADO");
 const ids=insumos.map(i=>i.produtoId).sort();
 for(const id of ids)await tx.$queryRaw`SELECT "id" FROM "produtos" WHERE "id"=${id} FOR UPDATE`;
 const products=await tx.produto.findMany({where:{id:{in:ids},controlaEstoque:true,item:{empresaId,ativo:true,tipo:"PRODUTO"}},include:{item:{include:{categoria:true}}}});
 if(products.length!==ids.length)throw Error("INSUMO_PRODUTO_INVALIDO");
 const lines=insumos.map(line=>{
  const product=products.find(p=>p.id===line.produtoId);
  const quantidade=validateSupplyQuantity(product.unidade,line.quantidade);
  if(line.aplicacaoClinica&&!isApplicationProduct(product.item))throw Error("INSUMO_APLICACAO_INVALIDA");
  return {produtoId:product.id,quantidade,aplicacaoClinica:!!line.aplicacaoClinica};
 });
 const primary=lines.find(i=>i.aplicacaoClinica);
 if(!primary&&products.some(p=>isApplicationProduct(p.item)))throw Error("INSUMO_APLICACAO_INVALIDA");
 if(primary){
  if(lines.some(i=>i.produtoId!==primary.produtoId&&isApplicationProduct(products.find(p=>p.id===i.produtoId)?.item)))throw Error("INSUMO_APLICACAO_INVALIDA");
  const conflict=await tx.servicoInsumo.findFirst({where:{produtoId:primary.produtoId,aplicacaoClinica:true,servicoId:{not:servicoId}}});
  if(conflict)throw Error("INSUMO_APLICACAO_JA_VINCULADA");
 }
 await tx.servicoInsumo.deleteMany({where:{servicoId}});
 if(lines.length)await tx.servicoInsumo.createMany({data:lines.map(i=>({...i,servicoId}))});
}
export function withSupplyCost(item){
 if(!item?.servico?.insumos?.length)return item;
 const cost=compositionCost(item.servico.insumos),total=Math.round((cost+Number(item.custoReferencia))*100)/100,price=Number(item.precoVenda),profit=Math.round((price-total)*100)/100;
 return {...item,custoAdicional:Number(item.custoReferencia),custoInsumos:cost,custoTotalEstimado:total,lucroBruto:profit,margemBrutaPercentual:price>0?profit/price*100:null,markupPercentual:total>0?profit/total*100:null};
}
