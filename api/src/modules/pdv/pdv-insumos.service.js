export const saleableCatalog = {
 AND:[{OR:[{produto:{is:null}},{produto:{is:{somenteInsumo:false}}}]}]
};
export const clinicalPendingOrigin="PDV_APLICACAO_PENDENTE";
export const operationalOrigin = type=>["BANHO_TOSA_OS","PROCEDIMENTO_CLINICO","VACINA_APLICACAO","VERMIFUGACAO_APLICACAO"].includes(type);
const clinicalApplicationOrigin=type=>["VACINA_APLICACAO","VERMIFUGACAO_APLICACAO"].includes(type);

export async function supplyCommandStates(db,lines){
 if(!lines.length)return [];
 const [executions,recipes,products]=await Promise.all([
  db.execucaoServico.findMany({where:{comandaItemId:{in:lines.map(i=>i.id)}},select:{id:true,comandaItemId:true,empresaId:true,itemCatalogoId:true,quantidade:true}}),
  db.servicoInsumo.findMany({where:{servico:{itemId:{in:lines.map(i=>i.itemCatalogoId)}}},select:{aplicacaoClinica:true,servico:{select:{itemId:true}}}}),
  db.produto.findMany({where:{itemId:{in:lines.map(i=>i.itemCatalogoId)},somenteInsumo:true},select:{itemId:true}})
 ]);
 return lines.map(line=>{
  const recipe=recipes.filter(r=>r.servico.itemId===line.itemCatalogoId);
  const execution=executions.find(e=>e.comandaItemId===line.id&&e.empresaId===line.empresaId&&e.itemCatalogoId===line.itemCatalogoId&&Number(e.quantidade)===Number(line.quantidade));
  return {...line,insumos:{configurados:recipe.length>0||line.origemTipo===clinicalPendingOrigin,executado:Boolean(execution),origemOperacional:operationalOrigin(line.origemTipo),aplicacaoClinica:recipe.some(r=>r.aplicacaoClinica)||line.origemTipo===clinicalPendingOrigin,somenteInsumo:products.some(p=>p.itemId===line.itemCatalogoId)}};
 });
}
export async function requireCommandSupplyReadiness(db,lines){
 for(const line of await supplyCommandStates(db,lines)){
  const state=line.insumos;
  if(state.somenteInsumo)throw Error("PRODUTO_SOMENTE_INSUMO");
  if(state.aplicacaoClinica&&!state.executado&&!clinicalApplicationOrigin(line.origemTipo))throw Error("APLICACAO_SERVICO_EXIGE_CONSULTORIO");
  if(state.aplicacaoClinica&&!state.executado)throw Error("EXECUCAO_SERVICO_OBRIGATORIA");
  if(state.configurados&&!state.executado&&!state.origemOperacional)throw Error("EXECUCAO_SERVICO_OBRIGATORIA");
 }
}
