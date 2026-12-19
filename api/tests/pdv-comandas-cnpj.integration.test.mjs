/** M.5.71 — regressao real no PostgreSQL descartavel: um CNPJ jamais
 * recebe itens, vendas ou comandas vazias abertos apenas no outro.
 * Nao usar Pet King DEV, staging ou producao neste teste. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {criarCliente,atualizarCliente} from "../src/modules/clientes/clientes.service.js";
import prisma from "../src/config/prisma.js";
import {criarAtendimento,buscarAtendimento,iniciarAtendimento,finalizarAtendimento,adicionarProcedimento,listarAtendimentos,resumo as resumoClinico,criarDocumento} from "../src/modules/consultorio/consultorio.service.js";
import {scheduleClinic,cancelAppointment} from "../src/modules/portal-cliente/portal-cliente.service.js";
import {criarOrdemDireta} from "../src/modules/banho-tosa/banho-tosa.service.js";
import {listarComandasVinculaveis} from "../src/modules/pdv/pdv-comanda-vinculo-servico.js";
import {cancelarComandaComumSemPagamento} from "../src/modules/pdv/pdv-unificado.service.js";
import {criarComanda,listarComandas,buscarComanda,listarComandasCentral,buscarComandaCentral,listarCatalogoCentral,adicionarItemComanda,cancelarItemComanda,converterComandaParaUnificada,fecharComandaEmpresa} from "../src/modules/pdv/pdv.service.js";

test("PDV legado ve somente o escopo de sua empresa mesmo dentro da organizacao",async()=>{
 const suffix=Date.now().toString(36);
 const org="escopo-org-"+suffix, co1="escopo-co1-"+suffix,co2="escopo-co2-"+suffix;
 const cliente="escopo-cli-"+suffix;
 const cnpj1=("91"+String(Date.now()).slice(-12)).padStart(14,"0");
 const cnpj2=("92"+String(Date.now()).slice(-12)).padStart(14,"0");
 const criadas=[];
 const petsCi=[];
 const especiesCi=[];
 const usuarioId="m574-user-"+suffix;
 const cargos=[];
 let createdPermission=false;
 const flagKeys=["POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED",
  "POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS","POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS"];
 const originalFlags=Object.fromEntries(flagKeys.map(k=>[k,process.env[k]]));
 try{
  await prisma.organizacao.create({data:{id:org,slug:"escopo-"+suffix,nome:"Org CNPJ CI"}});
  await prisma.empresa.createMany({data:[
   {id:co1,organizacaoId:org,cnpj:cnpj1,nomeFantasia:"Consultorio",razaoSocial:"Consultorio CI",tipo:"LOJA_CONSULTORIO"},
   {id:co2,organizacaoId:org,cnpj:cnpj2,nomeFantasia:"Estetica",razaoSocial:"Estetica CI",tipo:"BANHO_TOSA"},
  ]});
  await prisma.cliente.create({data:{id:cliente,organizacaoId:org,nome:"Tutor de isolamento"}});
  // Administrative validation protects new/edited records, but legacy tutors remain usable.
  await assert.rejects(()=>criarCliente(org,{nome:"Cadastro sem documento"}),/CADASTRO_INVALIDO/);
  await assert.rejects(()=>atualizarCliente(org,cliente,{nome:"Legado incompleto"}),/CADASTRO_INVALIDO/);
  const registration={nome:"Tutor CI",cpfCnpj:"529.982.247-25",dataNascimento:"1990-02-01",whatsapp:"(71) 98862-4423",email:"ci@example.invalid",cep:"40010-000"};
  const fresh=await criarCliente(org,registration);
  assert.equal(fresh.cpfCnpj,"52998224725");assert.equal(fresh.whatsapp,"71988624423");assert.equal(fresh.cep,"40010000");
  await assert.rejects(()=>criarCliente(org,registration),/DOCUMENTO_JA_CADASTRADO/);
  await assert.rejects(()=>atualizarCliente(org,fresh.id,{cpfCnpj:"00000000000"}),/CADASTRO_INVALIDO/);
  await assert.rejects(()=>atualizarCliente(org,fresh.id,{whatsapp:null}),/CADASTRO_INVALIDO/);
  assert.equal((await atualizarCliente(org,fresh.id,{telefone:"(71) 3333-5555"})).telefone,"7133335555");
  await assert.rejects(()=>atualizarCliente("outro-tenant",fresh.id,{nome:"Não permitido"}),/CLIENTE_NAO_ENCONTRADO/);
  const a=await criarComanda({organizacaoId:org,empresaId:co1,dados:{clienteId:cliente}});
  const b=await criarComanda({organizacaoId:org,empresaId:co2,dados:{clienteId:null}});
  criadas.push(a.id,b.id);
  assert.equal(a.empresaOrigemId,co1);
  assert.equal(b.empresaOrigemId,co2);
  assert.deepEqual((await listarComandas({organizacaoId:org,empresaId:co1})).map(x=>x.id),[a.id]);
  assert.deepEqual((await listarComandas({organizacaoId:org,empresaId:co2})).map(x=>x.id),[b.id]);
  assert.equal((await buscarComanda({organizacaoId:org,empresaId:co1,id:a.id})).id,a.id);
  await assert.rejects(()=>buscarComanda({organizacaoId:org,empresaId:co1,id:b.id}),/COMANDA_NAO_ENCONTRADA/);
  await assert.rejects(()=>buscarComanda({organizacaoId:org,empresaId:co2,id:a.id}),/COMANDA_NAO_ENCONTRADA/);

  const item1="escopo-item1-"+suffix,item2="escopo-item2-"+suffix;
  await prisma.itemCatalogo.createMany({data:[
    {id:item1,empresaId:co1,nome:"Produto unidade A",tipo:"PRODUTO",precoVenda:"10.00"},
    {id:item2,empresaId:co2,nome:"Produto unidade B",tipo:"PRODUTO",precoVenda:"20.00"},
  ]});
  await prisma.comandaItem.createMany({data:[
    {comandaId:a.id,empresaId:co1,itemCatalogoId:item1,descricao:"Produto unidade A",quantidade:1,valorUnitario:"10.00",valorTotal:"10.00"},
    {comandaId:a.id,empresaId:co2,itemCatalogoId:item2,descricao:"Produto unidade B",quantidade:1,valorUnitario:"20.00",valorTotal:"20.00"},
  ]});
  // M.5.74: central unica so agrega linhas de CNPJs autorizados ao usuario.
  const existingPermissao=await prisma.permissao.findUnique({where:{codigo:"pdv.acessar"}});
  const permissao=existingPermissao||await prisma.permissao.create({data:{codigo:"pdv.acessar",nome:"Acessar PDV"}});
  createdPermission=!existingPermissao;
  await prisma.usuario.create({data:{id:usuarioId,nome:"Operador CI central",email:usuarioId+"@example.invalid",senhaHash:"ci-only"}});
  await prisma.usuarioOrganizacao.create({data:{usuarioId,organizacaoId:org}});
  for(const companyId of [co1,co2]){
   const cargo=await prisma.cargo.create({data:{empresaId:companyId,nome:"Operador central CI"}});
   cargos.push(cargo.id);
   await prisma.cargoPermissao.create({data:{cargoId:cargo.id,permissaoId:permissao.id}});
   await prisma.usuarioEmpresa.create({data:{usuarioId,empresaId:companyId,cargoId:cargo.id}});
  }
  const central=await listarComandasCentral({organizacaoId:org,usuarioId});
  assert.deepEqual(new Set(central.map(c=>c.id)),new Set([a.id,b.id]));
  const detalheCentral=await buscarComandaCentral({organizacaoId:org,usuarioId,id:a.id});
  assert.deepEqual(new Set(detalheCentral.itens.map(i=>i.empresaId)),new Set([co1,co2]));
  await prisma.usuarioEmpresa.update({where:{usuarioId_empresaId:{usuarioId,empresaId:co2}},data:{ativo:false}});
  const centralRestrita=await listarComandasCentral({organizacaoId:org,usuarioId});
  assert.deepEqual(centralRestrita.map(c=>c.id),[a.id]);
  assert.deepEqual((await buscarComandaCentral({organizacaoId:org,usuarioId,id:a.id})).itens.map(i=>i.empresaId),[co1]);
  await assert.rejects(()=>buscarComandaCentral({organizacaoId:org,usuarioId,id:b.id}),/COMANDA_NAO_ENCONTRADA/);
  await assert.rejects(()=>buscarComandaCentral({organizacaoId:"outra-organizacao",usuarioId,id:a.id}),/COMANDA_NAO_ENCONTRADA/);
  await prisma.usuarioEmpresa.update({where:{usuarioId_empresaId:{usuarioId,empresaId:co2}},data:{ativo:true}});
  // M.5.75: gestão conjunta, mas item sempre pertence ao CNPJ cadastrado.
  const catalogo=await listarCatalogoCentral({organizacaoId:org,usuarioId,empresaId:co1});
  assert.deepEqual(new Set(catalogo.map(i=>i.empresaId)),new Set([co1,co2]));
  await assert.rejects(()=>adicionarItemComanda({
   empresaId:co1,organizacaoId:org,usuarioId,comandaId:a.id,
   dados:{itemCatalogoId:item2,quantidade:1,desconto:0}
  }),/PDV_UNIFICADO_DESATIVADO/);
  const novo=await adicionarItemComanda({
   empresaId:co1,organizacaoId:org,usuarioId,pdvUnificadoHabilitado:true,comandaId:a.id,
   dados:{itemCatalogoId:item2,quantidade:1,desconto:0}
  });
  assert.equal(novo.empresaId,co2);
  assert.equal((await buscarComandaCentral({organizacaoId:org,usuarioId,id:a.id})).itens.length,3);
  await assert.rejects(()=>cancelarItemComanda({
   empresaId:co1,organizacaoId:org,usuarioId,comandaId:a.id,itemId:novo.id
  }),/PDV_UNIFICADO_DESATIVADO/);
  const cancelado=await cancelarItemComanda({
   empresaId:co1,organizacaoId:org,usuarioId,pdvUnificadoHabilitado:true,
   comandaId:a.id,itemId:novo.id
  });
  assert.equal(cancelado.status,"CANCELADO");
  assert.equal((await buscarComandaCentral({organizacaoId:org,usuarioId,id:a.id})).itens.length,2,
   "Cancelado não deve continuar aparecendo na tela, mas permanece no histórico SQL");
  assert.equal((await prisma.comandaItem.findUnique({where:{id:novo.id}})).status,"CANCELADO");
  await prisma.usuarioEmpresa.update({
   where:{usuarioId_empresaId:{usuarioId,empresaId:co2}},data:{ativo:false}
  });
  await assert.rejects(()=>adicionarItemComanda({
   empresaId:co1,organizacaoId:org,usuarioId,pdvUnificadoHabilitado:true,comandaId:a.id,
   dados:{itemCatalogoId:item2,quantidade:1,desconto:0}
  }),/EMPRESA_SEM_ACESSO/);
  await prisma.usuarioEmpresa.update({
   where:{usuarioId_empresaId:{usuarioId,empresaId:co2}},data:{ativo:true}
  });
  // S1: a segunda empresa também abre comanda ANTES de lançar qualquer
  // item e inclui produto da primeira, sem trocar CNPJ nem exigir tutor.
  // A central de ambos deve exibir a mesma comanda a partir da abertura.
  assert.equal((await buscarComandaCentral({organizacaoId:org,usuarioId,id:b.id})).status,"ABERTA");
  assert.ok((await listarComandasCentral({organizacaoId:org,usuarioId})).some(c=>c.id===b.id));
  const abertoPelaEstetica=await adicionarItemComanda({
   empresaId:co2,organizacaoId:org,usuarioId,pdvUnificadoHabilitado:true,
   comandaId:b.id,dados:{itemCatalogoId:item1,quantidade:1,desconto:0}
  });
  assert.equal(abertoPelaEstetica.empresaId,co1,"Origem do produto define CNPJ do lançamento");
  assert.equal((await buscarComandaCentral({organizacaoId:org,usuarioId,id:b.id})).itens[0].empresaId,co1);
  await cancelarItemComanda({
   empresaId:co2,organizacaoId:org,usuarioId,pdvUnificadoHabilitado:true,
   comandaId:b.id,itemId:abertoPelaEstetica.id
  });
  assert.equal((await buscarComandaCentral({organizacaoId:org,usuarioId,id:b.id})).itens.length,0);
  assert.equal((await prisma.comandaItem.findUnique({where:{id:abertoPelaEstetica.id}})).status,"CANCELADO");

  // M.5.72: fixture sintetica da comanda mista encontrada no preflight
  // comercial: duas empresas da mesma organizacao, itens de ambas,
  // vinculos clinicos/esteticos e nenhuma venda registrada.
  const especie=await prisma.especie.create({data:{organizacaoId:org,nome:"Canino CI"}});
  especiesCi.push(especie.id);
  const pet=await prisma.pet.create({data:{clienteId:cliente,especieId:especie.id,nome:"Pet sintético"}});
  petsCi.push(pet.id);
  await prisma.atendimentoClinico.create({data:{empresaId:co1,clienteId:cliente,petId:pet.id,comandaId:a.id}});
  await prisma.ordemServicoBanhoTosa.create({data:{empresaId:co2,clienteId:cliente,petId:pet.id,comandaId:a.id}});
  assert.equal(await prisma.venda.count({where:{comandaId:a.id}}),0);
  assert.equal(await prisma.atendimentoClinico.count({where:{comandaId:a.id,empresaId:co1}}),1);
  assert.equal(await prisma.ordemServicoBanhoTosa.count({where:{comandaId:a.id,empresaId:co2}}),1);
  // A origem tem papel de ancora para comanda vazia; quando ha itens
  // de dois CNPJs, a visibilidade nao deve depender de escolher um.
  await prisma.comanda.update({where:{id:a.id},data:{empresaOrigemId:null}});
  assert.ok((await listarComandas({organizacaoId:org,empresaId:co1})).some(c=>c.id===a.id));
  assert.ok((await listarComandas({organizacaoId:org,empresaId:co2})).some(c=>c.id===a.id));
  await prisma.comanda.update({where:{id:a.id},data:{empresaOrigemId:co1}});
  // Verificacoes anteriores da fixture de isolamento seguem apos isso.
  const list1=await listarComandas({organizacaoId:org,empresaId:co1});
  const list2=await listarComandas({organizacaoId:org,empresaId:co2});
  assert.equal(list1.find(x=>x.id===a.id).itens.length,1);
  assert.equal(list1.find(x=>x.id===a.id).itens[0].empresaId,co1);
  assert.equal(list2.find(x=>x.id===a.id).itens.length,1);
  assert.equal(list2.find(x=>x.id===a.id).itens[0].empresaId,co2);
  const detail=await buscarComanda({organizacaoId:org,empresaId:co2,id:a.id});
  assert.deepEqual(detail.itens.map(x=>x.empresaId),[co2]);
  assert.equal(detail.vendas.length,0);
  await assert.rejects(()=>buscarComanda({organizacaoId:"org-externa",empresaId:co1,id:a.id}),/COMANDA_NAO_ENCONTRADA/);
  // A conversao de uma comanda sem vendas para o motor de fechamento conjunto
  // e explicita, exige allowlist completa e preserva o mesmo ID e auditoria.
  const scope={organizacaoId:org,usuarioId,empresaId:co1,id:a.id,
   organizacao:{id:org,configuracao:{pdvUnificadoHabilitado:true}}};
  await assert.rejects(()=>converterComandaParaUnificada(scope),/CHECKOUT_MANUAL_DESATIVADO/);
  process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="1";
  process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS=org;
  process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS=co1+","+co2;
  await prisma.configuracaoOrganizacao.create({
   data:{organizacaoId:org,pdvUnificadoHabilitado:true}
  });
  // Comanda limpa e mista NÃO pode virar venda parcial por requisição legada
  // mesmo que um cliente use versão anterior do painel.
  const dadosPagamento={
   sessaoCaixaId:"sessao-inexistente",pagamentos:[{forma:"PIX",valor:10}],
   desconto:0,acrescimo:0
  };
  for(const cnpj of [co1,co2]){
   await assert.rejects(()=>fecharComandaEmpresa({
    empresaId:cnpj,organizacaoId:org,usuarioId,comandaId:a.id,dados:dadosPagamento
   }),/COMANDA_EXIGE_FECHAMENTO_UNIFICADO/);
  }
  assert.equal((await prisma.comanda.findUnique({where:{id:a.id}})).status,"ABERTA");
  assert.equal(await prisma.venda.count({where:{comandaId:a.id}}),0,
   "Bloquear individual nao pode criar nenhuma venda");
  const convertida=await converterComandaParaUnificada(scope);
  assert.equal(convertida.id,a.id);
  assert.equal((await prisma.comanda.findUnique({where:{id:a.id}})).rascunhoUnificado,true);
  assert.equal(await prisma.comandaItem.count({where:{comandaId:a.id,status:"CANCELADO"}}),1);
  assert.equal(await prisma.venda.count({where:{comandaId:a.id}}),0);
  await assert.rejects(()=>converterComandaParaUnificada(scope),/COMANDA_NAO_ENCONTRADA/);
  const cancelarPerm=await prisma.permissao.upsert({where:{codigo:"pdv.cancelar_venda"},update:{},create:{codigo:"pdv.cancelar_venda",nome:"Cancelar venda"}});
  for(const cargoId of cargos)await prisma.cargoPermissao.create({data:{cargoId,permissaoId:cancelarPerm.id}});
  const vazia=await criarComanda({organizacaoId:org,empresaId:co1,dados:{clienteId:cliente}});criadas.push(vazia.id);
  const cancelArgs={organizacaoId:org,empresaId:co1,usuarioId,id:vazia.id,versao:vazia.versaoRascunho,atualizadaEm:vazia.updatedAt.toISOString(),itensAtivos:[],motivo:"Desistência do cliente",confirmouSemPagamento:true};
  assert.equal((await cancelarComandaComumSemPagamento(cancelArgs)).status,"CANCELADA");
  assert.equal((await cancelarComandaComumSemPagamento(cancelArgs)).reutilizada,true);
  assert.equal(await prisma.venda.count({where:{comandaId:vazia.id}}),0);
  assert.equal(await prisma.auditoria.count({where:{entidadeId:vazia.id,acao:"PDV_COMANDA_CANCELADA_SEM_PAGAMENTO"}}),1);
  await assert.rejects(()=>adicionarItemComanda({empresaId:co1,organizacaoId:org,usuarioId,comandaId:vazia.id,dados:{itemCatalogoId:item1,quantidade:1,desconto:0}}),/COMANDA_FECHADA/);
  await assert.rejects(()=>fecharComandaEmpresa({empresaId:co1,organizacaoId:org,usuarioId,comandaId:vazia.id,dados:dadosPagamento}),/COMANDA_FECHADA/);
  const mista=await criarComanda({organizacaoId:org,empresaId:co1,dados:{clienteId:cliente}});criadas.push(mista.id);
  const m1=await adicionarItemComanda({empresaId:co1,organizacaoId:org,usuarioId,comandaId:mista.id,dados:{itemCatalogoId:item1,quantidade:1,desconto:0}});
  const m2=await adicionarItemComanda({empresaId:co1,organizacaoId:org,usuarioId,pdvUnificadoHabilitado:true,comandaId:mista.id,dados:{itemCatalogoId:item2,quantidade:1,desconto:0}});
  const atual=await prisma.comanda.findUnique({where:{id:mista.id}});
  const mixedArgs={...cancelArgs,id:mista.id,versao:atual.versaoRascunho,atualizadaEm:atual.updatedAt.toISOString(),itensAtivos:[m1.id,m2.id]};
  await prisma.cargoPermissao.delete({where:{cargoId_permissaoId:{cargoId:cargos[1],permissaoId:cancelarPerm.id}}});
  await assert.rejects(()=>cancelarComandaComumSemPagamento(mixedArgs),/CANCELAMENTO_SEM_PERMISSAO/);
  await prisma.cargoPermissao.create({data:{cargoId:cargos[1],permissaoId:cancelarPerm.id}});
  await assert.rejects(()=>cancelarComandaComumSemPagamento({...mixedArgs,itensAtivos:[m1.id]}),/RASCUNHO_DESATUALIZADO/);
  assert.equal((await cancelarComandaComumSemPagamento(mixedArgs)).status,"CANCELADA");
  assert.equal(await prisma.comandaItem.count({where:{comandaId:mista.id,status:"CANCELADO"}}),2);
  assert.equal(await prisma.venda.count({where:{comandaId:mista.id}}),0);
  // Issue #42: real service APIs must share the explicitly chosen command.
  const shared=await criarComanda({organizacaoId:org,empresaId:co1,dados:{clienteId:cliente}});criadas.push(shared.id);
  const other=await criarComanda({organizacaoId:org,empresaId:co1,dados:{clienteId:cliente}});criadas.push(other.id);
  const consulta="ci-consulta-"+suffix,banho="ci-banho-"+suffix;
  await prisma.itemCatalogo.createMany({data:[{id:consulta,empresaId:co1,nome:"Consulta CI",tipo:"SERVICO",precoVenda:80},{id:banho,empresaId:co2,nome:"Banho CI",tipo:"SERVICO",precoVenda:50}]});
  const optionsArgs={organizacaoId:org,usuarioId,empresaId:co2,clienteId:cliente};
  const checklist={alergico:false,pulgas:false,carrapatos:false,lesao:false,problemaSaude:false,quedaRecente:false,agressivoReativoMedroso:false,emboloNo:false,itemDeixado:false}; // Explicit synthetic intake
  const options=await listarComandasVinculaveis(prisma,optionsArgs);
  assert.ok(options.some(o=>o.id===shared.id));assert.ok(options.some(o=>o.id===other.id));assert.ok(!options.some(o=>o.id===vazia.id||o.id===a.id));
  assert.deepEqual(await listarComandasVinculaveis(prisma,{...optionsArgs,clienteId:"outro-tutor"}),[]);
  await prisma.usuarioEmpresa.update({where:{usuarioId_empresaId:{usuarioId,empresaId:co1}},data:{ativo:false}});
  assert.ok(!(await listarComandasVinculaveis(prisma,optionsArgs)).some(o=>o.id===shared.id));
  await assert.rejects(()=>criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,comandaId:shared.id,itens:[{itemCatalogoId:banho,quantidade:1}]}}),/COMANDA_VINCULO_SEM_ACESSO/);
  await prisma.usuarioEmpresa.update({where:{usuarioId_empresaId:{usuarioId,empresaId:co1}},data:{ativo:true}});
  const countBefore=await prisma.comanda.count({where:{organizacaoId:org}});
  await adicionarItemComanda({empresaId:co1,organizacaoId:org,usuarioId,comandaId:shared.id,dados:{itemCatalogoId:item1,quantidade:1,desconto:0}});
  const clinic=await criarAtendimento({organizacaoId:org,empresaId:co1,usuarioId,dados:{clienteId:cliente,petId:pet.id,comandaId:shared.id,itemConsultaId:consulta,lancarComanda:true}});
  // Walk-in now reserves an actual professional and a slot in the agenda.
  await assert.rejects(()=>criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,comandaId:shared.id,itens:[{itemCatalogoId:banho,quantidade:1}]}}),/CAPACIDADE_NAO_CONFIGURADA/);
  const worker=await prisma.funcionario.create({data:{organizacaoId:org,nome:"Tosador CI",empresas:{create:{empresaId:co2,ativo:true}}}});
  await prisma.moduloOrganizacao.create({data:{organizacaoId:org,modulo:"BANHO_TOSA",configuracao:{capacidadeAgendaPorEmpresa:{[co2]:{banheiras:1,mesas:1,equipe:[{id:worker.id,habilidades:["BANHO"]}],servicos:[{id:banho,recursos:["BANHO"]}]}}}}});
  const order=await criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,comandaId:shared.id,itens:[{itemCatalogoId:banho,quantidade:1}]}});
  assert.equal(clinic.comandaId,shared.id);assert.equal(order.comandaId,shared.id);
  assert.equal(order.checklistEntrada.usuarioId,usuarioId);assert.equal(order.checklistEntrada.pulgas,false);
  assert.equal(await prisma.comanda.count({where:{organizacaoId:org}}),countBefore);
  const linked=await buscarComandaCentral({organizacaoId:org,usuarioId,id:shared.id});
  assert.equal(linked.itens.length,3);assert.equal(linked.itens.reduce((sum,i)=>sum+Number(i.valorTotal),0),140);
  // Consultório não concede leitura dos lançamentos do CNPJ de estética.
  const clinicArgs={empresaId:co1,organizacaoId:org,usuarioId};
  const clinicScoped=await buscarAtendimento({...clinicArgs,id:clinic.id});
  assert.equal(clinicScoped.comanda.itens.length,2);
  assert.ok(clinicScoped.comanda.itens.every(i=>i.empresaId===co1));
  await assert.rejects(()=>buscarAtendimento({...clinicArgs,empresaId:co2,id:clinic.id}),/ATENDIMENTO_NAO_ENCONTRADO/);
  // Procedimentos não podem contornar a regra de quantidade inteira do PDV.
  await assert.rejects(()=>adicionarProcedimento({...clinicArgs,atendimentoId:clinic.id,dados:{itemCatalogoId:consulta,quantidade:1.5,lancarComanda:true}}),/QUANTIDADE_SERVICO_INTEIRA/);
  assert.equal(await prisma.procedimentoClinico.count({where:{atendimentoId:clinic.id}}),1);
  assert.equal(await prisma.comandaItem.count({where:{comandaId:shared.id,status:"ATIVO"}}),3);

  // Portal clínico real: reserva concorrente, fila no dia agendado, entrada
  // cria comanda + consulta uma única vez e finaliza salvando ficha/novo peso.
  await prisma.servico.create({data:{itemId:consulta,duracaoMinutos:30,permiteAgendamento:true}});
  const account={clienteId:cliente,organizacaoId:org};
  const start=new Date(Date.now()+3*24*3600_000);
  const booking={account,petId:pet.id,itemCatalogoId:consulta,inicio:start.toISOString(),complaint:"Avaliação CI"};
  const attempts=await Promise.allSettled([scheduleClinic(booking),scheduleClinic(booking)]);
  assert.equal(attempts.filter(a=>a.status==="fulfilled").length,1);
  assert.match(attempts.find(a=>a.status==="rejected").reason.message,/HORARIO_INDISPONIVEL/);
  const scheduled=attempts.find(a=>a.status==="fulfilled").value;
  assert.equal(scheduled.comandaId,null);
  const period={inicio:new Date(start.getTime()-60000).toISOString(),fim:new Date(start.getTime()+60000).toISOString()};
  assert.deepEqual((await listarAtendimentos({...clinicArgs,...period,busca:"Avaliação CI"})).map(a=>a.id),[scheduled.id]);
  assert.equal((await resumoClinico({...clinicArgs,...period})).aguardando,1);
  assert.equal((await listarAtendimentos({...clinicArgs,...period,busca:"inexistente"})).length,0);
  await assert.rejects(()=>criarAtendimento({...clinicArgs,dados:{clienteId:cliente,petId:pet.id,itemConsultaId:consulta,agendadoPara:start.toISOString(),lancarComanda:true}}),/HORARIO_INDISPONIVEL/);
  await assert.rejects(()=>finalizarAtendimento({...clinicArgs,id:scheduled.id}),/ATENDIMENTO_NAO_INICIADO/);
  const started=await Promise.all([iniciarAtendimento({...clinicArgs,id:scheduled.id}),iniciarAtendimento({...clinicArgs,id:scheduled.id})]);
  assert.ok(started[0].comandaId);assert.equal(started[0].comandaId,started[1].comandaId);
  criadas.push(started[0].comandaId);
  assert.equal(await prisma.procedimentoClinico.count({where:{atendimentoId:scheduled.id}}),1);
  const clinicLines=await prisma.comandaItem.findMany({where:{comandaId:started[0].comandaId,status:"ATIVO"}});
  assert.equal(clinicLines.length,1);assert.equal(clinicLines[0].empresaId,co1);assert.equal(clinicLines[0].petId,pet.id);assert.equal(Number(clinicLines[0].valorTotal),80);
  await assert.rejects(()=>cancelAppointment({account,type:"CONSULTORIO",id:scheduled.id}),/AGENDAMENTO_NAO_CANCELAVEL/);
  const finished=await finalizarAtendimento({...clinicArgs,id:scheduled.id,dados:{diagnostico:"Diagnóstico de teste",conduta:"Conduta de teste",peso:12.5}});
  const replay=await finalizarAtendimento({...clinicArgs,id:scheduled.id,dados:{peso:13}});
  assert.equal(finished.status,"FINALIZADO");assert.equal(replay.finalizadoEm.getTime(),finished.finalizadoEm.getTime());
  assert.equal(finished.diagnostico,"Diagnóstico de teste");
  assert.equal(await prisma.petPeso.count({where:{petId:pet.id,observacao:`Atendimento ${scheduled.id}`}}),1);
  const cancelled=await scheduleClinic({...booking,inicio:new Date(start.getTime()+60*60000).toISOString()});
  await cancelAppointment({account,type:"CONSULTORIO",id:cancelled.id});
  await assert.rejects(()=>iniciarAtendimento({...clinicArgs,id:cancelled.id}),/ATENDIMENTO_ENCERRADO/);
  await assert.rejects(()=>criarDocumento({...clinicArgs,atendimentoId:cancelled.id,dados:{tipo:"OUTRO",titulo:"Não gravar",conteudo:"CI"}}),/ATENDIMENTO_ENCERRADO/);
  assert.equal(await prisma.comanda.count({where:{id:started[0].comandaId,status:"ABERTA"}}),1);
  assert.equal(await prisma.venda.count({where:{comandaId:started[0].comandaId}}),0);

  assert.equal((await buscarComandaCentral({organizacaoId:org,usuarioId,id:other.id})).itens.length,0);
  await assert.rejects(()=>criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,comandaId:vazia.id,itens:[{itemCatalogoId:banho,quantidade:1}]}}),/COMANDA_VINCULO_INDISPONIVEL/);
  assert(order.agendamentoId);
  await assert.rejects(()=>criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,itens:[{itemCatalogoId:banho,quantidade:1}]}}),/PET_HORARIO_OCUPADO/);
  await prisma.agendamentoBanhoTosa.update({where:{id:order.agendamentoId},data:{status:"CONCLUIDO"}});
  const independent=await criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,itens:[{itemCatalogoId:banho,quantidade:1}]}});
  criadas.push(independent.comandaId);assert.notEqual(independent.comandaId,shared.id);assert.notEqual(independent.comandaId,other.id);
  assert.equal((await converterComandaParaUnificada({...scope,id:shared.id})).id,shared.id);
  await assert.rejects(()=>criarOrdemDireta({...optionsArgs,dados:{checklist,clienteId:cliente,petId:pet.id,comandaId:shared.id,itens:[{itemCatalogoId:banho,quantidade:1}]}}),/COMANDA_VINCULO_INDISPONIVEL/);



 }finally{
  for(const [key,value] of Object.entries(originalFlags)){
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
  // Apenas CNPJ sintético desta fixture; inclui reserva cancelada sem comanda.
  const clinicCommands=await prisma.atendimentoClinico.findMany({where:{empresaId:co1,comandaId:{not:null}},select:{comandaId:true}});
  for(const c of clinicCommands)if(!criadas.includes(c.comandaId))criadas.push(c.comandaId);
  await prisma.atendimentoClinico.deleteMany({where:{empresaId:co1}});
  await prisma.petPeso.deleteMany({where:{petId:{in:petsCi}}});
  // Cleanup exclusively in the disposable CI tenant, never an application deletion path.
  if(criadas.length)await prisma.checklistEntradaBanhoTosa.deleteMany({where:{ordem:{empresaId:co2,comandaId:{in:criadas}}}});
  if(criadas.length)await prisma.ordemServicoBanhoTosa.deleteMany({where:{comandaId:{in:criadas}}});
  await prisma.agendamentoBanhoTosa.deleteMany({where:{empresaId:{in:[co1,co2]}}});
  await prisma.funcionario.deleteMany({where:{organizacaoId:org}});
  await prisma.moduloOrganizacao.deleteMany({where:{organizacaoId:org}});
  if(petsCi.length)await prisma.pet.deleteMany({where:{id:{in:petsCi}}});
  if(especiesCi.length)await prisma.especie.deleteMany({where:{id:{in:especiesCi}}});
  if(criadas.length)await prisma.comandaItem.deleteMany({where:{comandaId:{in:criadas}}});
  if(criadas.length)await prisma.comanda.deleteMany({where:{id:{in:criadas}}});
  await prisma.itemCatalogo.deleteMany({where:{empresaId:{in:[co1,co2]}}});
  await prisma.cliente.deleteMany({where:{organizacaoId:org}});
  await prisma.usuario.deleteMany({where:{id:usuarioId}});
  if(cargos.length)await prisma.cargo.deleteMany({where:{id:{in:cargos}}});
  if(createdPermission)await prisma.permissao.deleteMany({where:{codigo:"pdv.acessar"}});
  await prisma.empresa.deleteMany({where:{id:{in:[co1,co2]}}});
  await prisma.organizacao.deleteMany({where:{id:org}});
 }
});

