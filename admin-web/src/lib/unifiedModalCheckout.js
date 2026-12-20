import {manualReaisToCents,previewManualReceipt} from "./unifiedManualAllocation.js";

export function commandReviewMatches(review,draft){
 if(!review||!draft||review.id!==draft.id||(review.cliente?.id||null)!==(draft.cliente?.id||null)||draft.status!=="ABERTA")return false;
 const signature=order=>JSON.stringify((order.itens||[]).filter(i=>i.status==="ATIVO").map(i=>[
  i.id,i.empresaId,i.itemCatalogoId,i.petId||i.pet?.id||null,Number(i.quantidade),Number(i.valorUnitario),Number(i.valorTotal)
 ]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 return signature(review)===signature(draft);
}

// Associate declared metadata with the exact saved allocation, never with its
// array index alone: the server sorts payment forms and values in its snapshot.
export function receiptFromConfirmedAllocation(preparation,versao,allocation,forms,confirmed){
 if(confirmed!==true||!allocation?.pronto||preparation?.status!=="PREPARADA"||preparation.versao!==versao||
  preparation.operacoes?.length!==allocation.alocacoes.length)throw Error("Confira novamente os recebimentos antes de finalizar.");
 const declarations={};
 for(const op of preparation.operacoes){
  const expected=allocation.alocacoes.find(a=>a.empresaId===op.empresaId);
  if(!expected||expected.sessaoCaixaId!==op.sessaoCaixaId||expected.pagamentos.length!==op.pagamentos.length)
   throw Error("A preparação diverge dos pagamentos informados.");
  const rows=forms[op.empresaId]?.pagamentos||[];
  const candidates=expected.pagamentos.map((p,i)=>({...p,metadata:rows[i]||{},used:false}));
  declarations[op.empresaId]={};
  for(const [index,payment] of op.pagamentos.entries()){
   const match=candidates.find(row=>!row.used&&row.forma===payment.forma&&row.valorCentavos===payment.valorCentavos);
   if(!match)throw Error("A preparação diverge dos pagamentos informados.");
   match.used=true;
   declarations[op.empresaId][index]={confirmadoPeloAtendente:true,
    parcelas:payment.forma==="CARTAO_CREDITO"?String(match.metadata.parcelas??"1"):"1",
    referencia:match.metadata.referencia||""};
  }
 }
 const receipt=previewManualReceipt(preparation,versao,declarations);
 if(!receipt.pronto)throw Error("Recebimento inválido. Confira valores, parcelas e referências.");
 return receipt.dados;
}

export function validModalPaymentMetadata(forms){
 return Object.values(forms).every(form=>(form.pagamentos||[]).every(p=>
  (p.forma!=="CARTAO_CREDITO"||(/^\d{1,2}$/.test(String(p.parcelas??"1"))&&Number(p.parcelas??"1")>=1&&Number(p.parcelas??"1")<=24))&&
  String(p.referencia||"").length<=120&& !manualReaisToCents(p.valor).erro
 ));
}

/** Hydrate saved payments from the immutable server snapshot, in cents.
 * Do not guess credit installments or declare a receipt on resume.
 */
export function formsFromSavedPreparation(prep,reservation,versao){
 if(!prep)return {};
 if(prep.status!=="PREPARADA"||prep.versao!==versao||prep.reservaId!==reservation.id||
  !Array.isArray(prep.operacoes)||prep.operacoes.length!==reservation.operacoes.length)
  throw Error("Preparação indisponível ou divergente. Confira a comanda.");
 const forms={};
 for(const op of prep.operacoes){
  const reserved=reservation.operacoes.find(r=>r.empresaId===op.empresaId);
  const total=manualReaisToCents(reserved?.valor);
  if(!reserved||forms[op.empresaId]||!op.sessaoCaixaId||total.erro||
   !Array.isArray(op.pagamentos)||!op.pagamentos.length||
   op.pagamentos.some(p=>!Number.isSafeInteger(p.valorCentavos)||p.valorCentavos<=0)||
   op.pagamentos.reduce((sum,p)=>sum+p.valorCentavos,0)!==total.centavos)
   throw Error("Valores da preparação divergentes.");
  forms[op.empresaId]={sessaoCaixaId:op.sessaoCaixaId,pagamentos:op.pagamentos.map((payment,i)=>({
   id:"saved:"+i,forma:payment.forma,valor:(payment.valorCentavos/100).toFixed(2),
   parcelas:payment.forma==="CARTAO_CREDITO"?"":"1",referencia:""
  }))};
 }
 return forms;
}
