import { lockPacote } from "./pacote-lock.js";

// All mutations of bookings, OS and manual debits acquire the same parent
// package lock before checking or changing these reservations.
export async function travarPacotesDeCreditos(tx,{organizacaoId,empresaId,itemIds}){
 const ids=[...new Set(itemIds.filter(Boolean))];
 if(!ids.length)return;
 const itens=await tx.pacoteClienteItem.findMany({where:{id:{in:ids},pacoteCliente:{organizacaoId,empresaId}},select:{pacoteClienteId:true}});
 for(const pacoteId of [...new Set(itens.map(i=>i.pacoteClienteId))].sort())await lockPacote(tx,{pacoteId,organizacaoId,empresaId});
}
export async function quantidadeReservada(tx,itemId,{ignorarAgendamentoId,ignorarOrdemId}={}){
 const [agenda,ordens]=await Promise.all([
  tx.agendamentoBanhoTosaItem.aggregate({where:{pacoteClienteItemId:itemId,agendamento:{status:{in:["AGUARDANDO_PAGAMENTO","PENDENTE","CONFIRMADO"]},ordem:{is:null},...(ignorarAgendamentoId?{id:{not:ignorarAgendamentoId}}:{})}},_sum:{quantidade:true}}),
  tx.ordemServicoBanhoTosaItem.aggregate({where:{pacoteClienteItemId:itemId,creditoPendente:true,ordem:{status:{in:["AGUARDANDO","EM_BANHO","EM_SECAGEM","EM_TOSA"]},...(ignorarOrdemId?{id:{not:ignorarOrdemId}}:{})}},_sum:{quantidade:true}})
 ]);
 return Number(agenda._sum.quantidade||0)+Number(ordens._sum.quantidade||0);
}
export async function comSaldoDisponivel(tx,item,options){
 const quantidadeReservadaAtual=await quantidadeReservada(tx,item.id,options);
 return {...item,quantidadeReservada:quantidadeReservadaAtual,saldoDisponivel:Math.max(0,Number(item.quantidadeTotal)-Number(item.quantidadeConsumida)-quantidadeReservadaAtual)};
}
export async function validarReservas(tx,{empresaId,organizacaoId,clienteId,petId,itens,referencia,ignorarAgendamentoId,ignorarOrdemId}){
 const selecionados=itens.filter(i=>i.pacoteClienteItemId);
 if(!selecionados.length)return;
 await travarPacotesDeCreditos(tx,{organizacaoId,empresaId,itemIds:selecionados.map(i=>i.pacoteClienteItemId)});
 const agrupados=new Map();
 for(const linha of selecionados){
  const itemId=linha.item?.id||linha.itemCatalogoId;
  const id=linha.pacoteClienteItemId, anterior=agrupados.get(id);
  if(anterior&&anterior.itemId!==itemId)throw Error("CREDITO_PACOTE_INVALIDO");
  agrupados.set(id,{itemId,quantidade:(anterior?.quantidade||0)+Number(linha.quantidade)});
 }
 for(const [id,linha] of agrupados){
  const credito=await tx.pacoteClienteItem.findFirst({where:{id,itemCatalogoId:linha.itemId,pacoteCliente:{organizacaoId,empresaId,clienteId,status:"ATIVO",OR:[{petId:null},{petId}]}},include:{pacoteCliente:true}});
  if(!credito)throw Error("CREDITO_PACOTE_INVALIDO");
  const inicio=new Date(credito.pacoteCliente.inicioValidade);
  const fim=credito.pacoteCliente.fimValidade?new Date(credito.pacoteCliente.fimValidade):null;
  inicio.setUTCHours(0,0,0,0);if(fim)fim.setUTCHours(23,59,59,999);
  if(referencia<inicio||(fim&&referencia>fim))throw Error("PACOTE_FORA_VIGENCIA");
  const saldo=await comSaldoDisponivel(tx,credito,{ignorarAgendamentoId,ignorarOrdemId});
  if(saldo.saldoDisponivel+0.0001<linha.quantidade)throw Error("SALDO_PACOTE_INSUFICIENTE");
 }
}
