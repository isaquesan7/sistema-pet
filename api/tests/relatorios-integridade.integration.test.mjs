import test from "node:test";
import assert from "node:assert/strict";
const url=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
assert.equal(process.env.NODE_ENV,"test");
assert.ok(["localhost","127.0.0.1"].includes(url.hostname)&&url.pathname==="/pointvet_unified_ci","Disposable CI database required");
const {default:prisma}=await import("../src/config/prisma.js");
const r=await import("../src/modules/relatorios/relatorios.service.js");
const f=await import("../src/modules/financeiro/financeiro.service.js");

test("reports: exact totals, permitted company scope, cash receipts/reversals, fiscal simulation and full safe CSV",async()=>{
 const suffix=Date.now().toString(36),org="rep-org-"+suffix,empresaId="rep-a-"+suffix,other="rep-b-"+suffix,hidden="rep-hidden-"+suffix,usuarioId="rep-op-"+suffix;
 const ctx={organizacaoId:org,empresaId,usuarioId,dataInicio:"2026-12-01",dataFim:"2026-12-01"};
 const mid=new Date("2026-12-01T12:00:00Z"),earlier=new Date("2026-11-30T12:00:00Z");
 try{
  await prisma.organizacao.create({data:{id:org,slug:org,nome:"Relatórios CI"}});
  await prisma.empresa.createMany({data:[empresaId,other,hidden].map((id,i)=>({id,organizacaoId:org,cnpj:String(81+i)+String(Date.now()).slice(-12),nomeFantasia:"Relatório "+i,razaoSocial:"Relatório "+i,tipo:"LOJA_CONSULTORIO"}))});
  await prisma.usuario.create({data:{id:usuarioId,nome:"Relatórios CI",email:usuarioId+"@example.invalid",senhaHash:"ci-only"}});
  const permission=await prisma.permissao.upsert({where:{codigo:"relatorios.visualizar"},update:{},create:{codigo:"relatorios.visualizar",nome:"Relatórios"}});
  for(const id of [empresaId,other,hidden]){
   const cargo=await prisma.cargo.create({data:{empresaId:id,nome:"Cargo CI"}});
   if(id!==hidden)await prisma.cargoPermissao.create({data:{cargoId:cargo.id,permissaoId:permission.id}});
   await prisma.usuarioEmpresa.create({data:{empresaId:id,usuarioId,cargoId:cargo.id}});
  }
  const cliente=await prisma.cliente.create({data:{organizacaoId:org,nome:"=CLIENTE CI",createdAt:mid}});
  const especie=await prisma.especie.create({data:{organizacaoId:org,nome:"Cão CI"}});
  const pet=await prisma.pet.create({data:{clienteId:cliente.id,especieId:especie.id,nome:"Pet CI"}});
  await prisma.atendimentoClinico.create({data:{empresaId,clienteId:cliente.id,petId:pet.id,veterinarioId:usuarioId,status:"FINALIZADO",createdAt:mid,iniciadoEm:mid,finalizadoEm:new Date(mid.getTime()+20*60000)}});
  await prisma.agendamentoBanhoTosa.createMany({data:["CONCLUIDO","FALTOU","CONFIRMADO","EM_ATENDIMENTO"].map((status,i)=>({empresaId,clienteId:cliente.id,petId:pet.id,status,inicio:new Date(mid.getTime()+i*3600000),fim:new Date(mid.getTime()+(i+1)*3600000)}))});
  const conta=await prisma.contaCliente.create({data:{organizacaoId:org,clienteId:cliente.id,senhaHash:"ci-only"}});
  const mkSale=(company,value,status="FINALIZADA",extra={})=>prisma.venda.create({data:{empresaId:company,usuarioId,clienteId:cliente.id,status,subtotal:value,valorTotal:value,createdAt:mid,finalizadaEm:mid,...extra}});
  const sale=await mkSale(empresaId,100);
  const saleB=await mkSale(other,40);
  await mkSale(hidden,900);
  await mkSale(empresaId,150,"CANCELADA",{createdAt:earlier,canceladaEm:mid});
  await prisma.pagamento.createMany({data:[{vendaId:sale.id,forma:"PIX",status:"APROVADO",valor:70,pagoEm:mid},{vendaId:sale.id,forma:"CREDITO_CLIENTE",status:"APROVADO",valor:30,pagoEm:mid},{vendaId:saleB.id,forma:"DINHEIRO",status:"APROVADO",valor:40,pagoEm:mid}]});
  await prisma.vendaItem.createMany({data:Array.from({length:17},(_,i)=>({vendaId:sale.id,descricao:i===16?"=FORMULA CI":"Item "+i,quantidade:1,valorUnitario:1,valorTotal:1}))});
  await prisma.transacaoOnline.create({data:{organizacaoId:org,empresaId,clienteId:cliente.id,contaClienteId:conta.id,forma:"PIX",status:"APROVADO",valor:20,aprovadoEm:mid}});
  const title=async(tipo,valor)=>prisma.tituloFinanceiro.create({data:{organizacaoId:org,empresaId,tipo,descricao:tipo,valorOriginal:valor}});
  const rec=await title("RECEBER",50),pag=await title("PAGAR",30);
  await prisma.baixaFinanceira.createMany({data:[
   {tituloId:rec.id,usuarioId,forma:"PIX",valor:50,pagoEm:mid},
   {tituloId:rec.id,usuarioId,forma:"PIX",valor:10,pagoEm:earlier,estornadoEm:mid,estornadoPorId:usuarioId,motivoEstorno:"Estorno de teste CI"},
   {tituloId:pag.id,usuarioId,forma:"DINHEIRO",valor:30,pagoEm:mid}
  ]});
  const catalog=await prisma.itemCatalogo.create({data:{empresaId,tipo:"PRODUTO",nome:"Produto zerado CI",precoVenda:10}});
  await prisma.produto.create({data:{itemId:catalog.id,controlaEstoque:true,estoqueMinimo:0}});
  await prisma.documentoFiscal.createMany({data:[{empresaId,tipo:"NFCE",status:"AUTORIZADO",simulado:true,valorTotal:100,createdAt:mid},{empresaId,tipo:"NFCE",status:"AUTORIZADO",simulado:false,valorTotal:20,createdAt:mid}]});
  const result=await r.gerarPainel(ctx);
  assert.deepEqual(result.avisos,[],JSON.stringify(result.avisos));
  assert.equal(result.periodo.dias,1);
  assert.equal(result.vendas.faturamento,100);
  assert.equal(result.vendas.vendas,1);
  assert.equal(result.vendas.canceladas,1);
  assert.equal(result.vendas.ticketMedio,100);
  assert.equal(result.vendas.topItens.length,17);
  assert.equal(result.clientes.compradoresPeriodo,1);
  assert.equal(result.clientes.petsAtivos,1);
  assert.equal(result.operacao.consultorio.finalizados,1);
  assert.equal(result.operacao.consultorio.tempoMedioMinutos,20);
  assert.equal(result.operacao.banhoTosa.agendamentos,4);
  assert.equal(result.operacao.banhoTosa.taxaComparecimento,66.67);
  assert.equal(result.estoque.itensZerados,1);
  assert.equal(result.estoque.estoqueBaixo[0].produto,"Produto zerado CI");
  assert.equal(result.financeiro.recebimentos,130);
  assert.equal(result.financeiro.pagamentos,30);
  assert.equal(result.financeiro.resultado,100);
  assert.equal(result.financeiro.formas.reduce((s,row)=>s+row.valor,0),100);
  const fin=await f.resumo(ctx);
  assert.equal(result.financeiro.recebimentos,fin.receitasRealizadas);
  assert.equal(result.financeiro.resultado,fin.saldoPeriodo);
  assert.equal(result.fiscal.simulados,1);
  assert.equal(result.fiscal.autorizados,1);
  assert.equal(result.fiscal.valorAutorizado,20);
  const consolidated=await r.gerarPainel({...ctx,escopo:"organizacao"});
  assert.deepEqual(consolidated.avisos,[]);
  assert.equal(consolidated.vendas.faturamento,140);
  assert.equal(consolidated.financeiro.recebimentos,170);
  assert.equal(consolidated.empresas.length,2);
  const csv=await r.exportarCsv({...ctx,tipo:"vendas"});
  assert.equal(csv.conteudo.split("\r\n").length,18);
  assert.ok(csv.conteudo.includes("'=FORMULA CI"));
  const clientCsv=await r.exportarCsv({...ctx,tipo:"clientes"});
  assert.ok(clientCsv.conteudo.includes("'=CLIENTE CI"));
  for(const tipo of ["estoque","financeiro","fiscal"])assert.ok((await r.exportarCsv({...ctx,tipo})).conteudo.includes("\r\n"));
  await assert.rejects(()=>r.gerarPainel({...ctx,dataInicio:"2026-02-30"}),/RELATORIO_PERIODO_INVALIDO/);
  await assert.rejects(()=>r.gerarPainel({...ctx,dataInicio:"2026-12-02"}),/RELATORIO_PERIODO_INVALIDO/);
  await assert.rejects(()=>r.gerarPainel({...ctx,organizacaoId:"unrelated"}),/RELATORIO_SEM_EMPRESAS/);
 }finally{await prisma.$disconnect();}
});
