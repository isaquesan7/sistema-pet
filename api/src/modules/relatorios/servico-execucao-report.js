const num=value=>Number(value??0);
const cents=value=>BigInt(Math.round(num(value)*100));
const real=value=>Number(value)/100;

// The final sale may include a global discount/surcharge. Allocate the exact
// total across line items proportionally, distributing rounding cents deterministically.
export function allocateNetRevenue(sale){
 const total=cents(sale.valorTotal),lines=(sale.itens||[]).map(i=>({id:i.id,weight:cents(i.valorTotal)}));
 const weight=lines.reduce((s,i)=>s+i.weight,0n),out=new Map();
 if(!lines.length)return out;
 if(weight<=0n){
  const per=total/BigInt(lines.length),remaining=Number(total%BigInt(lines.length));
  [...lines].sort((a,b)=>a.id.localeCompare(b.id)).forEach((i,index)=>out.set(i.id,real(per+(index<remaining?1n:0n))));
  return out;
 }
 const alloc=lines.map(i=>({id:i.id,amount:total*i.weight/weight,remainder:total*i.weight%weight}));
 let missing=total-alloc.reduce((s,i)=>s+i.amount,0n);
 alloc.sort((a,b)=>a.remainder===b.remainder?a.id.localeCompare(b.id):a.remainder>b.remainder?-1:1);
 for(const i of alloc){if(missing>0n){i.amount++;missing--;}out.set(i.id,real(i.amount));}
 return out;
}

export function summarizeExecutions(rows){
 const groups=new Map();
 for(const row of rows){
  const key=row.empresaId+":"+row.itemCatalogoId;
  const g=groups.get(key)||{id:key,empresa:row.empresa,nome:row.nomeServico,quantidade:0,receita:0,custoInsumos:0,custoAdicional:0,custoTotal:0,pendentes:0,estornados:0,pacotes:0,execucoes:0};
  g.quantidade+=num(row.quantidade);
  for(const f of ["receita","custoInsumos","custoAdicional","custoTotal"])g[f]+=num(row[f]);
  if(row.situacao==="PENDENTE")g.pendentes++;
  if(row.situacao==="ESTORNADO")g.estornados++;
  if(row.pacoteClienteId)g.pacotes++;
  g.execucoes++;
  groups.set(key,g);
 }
 const round=n=>Math.round((n+Number.EPSILON)*100)/100;
 const aggregated=[...groups.values()].map(g=>({...g,receita:round(g.receita),custoInsumos:round(g.custoInsumos),custoAdicional:round(g.custoAdicional),custoTotal:round(g.custoTotal),resultado:round(g.receita-g.custoTotal),margem:g.receita>0?round(100*(g.receita-g.custoTotal)/g.receita):null})).sort((a,b)=>b.receita-a.receita);
 return {resumo:aggregated,detalhes:rows,quantidade:rows.reduce((s,r)=>s+num(r.quantidade),0),receita:round(aggregated.reduce((s,r)=>s+r.receita,0)),custoTotal:round(aggregated.reduce((s,r)=>s+r.custoTotal,0)),resultado:round(aggregated.reduce((s,r)=>s+r.resultado,0))};
}

export async function serviceExecutionReport(db,companyIds,inicio,fim){
 const executions=await db.execucaoServico.findMany({where:{empresaId:{in:companyIds},executadoEm:{gte:inicio,lte:fim}},orderBy:{executadoEm:"desc"}});
 if(!executions.length)return summarizeExecutions([]);
 const commandIds=executions.map(e=>e.comandaItemId).filter(Boolean),saleItemIds=executions.map(e=>e.vendaItemId).filter(Boolean),packageIds=executions.map(e=>e.pacoteClienteId).filter(Boolean);
 const [sales,packages,companies]=await Promise.all([
  db.vendaItem.findMany({where:{venda:{empresaId:{in:companyIds}},OR:[{comandaItemId:{in:commandIds}},{id:{in:saleItemIds}}]},select:{id:true,comandaItemId:true,itemCatalogoId:true,quantidade:true,venda:{select:{id:true,empresaId:true,status:true,valorTotal:true,itens:{select:{id:true,valorTotal:true}}}}}}),
  db.pacoteCliente.findMany({where:{id:{in:packageIds},empresaId:{in:companyIds}},select:{id:true,empresaId:true,status:true,venda:{select:{status:true}}}}),
  db.empresa.findMany({where:{id:{in:companyIds}},select:{id:true,nomeFantasia:true}})
 ]);
 const allocated=new Map();
 const rows=executions.map(e=>{
  const matching=sales.filter(i=>i.venda.empresaId===e.empresaId&&i.itemCatalogoId===e.itemCatalogoId&&num(i.quantidade)===num(e.quantidade)&&(e.vendaItemId?i.id===e.vendaItemId:e.comandaItemId&&i.comandaItemId===e.comandaItemId));
  const final=matching.filter(i=>i.venda.status==="FINALIZADA");
  const pkg=e.pacoteClienteId?packages.find(p=>p.id===e.pacoteClienteId&&p.empresaId===e.empresaId):null;
  let receita=0,situacao="PENDENTE";
  if(pkg){
   if(pkg.venda?.status==="FINALIZADA"&&pkg.status!=="CANCELADO"){receita=num(e.valorPrevisto);situacao="RATEIO_PACOTE";}
   else if(pkg.status==="CANCELADO"||["CANCELADA","ESTORNADA"].includes(pkg.venda?.status))situacao="ESTORNADO";
  }else if(final.length===1){
   const sale=final[0].venda;
   if(!allocated.has(sale.id))allocated.set(sale.id,allocateNetRevenue(sale));
   receita=allocated.get(sale.id).get(final[0].id)||0;situacao="FATURADO";
  }else if(final.length>1)situacao="REVISAR";
  else if(matching.some(i=>["CANCELADA","ESTORNADA"].includes(i.venda.status)))situacao="ESTORNADO";
  return {...e,empresa:companies.find(c=>c.id===e.empresaId)?.nomeFantasia||"Empresa",quantidade:num(e.quantidade),custoInsumos:num(e.custoInsumos),custoAdicional:num(e.custoAdicional),custoTotal:num(e.custoTotal),valorPrevisto:num(e.valorPrevisto),receita,situacao,resultado:Math.round((receita-num(e.custoTotal))*100)/100};
 });
 return summarizeExecutions(rows);
}
