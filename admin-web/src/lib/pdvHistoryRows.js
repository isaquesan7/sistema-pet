// Presentation only. Merge authorized completed unified commands with the
// current CNPJ's existing sales. Never infer access from a sale's parent ID.
export function buildPdvHistoryRows(sales=[],completed=[]){
 const known=new Set(completed.map(order=>order.id));
 const byOrder=new Map();
 for(const sale of sales){
  if(!sale.comandaId||!known.has(sale.comandaId))continue;
  const list=byOrder.get(sale.comandaId)||[];list.push(sale);byOrder.set(sale.comandaId,list);
 }
 const rows=completed.map(order=>{
  const linked=(byOrder.get(order.id)||[]).filter(s=>s.status==="FINALIZADA");
  const last=linked.slice().sort((a,b)=>new Date(b.finalizadaEm||b.createdAt)-new Date(a.finalizadaEm||a.createdAt))[0];
  const items=(order.itens||[]).filter(item=>item.status!=="CANCELADO");
  const companies=[...new Set(items.map(item=>item.empresaNome||item.empresa?.nomeFantasia).filter(Boolean))];
  return {key:"comanda:"+order.id,kind:"UNIFICADA",order,number:order.numero,client:order.cliente?.nome||"Consumidor",date:last?.finalizadaEm||last?.createdAt||order.createdAt,dateKind:last?"Venda":"Abertura",items:items.length,companies,total:items.reduce((sum,item)=>sum+Number(item.valorTotal||0),0),status:"FECHADA"};
 });
 for(const sale of sales){
  if(sale.status==="FINALIZADA"&&known.has(sale.comandaId))continue;
  rows.push({key:"venda:"+sale.id,kind:"VENDA",sale,number:sale.numero,client:sale.cliente?.nome||"Consumidor",date:sale.finalizadaEm||sale.createdAt,dateKind:"Venda",items:sale._count?.itens||0,total:Number(sale.valorTotal||0),status:sale.status});
 }
 return rows.sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
}
