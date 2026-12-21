// Fiscal projection only. No ledger entries, payment creation, stock or commercial mutations.
const KINDS=["PRODUTO","SERVICO","NAO_CLASSIFICADO"];
const fail=code=>{throw Error(code)};
export function fiscalCents(value){
  const raw=String(value??"");
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(raw))fail("FISCAL_VALORES_DIVERGENTES");
  const [whole,fraction=""]=raw.split(".");
  return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
const sum=(arr,get)=>arr.reduce((n,x)=>n+get(x),0);
const order=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
// Half-up cumulative rounding: exact integer conservation, no floating-point multiplication.
function allocate(amount,weights){
  const total=sum(weights,w=>w);
  if(!total){if(amount)fail("FISCAL_VALORES_DIVERGENTES");return weights.map(()=>0);}
  let running=0,previous=0;
  return weights.map(weight=>{
    running+=weight;
    const next=Number((BigInt(amount)*BigInt(running)*2n+BigInt(total))/(2n*BigInt(total)));
    const result=next-previous;previous=next;return result;
  });
}
function kind(line,empresaId){
  const item=line.itemCatalogo;
  if(!item)return "NAO_CLASSIFICADO"; // e.g. legacy package receipt; never infer a fiscal type
  if(item.empresaId!==empresaId)fail("FISCAL_ITEM_OUTRO_CNPJ");
  if(item.tipo==="PRODUTO"&&item.produto&&!item.produto.somenteInsumo)return "PRODUTO";
  if(item.tipo==="SERVICO"&&item.servico)return "SERVICO";
  return "NAO_CLASSIFICADO";
}
export function partitionFiscalSale(venda){
  if(venda.status!=="FINALIZADA"||!venda.empresaId||!venda.itens?.length)fail("FISCAL_VENDA_INCOMPATIVEL");
  const lines=[...venda.itens].sort(order).map(line=>{
    if(!line.id)fail("FISCAL_VALORES_DIVERGENTES");
    const base=fiscalCents(line.valorTotal),unit=fiscalCents(line.valorUnitario),itemDiscount=fiscalCents(line.desconto);
    const quantity=String(line.quantidade??"");
    if(!/^\d{1,9}(?:\.\d{1,3})?$/.test(quantity))fail("FISCAL_VALORES_DIVERGENTES");
    const [qWhole,qFraction=""]=quantity.split(".");
    const milli=BigInt(qWhole)*1000n+BigInt(qFraction.padEnd(3,"0"));
    const gross=(BigInt(unit)*milli+500n)/1000n;
    if(milli<=0n||gross>999999999999n||gross-BigInt(itemDiscount)!==BigInt(base))fail("FISCAL_VALORES_DIVERGENTES");
    return {line,kind:kind(line,venda.empresaId),base,gross:Number(gross),itemDiscount};
  });
  if(new Set(lines.map(l=>l.line.id)).size!==lines.length)fail("FISCAL_VALORES_DIVERGENTES");
  const subtotal=fiscalCents(venda.subtotal),discount=fiscalCents(venda.desconto),surcharge=fiscalCents(venda.acrescimo),total=fiscalCents(venda.valorTotal);
  if(subtotal!==sum(lines,l=>l.base)||discount>subtotal||subtotal-discount+surcharge!==total)fail("FISCAL_VALORES_DIVERGENTES");
  const groups=KINDS.map(kind=>({kind,lines:lines.filter(l=>l.kind===kind)}));
  for(const group of groups)group.base=sum(group.lines,l=>l.base);
  const discounts=allocate(discount,groups.map(g=>g.base)),surcharges=allocate(surcharge,groups.map(g=>g.base));
  for(const [idx,group] of groups.entries()){
    const ds=allocate(discounts[idx],group.lines.map(l=>l.base)),as=allocate(surcharges[idx],group.lines.map(l=>l.base));
    group.discount=discounts[idx];group.surcharge=surcharges[idx];
    group.total=group.base-group.discount+group.surcharge;
    group.lines=group.lines.map((l,i)=>({...l,discount:ds[i],surcharge:as[i],total:l.base-ds[i]+as[i]}));
    group.payments=[];
  }
  // Only commercial tender recorded by the PDV; pending customer credit is a receivable,
  // not an approved payment. Keep the original status and reference, never relabel.
  const payments=[...(venda.pagamentos||[])].filter(p=>p.status==="APROVADO"||(p.status==="PENDENTE"&&p.forma==="CREDITO_CLIENTE")).sort(order).map(payment=>{
    if(!payment.id||!payment.forma)fail("FISCAL_PAGAMENTOS_DIVERGENTES");
    if(payment.sessaoCaixa&&payment.sessaoCaixa.caixa?.empresaId!==venda.empresaId)fail("FISCAL_PAGAMENTO_OUTRO_CNPJ");
    return {payment,original:fiscalCents(payment.valor)};
  });
  if(new Set(payments.map(p=>p.payment.id)).size!==payments.length||sum(payments,p=>p.original)!==total)fail("FISCAL_PAGAMENTOS_DIVERGENTES");
  // Allocate a matrix: every document total matches its allocated tender, every payment
  // is conserved across document classes. Residual cents are deterministic, even when
  // multiple payment methods and zero-valued lines exist.
  let remaining=payments.map(p=>p.original);
  for(const group of groups){
    const shares=allocate(group.total,remaining);
    group.payments=payments.map((p,i)=>({...p,value:shares[i]})).filter(p=>p.value>0);
    remaining=remaining.map((v,i)=>v-shares[i]);
    if(remaining.some(v=>v<0)||sum(group.payments,p=>p.value)!==group.total)fail("FISCAL_PAGAMENTOS_DIVERGENTES");
  }
  if(remaining.some(Boolean))fail("FISCAL_PAGAMENTOS_DIVERGENTES");
  return {subtotal,discount,surcharge,total,groups,lines:groups.flatMap(g=>g.lines),payments:payments.map(p=>({...p,value:p.original})).filter(p=>p.value>0)};
}
export function selectFiscalPartition(partition,tipo){
  if(tipo==="RECIBO")return {kind:"RECIBO",lines:partition.lines,payments:partition.payments,total:partition.total,discount:partition.discount,surcharge:partition.surcharge};
  const kind=tipo==="NFCE"||tipo==="NFE"?"PRODUTO":tipo==="NFSE"?"SERVICO":null;
  if(!kind)fail("DOCUMENTO_SEM_ITENS_COMPATIVEIS");
  if(partition.groups.find(g=>g.kind==="NAO_CLASSIFICADO").lines.length)fail("FISCAL_ITEM_NAO_CLASSIFICADO");
  const group=partition.groups.find(g=>g.kind===kind);
  if(!group.lines.length)fail("DOCUMENTO_SEM_ITENS_COMPATIVEIS");
  if(group.total<=0)fail("FISCAL_PARCELA_SEM_VALOR");
  return group;
}
export const partitionMessages={
  FISCAL_VENDA_INCOMPATIVEL:"A venda precisa estar finalizada e conter itens.",
  FISCAL_VALORES_DIVERGENTES:"Os itens, descontos, acréscimos e total da venda não conferem.",
  FISCAL_PAGAMENTOS_DIVERGENTES:"Os recebimentos vinculados não conferem com o total da venda. Confira antes de emitir.",
  FISCAL_ITEM_OUTRO_CNPJ:"Há item de outro CNPJ nesta venda. Confira a origem antes de emitir.",
  FISCAL_PAGAMENTO_OUTRO_CNPJ:"Há pagamento vinculado ao caixa de outro CNPJ.",
  FISCAL_ITEM_NAO_CLASSIFICADO:"Há item sem destinação fiscal confirmada (pacote, insumo ou catálogo ausente). Confira a venda; somente recibo interno disponível.",
  FISCAL_PARCELA_SEM_VALOR:"A parcela deste tipo de documento está sem valor líquido.",
  DOCUMENTO_SEM_ITENS_COMPATIVEIS:"A venda não possui itens compatíveis com este tipo de documento."
};
export function partitionSummary(p){
  const group=kind=>p.groups.find(g=>g.kind===kind);
  const total=kind=>group(kind).total/100;
  return {totalVenda:p.total/100,mercadorias:total("PRODUTO"),servicos:total("SERVICO"),naoClassificados:total("NAO_CLASSIFICADO"),itensNaoClassificados:group("NAO_CLASSIFICADO").lines.length,desconto:p.discount/100,acrescimo:p.surcharge/100};
}
