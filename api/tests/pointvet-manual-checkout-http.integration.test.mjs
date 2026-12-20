/** Checkout REAL de gestão manual, mas exercitado SOMENTE no PostgreSQL CI.
 * Nenhum pagamento externo, fiscal, balança, hardware ou deploy.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import prisma from "../src/config/prisma.js";
import {consultarReservaFechamento} from "../src/modules/pdv/pdv-unificado.service.js";
import {resumo as resumoFinanceiro,fluxo as fluxoFinanceiro} from "../src/modules/financeiro/financeiro.service.js";
import {fecharCaixa} from "../src/modules/pdv/pdv.service.js";

const CI_URL="postgresql://pointvet_ci:pointvet_ci_only@localhost:5432/pointvet_unified_ci";
test("checkout/estorno manual HTTP: dois CNPJs, 333 g, pagamentos mistos, replay e rollback",async t=>{
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.NODE_ENV!=="test"||
    process.env.POINTVET_UNIFIED_SALES_SANDBOX!=="1"||process.env.DATABASE_URL!==CI_URL)
  throw Error("CHECKOUT_HTTP_SOMENTE_CI_DESCARTAVEL");
 const db=await prisma.$queryRaw`SELECT current_database() AS nome, current_user AS usuario`;
 assert.equal(db[0].nome,"pointvet_unified_ci");
 assert.equal(db[0].usuario,"pointvet_ci");
 const suffix=Date.now().toString(36)+process.pid.toString(36);
 const org="chk-org-"+suffix,store="chk-store-"+suffix,service="chk-service-"+suffix;
 const foreignOrg="chk-other-org-"+suffix,foreignCompany="chk-other-company-"+suffix;
 const seller="chk-user-"+suffix,limited="chk-limited-"+suffix,client="chk-client-"+suffix;
 const attendant="chk-attendant-"+suffix,supervisor="chk-supervisor-"+suffix;
 const productId="chk-prod-"+suffix,itemId="chk-item-"+suffix,serviceId="chk-svc-"+suffix;
 const old={secret:process.env.JWT_ACCESS_SECRET,enabled:process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED,
  allowed:process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS,
  companies:process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS,
  reversalEnabled:process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ENABLED,
  reversalOrgs:process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ORG_IDS,
  reversalCompanies:process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_COMPANY_IDS};
 process.env.JWT_ACCESS_SECRET="checkout-ci-synthetic-only-never-production";
 delete process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED;
 delete process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS;
 delete process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS;
 delete process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ENABLED;
 delete process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ORG_IDS;
 delete process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_COMPANY_IDS;
 t.after(()=>{
  for(const [key,value] of [["JWT_ACCESS_SECRET",old.secret],
   ["POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED",old.enabled],
   ["POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS",old.allowed],
   ["POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS",old.companies],
   ["POINTVET_UNIFIED_MANUAL_REVERSAL_ENABLED",old.reversalEnabled],
   ["POINTVET_UNIFIED_MANUAL_REVERSAL_ORG_IDS",old.reversalOrgs],
   ["POINTVET_UNIFIED_MANUAL_REVERSAL_COMPANY_IDS",old.reversalCompanies]]){
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
 });
 await prisma.organizacao.create({data:{id:org,slug:org,nome:"Checkout manual CI"}});
 await prisma.configuracaoOrganizacao.create({data:{organizacaoId:org,pdvUnificadoHabilitado:true}});
 await prisma.moduloOrganizacao.create({data:{organizacaoId:org,modulo:"PDV",contratado:true,habilitado:true}});
 const plan=await prisma.planoSaaS.create({data:{slug:"chk-plan-"+suffix,nome:"Checkout CI",precoMensal:"0",precoAnual:"0"}});
 await prisma.assinaturaSaaS.create({data:{organizacaoId:org,planoId:plan.id,status:"ATIVA"}});
 await prisma.empresa.createMany({data:[
  {id:store,organizacaoId:org,cnpj:"55"+String(Date.now()).slice(-12),nomeFantasia:"Pet Shop CI",razaoSocial:"Pet Shop CI",tipo:"LOJA_CONSULTORIO"},
  {id:service,organizacaoId:org,cnpj:"44"+String(Date.now()).slice(-12),nomeFantasia:"Estetica CI",razaoSocial:"Estetica CI",tipo:"BANHO_TOSA"}
 ]});
 // Outro tenant deliberadamente vinculado ao mesmo login: a consulta não pode vazar seus CNPJs.
 await prisma.organizacao.create({data:{id:foreignOrg,slug:foreignOrg,nome:"Tenant alheio CI"}});
 await prisma.empresa.create({data:{id:foreignCompany,organizacaoId:foreignOrg,
  cnpj:"66"+String(Date.now()).slice(-12),nomeFantasia:"Loja outro tenant",razaoSocial:"Loja outro tenant",tipo:"LOJA_CONSULTORIO"}});
 await prisma.usuario.createMany({data:[
  {id:seller,nome:"Caixa autorizado CI",email:seller+"@ci.invalid",senhaHash:"inutil"},
  {id:limited,nome:"Caixa limitado CI",email:limited+"@ci.invalid",senhaHash:"inutil"},
  {id:attendant,nome:"Atendente multi-CNPJ CI",email:attendant+"@ci.invalid",senhaHash:"inutil"},
  {id:supervisor,nome:"Supervisor multi-CNPJ CI",email:supervisor+"@ci.invalid",senhaHash:"inutil"}
 ]});
 await prisma.usuarioOrganizacao.createMany({data:[
  {usuarioId:seller,organizacaoId:org,papel:"ADMINISTRADOR"},
  {usuarioId:limited,organizacaoId:org,papel:"MEMBRO"},
  {usuarioId:attendant,organizacaoId:org,papel:"MEMBRO"},
  {usuarioId:supervisor,organizacaoId:org,papel:"MEMBRO"}
 ]});
 const permission=await prisma.permissao.upsert({where:{codigo:"pdv.acessar"},update:{},create:{codigo:"pdv.acessar",nome:"Acessar PDV"}});
 const cancelPermission=await prisma.permissao.upsert({where:{codigo:"pdv.cancelar_venda"},update:{},create:{codigo:"pdv.cancelar_venda",nome:"Cancelar venda"}});
 const roleStore=await prisma.cargo.create({data:{empresaId:store,nome:"Caixa CI",permissoes:{create:[{permissaoId:permission.id},{permissaoId:cancelPermission.id}]}}});
 const roleService=await prisma.cargo.create({data:{empresaId:service,nome:"Caixa Estetica CI",permissoes:{create:[{permissaoId:permission.id}]}}});
 const roleAttendantStore=await prisma.cargo.create({data:{empresaId:store,nome:"Atendente sem estorno CI",permissoes:{create:[{permissaoId:permission.id}]}}});
 await prisma.usuarioEmpresa.createMany({data:[
  {usuarioId:seller,empresaId:store,cargoId:roleStore.id},
  {usuarioId:seller,empresaId:service,cargoId:roleService.id},
  {usuarioId:limited,empresaId:store,cargoId:roleStore.id},
  {usuarioId:attendant,empresaId:store,cargoId:roleAttendantStore.id},
  {usuarioId:attendant,empresaId:service,cargoId:roleService.id},
  {usuarioId:supervisor,empresaId:store,cargoId:roleStore.id},
  {usuarioId:supervisor,empresaId:service,cargoId:roleService.id}
 ]});
 await prisma.usuarioEmpresa.create({data:{usuarioId:attendant,empresaId:foreignCompany}});
 await prisma.cliente.create({data:{id:client,organizacaoId:org,nome:"Tutor CI"}});
 const specie=await prisma.especie.create({data:{organizacaoId:org,nome:"Espécie checkout CI"}});
 const pet=await prisma.pet.create({data:{id:"chk-pet-"+suffix,clienteId:client,especieId:specie.id,nome:"Pet de serviço checkout CI"}});
 await prisma.itemCatalogo.createMany({data:[
  {id:itemId,empresaId:store,nome:"Racao Adulto Granel",tipo:"PRODUTO",precoVenda:"15.00"},
  {id:serviceId,empresaId:service,nome:"Servico Manual",tipo:"SERVICO",precoVenda:"10.00"}
 ]});
 const product=await prisma.produto.create({data:{id:productId,itemId,unidade:"QUILOGRAMA",controlaEstoque:true,controlaLote:true}});
 await prisma.estoqueSaldo.create({data:{produtoId:product.id,quantidade:"1.000"}});
 const lot=await prisma.loteProduto.create({data:{produtoId:product.id,numeroLote:"CI-"+suffix,quantidadeAtual:"1.000"}});
 const cashStore=await prisma.caixa.create({data:{empresaId:store,nome:"Caixa Pet CI"}});
 const cashService=await prisma.caixa.create({data:{empresaId:service,nome:"Caixa Estetica CI"}});
 const sessionStore=await prisma.sessaoCaixa.create({data:{caixaId:cashStore.id,usuarioAberturaId:seller}});
 const sessionService=await prisma.sessaoCaixa.create({data:{caixaId:cashService.id,usuarioAberturaId:seller}});
 const auth=jwt.sign({sub:seller},process.env.JWT_ACCESS_SECRET,{expiresIn:"10m"});
 const limitedAuth=jwt.sign({sub:limited},process.env.JWT_ACCESS_SECRET,{expiresIn:"10m"});
 const attendantAuth=jwt.sign({sub:attendant},process.env.JWT_ACCESS_SECRET,{expiresIn:"10m"});
 const supervisorAuth=jwt.sign({sub:supervisor},process.env.JWT_ACCESS_SECRET,{expiresIn:"10m"});
 const server=await new Promise((resolve,reject)=>{
  const s=app.listen(0,"127.0.0.1",()=>resolve(s));s.once("error",reject);
 });
 t.after(()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve())));
 const base=`http://127.0.0.1:${server.address().port}`;
 const intakeBase={alergico:false,pulgas:false,carrapatos:false,lesao:false,problemaSaude:false,quedaRecente:false,agressivoReativoMedroso:false,emboloNo:false,itemDeixado:false,observacoes:"Entrada CI"};
 async function request(method,path,status,body=null,token=auth,selectedCompany=store){
  const response=await fetch(base+path,{method,redirect:"manual",signal:AbortSignal.timeout(12000),
   headers:{authorization:"Bearer "+token,"x-empresa-id":selectedCompany,accept:"application/json",
    ...(["POST","PATCH","PUT"].includes(method)?{"content-type":"application/json"}:{})},
   ...(["POST","PATCH","PUT"].includes(method)?{body:JSON.stringify(body??{})}:{})});
  const result=await response.json();
  assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(result)}`);
  assert.equal(result.success,status===200||status===201);
  return result;
 }
 // Toda a jornada do caixa usa agora rotas HTTP reais, desde o catálogo.
 const catalog=(await request("GET","/api/pdv-unificado/catalogo?busca=Racao",200)).dados;
 assert(catalog.some(item=>item.id===itemId));
 // M.5.61: perfis MEMBER efetivos em duas empresas, sem papel admin.
 assert.equal((await request("GET","/api/pdv-unificado/catalogo",200,null,attendantAuth)).dados.some(x=>x.id===serviceId),true);
 // M.5.63: a leitura reflete cargos do banco (não JWT/sessão), apenas no tenant corrente.
 const roleEvidence=(await request("GET","/api/pdv-unificado/disponibilidade",200,null,attendantAuth,service)).dados;
 assert.deepEqual(roleEvidence.contextoAcesso,{organizacaoId:org,empresaId:service});
 assert.deepEqual(roleEvidence.perfilAcesso,{papelOrganizacao:"MEMBRO",superAdmin:false});
 assert.deepEqual(roleEvidence.permissoesEmpresas.map(v=>v.id).sort(),[store,service].sort(),
  "A associação ativa a outro tenant nunca aparece na API");
 assert.equal(roleEvidence.permissoesEmpresas.find(v=>v.id===store)?.pdvAcessar,true);
 assert.equal(roleEvidence.permissoesEmpresas.find(v=>v.id===store)?.pdvCancelarVenda,false);
 assert.equal(roleEvidence.permissoesEmpresas.find(v=>v.id===service)?.pdvCancelarVenda,false);
 // Issue #41: pré-flight consulta caixas, ACL e supervisor sem permitir vendas.
 const pilotBefore=(await request("GET","/api/pdv-unificado/prontidao-piloto",200,null,attendantAuth,service)).dados;
 assert.equal(pilotBefore.apenasDiagnostico,true);
 assert.equal(pilotBefore.condicoesTecnicasAtendidas,false);
 assert.equal(pilotBefore.totalEmpresasAtivas,2);
 assert.deepEqual(new Set(pilotBefore.empresas.map(e=>e.id)),new Set([store,service]));
 assert(pilotBefore.empresas.every(e=>e.caixasAbertos===1));
 assert(pilotBefore.pendencias.includes("SUPERVISOR_ESTORNO_AUSENTE"));
 assert(pilotBefore.pendencias.includes("CHECKOUT_MANUAL_DESATIVADO"));
 assert.equal(pilotBefore.empresas.find(e=>e.id===store).supervisorParaEstorno,true);
 assert.equal(pilotBefore.empresas.find(e=>e.id===service).supervisorParaEstorno,false);
 const supervisorBefore=(await request("GET","/api/pdv-unificado/disponibilidade",200,null,supervisorAuth,service)).dados;
 assert.equal(supervisorBefore.permissoesEmpresas.find(v=>v.id===store)?.pdvCancelarVenda,true);
 assert.equal(supervisorBefore.permissoesEmpresas.find(v=>v.id===service)?.pdvCancelarVenda,false);
 const limitedAccess=(await request("GET","/api/pdv-unificado/disponibilidade",200,null,limitedAuth,store)).dados;
 assert.deepEqual(limitedAccess.permissoesEmpresas.map(v=>v.id),[store]);
 const pilotLimited=(await request("GET","/api/pdv-unificado/prontidao-piloto",200,null,limitedAuth,store)).dados;
 assert.equal(pilotLimited.empresasAcessiveis,1);
 assert.deepEqual(pilotLimited.empresas.map(e=>e.id),[store]);
 assert(pilotLimited.pendencias.includes("ACESSO_INCOMPLETO_AOS_CNPJS"));
 await request("GET","/api/pdv-unificado/prontidao-piloto",403,null,limitedAuth,service);
 await request("GET","/api/pdv-unificado/disponibilidade",403,null,limitedAuth,service);
 await request("GET","/api/pdv-unificado/rascunhos-concluidos",403,null,attendantAuth);
 const items=[{empresaId:store,itemCatalogoId:itemId,quantidade:0.333},
  {empresaId:service,itemCatalogoId:serviceId,quantidade:1,petId:pet.id}];
 const draft=(await request("POST","/api/pdv-unificado/rascunhos",201,
  {clienteId:client,itens:items})).dados;
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-estornados",200)).dados.length,0,
  "Histórico de estornos não depende da liberação do checkout manual");
 assert.equal(Number(draft.total),15);
 const draftUrl=`/api/pdv-unificado/rascunhos/${draft.id}`;
 const preclose=(await request("GET",`${draftUrl}/pre-fechamento?versao=1`,200)).dados;
 assert.equal(preclose.pendencias.length,0);
 const closingPlan=(await request("GET",`${draftUrl}/plano-fechamento?versao=1`,200)).dados;
 assert.equal(closingPlan.operacoes.length,2);
 assert.equal((await request("GET",`${draftUrl}/plano-fechamento?versao=1`,200,null,attendantAuth)).dados.operacoes.length,2);
 const reserve=(await request("POST",`${draftUrl}/reservar`,201,{versao:1})).dados;
 assert.equal(reserve.operacoes.length,2);
 const sessions=(await request("GET",`${draftUrl}/caixas-disponiveis?versao=1`,200)).dados;
 assert(sessions.some(s=>s.sessaoCaixaId===sessionStore.id));
 assert(sessions.some(s=>s.sessaoCaixaId===sessionService.id));
 const allocation={versao:1,alocacoes:[
  {empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[
   {forma:"DINHEIRO",valorCentavos:300},{forma:"PIX",valorCentavos:200}]},
  {empresaId:service,sessaoCaixaId:sessionService.id,pagamentos:[
   {forma:"TRANSFERENCIA",valorCentavos:1000}]}
 ]};
 const conference=(await request("POST",`${draftUrl}/conferencia-alocacao`,200,allocation)).dados;
 assert.equal(conference.preConferenciaAprovada,true);
 const prepared=(await request("POST",`${draftUrl}/preparacao-execucao`,201,allocation)).dados;
 assert.equal(prepared.operacoes.length,2);
 const frozen=(await request("GET",`${draftUrl}/preparacao-execucao?versao=1`,200)).dados;
 assert.equal(frozen.id,prepared.id);
 assert.equal(frozen.status,"PREPARADA");
 const endpoint=`/api/pdv-unificado/rascunhos/${draft.id}/fechar-manual`;
 const body={versao:1,alocacoes:[
  {empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[
   {forma:"DINHEIRO",valorCentavos:300,confirmadoPeloAtendente:true,referencia:"Caixa conferido"},
   {forma:"PIX",valorCentavos:200,confirmadoPeloAtendente:true,referencia:"PIX externo"}]},
  {empresaId:service,sessaoCaixaId:sessionService.id,pagamentos:[
   {forma:"TRANSFERENCIA",valorCentavos:1000,confirmadoPeloAtendente:true}]}
 ]};
 const before={sales:await prisma.venda.count(),pay:await prisma.pagamento.count(),
  fiscal:await prisma.documentoFiscal.count(),stock:await prisma.movimentacaoEstoque.count(),
  reversals:await prisma.estornoFechamentoManualUnificado.count()};
 await request("POST",endpoint,401,body,"");
 await request("POST",endpoint,403,body);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="1";
 await request("POST",endpoint,403,body);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS="outra-organizacao";
 await request("POST",endpoint,403,body);
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200)).dados.checkoutUnificadoDisponivel,false);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS=org;
 await request("POST",endpoint,403,body);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS=store;
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200)).dados.checkoutUnificadoDisponivel,true);
 await request("POST",endpoint,403,body);
 await request("POST",endpoint,403,body,attendantAuth); // Segundo CNPJ ainda fora da allowlist.
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS=store+","+service;
 const pilotWithFlags=(await request("GET","/api/pdv-unificado/prontidao-piloto",200,null,auth,store)).dados;
 assert.equal(pilotWithFlags.empresas.every(e=>e.checkoutHabilitado),true,
  "O diagnostico reflete as duas allowlists, sem executar cobranca");
 assert.equal(pilotWithFlags.pendencias.includes("CHECKOUT_MANUAL_DESATIVADO"),false);
 await request("POST",endpoint,403,body,limitedAuth);
 const availability=(await request("GET","/api/pdv-unificado/disponibilidade",200)).dados;
 assert.equal(availability.modoEfetivo,"UNIFICADO_MANUAL");
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200,null,attendantAuth)).dados.checkoutUnificadoDisponivel,true);
 await request("POST",endpoint,403,body,limitedAuth);
 await request("POST",endpoint,400,{...body,alocacoes:[{...body.alocacoes[0],pagamentos:[
  {...body.alocacoes[0].pagamentos[0],confirmadoPeloAtendente:false},body.alocacoes[0].pagamentos[1]
 ]},body.alocacoes[1]]});
 assert.equal(await prisma.venda.count(),before.sales);
 const committed=await request("POST",endpoint,201,body,attendantAuth);
 assert.equal(committed.dados.vendas.length,2);
 assert.equal(committed.dados.pagamentosCriados,3);
 assert.ok((await prisma.venda.findMany({where:{id:{in:committed.dados.vendas.map(v=>v.vendaId)}}})).every(v=>v.usuarioId===attendant),
  "Atendente MEMBRO deve constar nas duas vendas como operador");
 await request("GET","/api/pdv-unificado/rascunhos-concluidos",403,null,attendantAuth);
 const completedDrafts=(await request("GET","/api/pdv-unificado/rascunhos-concluidos",200)).dados;
 assert.equal(completedDrafts.find(comanda=>comanda.id===draft.id)?.status,"FECHADA",
  "Uma venda concluída deve continuar acessível para o estorno integral pela interface");
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-estornados",200)).dados.length,0,
  "Venda FECHADA nunca pode aparecer como já estornada");
 assert.equal(committed.dados.emissaoFiscal,false);
 assert.equal(await prisma.pagamento.count(),before.pay+3);
 assert.equal(await prisma.venda.count(),before.sales+2);
 assert.equal(await prisma.documentoFiscal.count(),before.fiscal);
 assert.equal(await prisma.movimentacaoEstoque.count(),before.stock+1);
 const resumed=(await request("GET",`${draftUrl}/reserva?versao=1`,200)).dados;
 assert(resumed.operacoes.every(op=>op.status==="CONCLUIDA"&&op.vendaId));
 const resumedPreparation=(await request("GET",`${draftUrl}/preparacao-execucao?versao=1`,200)).dados;
 assert.equal(resumedPreparation.fingerprint,prepared.fingerprint);
 assert.equal(await prisma.pagamento.count(),before.pay+3,"Reabrir a venda não pode cobrar de novo");
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),0.667);
 assert.equal(Number((await prisma.loteProduto.findUnique({where:{id:lot.id}})).quantidadeAtual),0.667);
 const ownSale=committed.dados.vendas.find(v=>v.empresaId===store);
 await request("POST",`/api/pdv/vendas/${ownSale.vendaId}/cancelar`,409,{
  motivo:"A comanda multiempresa exige estorno integral"
 });
 const replay=await request("POST",endpoint,200,body);
 assert.equal(replay.dados.reutilizada,true);
 assert.equal(replay.dados.estoqueMovimentado,false);
 await request("POST",endpoint,409,{...body,alocacoes:[{...body.alocacoes[0],pagamentos:[
  {...body.alocacoes[0].pagamentos[0],referencia:"Diferente"},body.alocacoes[0].pagamentos[1]
 ]},body.alocacoes[1]]});
 assert.equal(await prisma.pagamento.count(),before.pay+3);
 assert.equal(await prisma.documentoFiscal.count(),before.fiscal);
 // Uma segunda comanda maior que o saldo falha na baixa e desfaz registro e vendas.
 const shortageDraft=(await request("POST","/api/pdv-unificado/rascunhos",201,{
  clienteId:client,itens:[{empresaId:store,itemCatalogoId:itemId,quantidade:0.900}]
 })).dados;
 const shortageUrl=`/api/pdv-unificado/rascunhos/${shortageDraft.id}`;
 await request("POST",`${shortageUrl}/reservar`,201,{versao:1});
 await request("POST",`${shortageUrl}/preparacao-execucao`,201,{versao:1,alocacoes:[{
  empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[{forma:"PIX",valorCentavos:1350}]
 }]});
 const shortageReserve=await prisma.reservaFechamentoUnificado.findUnique({
  where:{comandaId_versaoRascunho:{comandaId:shortageDraft.id,versaoRascunho:1}}
 });
 await request("POST",`/api/pdv-unificado/rascunhos/${shortageDraft.id}/fechar-manual`,409,{
  versao:1,alocacoes:[{empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[
   {forma:"PIX",valorCentavos:1350,confirmadoPeloAtendente:true}]}]
 });
 assert.equal(await prisma.registroRecebimentoManualUnificado.count({where:{reservaId:shortageReserve.id}}),0);
 assert.equal(await prisma.venda.count(),before.sales+2);
 assert.equal(await prisma.pagamento.count(),before.pay+3);
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),0.667);
 // Estorno integral autenticado: permissão para cancelar em TODOS os CNPJs.
 // M.5.56 permite um gate independente de contingência SEM habilitar vendas.
 const reverseUrl=`/api/pdv-unificado/rascunhos/${draft.id}/estornar-manual`;
 const reversal={versao:1,motivo:"Devolução externa integral conferida pelo atendente",
  referenciaExterna:"ACERTO-MANUAL-CI",confirmouDevolucaoExterna:true};
 await request("POST",reverseUrl,401,reversal,"");
 await request("POST",reverseUrl,403,reversal,limitedAuth);
 await request("POST",reverseUrl,403,reversal,attendantAuth);
 await request("POST",reverseUrl,403,reversal,supervisorAuth);
 await request("POST",reverseUrl,400,{...reversal,confirmouDevolucaoExterna:false});
 await request("POST",reverseUrl,403,reversal);
 // O operador está autorizado na loja, mas falta autorização na estética.
 assert.equal(await prisma.estornoFechamentoManualUnificado.count(),before.reversals);
 await prisma.cargoPermissao.create({data:{cargoId:roleService.id,permissaoId:cancelPermission.id}});
 const supervisorAfter=(await request("GET","/api/pdv-unificado/disponibilidade",200,null,supervisorAuth,store)).dados;
 assert.equal(supervisorAfter.permissoesEmpresas.find(v=>v.id===service)?.pdvCancelarVenda,true,
  "Mudança no cargo deve aparecer na mesma sessão autenticada, sem relogin");
 const pilotAfterSupervisor=(await request("GET","/api/pdv-unificado/prontidao-piloto",200,null,supervisorAuth,store)).dados;
 assert.equal(pilotAfterSupervisor.empresas.every(e=>e.supervisorParaEstorno),true,
  "Mudança de cargo deve atualizar o diagnóstico sem relogin");
 assert.equal(pilotAfterSupervisor.pendencias.includes("SUPERVISOR_ESTORNO_AUSENTE"),false);
 const attendantAfter=(await request("GET","/api/pdv-unificado/disponibilidade",200,null,attendantAuth,store)).dados;
 assert.equal(attendantAfter.permissoesEmpresas.find(v=>v.id===store)?.pdvCancelarVenda,false,
  "Ganho de autorização no outro CNPJ não amplia permissões da Loja");
 // Só o supervisor tem pdv.cancelar_venda também na Loja; atendente continua restrito.
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="0";
 await request("POST",reverseUrl,403,reversal);
 await request("GET","/api/pdv-unificado/rascunhos-concluidos",403);
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200)).dados.modoEfetivo,"INDIVIDUAL");
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),0.667);
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ENABLED="1";
 await request("POST",reverseUrl,403,reversal);
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ORG_IDS=org;
 await request("POST",reverseUrl,403,reversal);
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_COMPANY_IDS=store;
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200)).dados.estornoUnificadoDisponivel,true);
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-concluidos",200)).dados.some(x=>x.id===draft.id),true);
 await request("POST",reverseUrl,403,reversal); // Outro CNPJ sem allowlist de contingência.
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_COMPANY_IDS=store+","+service;
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200)).dados.checkoutUnificadoDisponivel,false);
 await request("POST",endpoint,403,body); // Contingência não reabre venda.
 await request("POST",reverseUrl,403,reversal,limitedAuth);
 const reversed=await request("POST",reverseUrl,201,reversal,supervisorAuth);
 assert.equal(reversed.dados.reutilizada,false);
 assert.equal(reversed.dados.apenasAmbienteIsolado,false);
 assert.equal(reversed.dados.houveRefundPorAPI,false);
 assert.equal(reversed.dados.houveFiscal,false);
 assert.equal(reversed.dados.snapshot.devolucaoExternaDeclarada,true);
 assert.equal((await prisma.comanda.findUnique({where:{id:draft.id}})).status,"CANCELADA");
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-concluidos",200)).dados.some(comanda=>comanda.id===draft.id),false);
 const history=(await request("GET","/api/pdv-unificado/rascunhos-estornados",200)).dados;
 assert.equal(history.length,1);
 assert.equal(history[0].id,reversed.dados.id);
 assert.equal(history[0].comanda.numero,(await prisma.comanda.findUnique({where:{id:draft.id}})).numero);
 assert.equal(history[0].comanda.status,"CANCELADA");
 assert.equal(history[0].total,15);
 assert.deepEqual(history[0].empresas.map(empresa=>empresa.total).sort((a,b)=>a-b),[5,10]);
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-estornados",200,null,limitedAuth)).dados.length,0,
  "Um usuário sem acesso ao segundo CNPJ não pode ler o estorno multiempresa");
 const opStatuses=await prisma.reservaOperacaoUnificada.findMany({where:{reserva:{comandaId:draft.id}}});
 assert.equal(opStatuses.length,2);
 assert.ok(opStatuses.every(op=>op.status==="ESTORNADA"));
 const sales=await prisma.venda.findMany({where:{id:{in:committed.dados.vendas.map(v=>v.vendaId)}}});
 assert.ok(sales.every(v=>v.status==="ESTORNADA"));
 const payments=await prisma.pagamento.findMany({where:{vendaId:{in:sales.map(v=>v.id)}}});
 assert.equal(payments.length,3);
 assert.ok(payments.every(p=>p.status==="ESTORNADO"));
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),1);
 assert.equal(Number((await prisma.loteProduto.findUnique({where:{id:lot.id}})).quantidadeAtual),1);
 const reverseMovements=await prisma.movimentacaoEstoque.findMany({where:{origemTipo:"ESTORNO_MANUAL_UNIFICADO",origemId:reversed.dados.id}});
 assert.equal(reverseMovements.length,1);
 assert.equal(Number(reverseMovements[0].quantidade),0.333);
 assert.equal(reverseMovements[0].loteId,lot.id);
 assert.equal(await prisma.documentoFiscal.count(),before.fiscal);
 const reversedReplay=await request("POST",reverseUrl,200,reversal,supervisorAuth);
 assert.equal(reversedReplay.dados.id,reversed.dados.id);
 assert.equal(reversedReplay.dados.reutilizada,true);
 await request("POST",reverseUrl,409,{...reversal,motivo:"Um motivo diferente de estorno integral"},supervisorAuth);
 await request("POST",endpoint,403,body);
 assert.equal(await prisma.estornoFechamentoManualUnificado.count(),before.reversals+1);
 assert.equal(await prisma.movimentacaoEstoque.count(),before.stock+2);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="0";
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-estornados",200)).dados[0].id,reversed.dados.id,
  "A auditoria read-only deve continuar disponível com kill switch OFF");
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ENABLED="0";
 assert.equal((await request("GET","/api/pdv-unificado/disponibilidade",200)).dados.estornoUnificadoDisponivel,false);
 await request("GET","/api/pdv-unificado/rascunhos-concluidos",403);
 await request("POST",reverseUrl,403,reversal);
 // M.5.64 — revogação real: o mesmo JWT não pode conservar privilégios de
 // cargo desativado ou vínculo removido em um dos CNPJs.
 const roleEndpoint="/api/pdv-unificado/disponibilidade";
 const selectedResvCtx={organizacaoId:org,usuarioId:attendant,empresaId:store,id:draft.id,versao:1};
 await prisma.cargo.update({where:{id:roleAttendantStore.id},data:{ativo:false}});
 await request("GET",roleEndpoint,403,null,attendantAuth,store);
 // M.5.65: simula revogação APÓS o middleware e ANTES da operação.
 // Mesmo com a empresa selecionada, o serviço deve negar dentro da transação.
 await prisma.$transaction(async tx=>{
  await assert.rejects(()=>consultarReservaFechamento(selectedResvCtx,tx),/EMPRESA_SEM_ACESSO/);
 });
 const offRole=(await request("GET",roleEndpoint,200,null,attendantAuth,service)).dados;
 assert.equal(offRole.permissoesEmpresas.find(v=>v.id===store)?.pdvAcessar,false);
 assert.equal(offRole.permissoesEmpresas.find(v=>v.id===store)?.pdvCancelarVenda,false);
 assert.equal(offRole.permissoesEmpresas.find(v=>v.id===service)?.pdvAcessar,true);
 await prisma.cargo.update({where:{id:roleAttendantStore.id},data:{ativo:true}});
 assert.equal((await consultarReservaFechamento(selectedResvCtx)).comandaId,draft.id,
  "O serviço volta a reconhecer o CNPJ selecionado depois da reativação");
 assert.equal((await request("GET",roleEndpoint,200,null,attendantAuth,store)).dados
  .permissoesEmpresas.find(v=>v.id===store)?.pdvAcessar,true);
 await prisma.usuarioEmpresa.update({
  where:{usuarioId_empresaId:{usuarioId:attendant,empresaId:service}},data:{ativo:false}
 });
 await request("GET",roleEndpoint,403,null,attendantAuth,service);
 await prisma.$transaction(async tx=>{
  await assert.rejects(()=>consultarReservaFechamento(selectedResvCtx,tx),/EMPRESA_SEM_ACESSO/);
 });
 const withoutService=(await request("GET",roleEndpoint,200,null,attendantAuth,store)).dados;
 assert.deepEqual(withoutService.permissoesEmpresas.map(v=>v.id),[store],
  "Um vínculo inativo desaparece da listagem mesmo quando o JWT permanece válido");
 await prisma.usuarioEmpresa.update({
  where:{usuarioId_empresaId:{usuarioId:attendant,empresaId:service}},data:{ativo:true}
 });
 assert.equal((await request("GET",roleEndpoint,200,null,attendantAuth,service)).dados
  .permissoesEmpresas.length,2);
 // Remover uma permissão também afeta imediatamente supervisor e atendente,
 // mas não retira pdv.acessar nem concede privilégios no outro CNPJ.
 await prisma.cargoPermissao.delete({
  where:{cargoId_permissaoId:{cargoId:roleService.id,permissaoId:cancelPermission.id}}
 });
 const afterRemove=(await request("GET",roleEndpoint,200,null,supervisorAuth,service)).dados;
 assert.equal(afterRemove.permissoesEmpresas.find(v=>v.id===service)?.pdvCancelarVenda,false);
 assert.equal(afterRemove.permissoesEmpresas.find(v=>v.id===store)?.pdvCancelarVenda,true);
 assert.equal(afterRemove.permissoesEmpresas.find(v=>v.id===service)?.pdvAcessar,true);
 await prisma.cargoPermissao.create({data:{cargoId:roleService.id,permissaoId:cancelPermission.id}});
 assert.equal((await request("GET",roleEndpoint,200,null,supervisorAuth,service)).dados
  .permissoesEmpresas.find(v=>v.id===service)?.pdvCancelarVenda,true);


 // S0 / Issue #39: o balcão opera sobre COMANDA tradicional, não apenas um
 // rascunho já criado no modo unificado. Testar por HTTP até a venda e estorno.
 // Toda a jornada usa dados fictícios no CI, sem tráfego Railway/produção.
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="0";
 await request("GET","/api/pdv-unificado/disponibilidade",200);
 const legacy=(await request("POST","/api/pdv/comandas",201,{clienteId:client})).comanda;
 const legacyUrl=`/api/pdv/comandas/${legacy.id}`;
 const oldProduct=(await request("POST",legacyUrl+"/itens",201,{
  itemCatalogoId:itemId,quantidade:0.100,desconto:0
 })).item;
 const oldService=(await request("POST",legacyUrl+"/itens",201,{
  itemCatalogoId:serviceId,petId:pet.id,quantidade:1,desconto:0
 })).item;
 const removed=(await request("POST",legacyUrl+"/itens",201,{
  itemCatalogoId:itemId,quantidade:0.050,desconto:0
 })).item;
 assert.equal(oldProduct.empresaId,store);
 assert.equal(oldService.empresaId,service);
 await request("DELETE",legacyUrl+"/itens/"+removed.id,200);
 const shared=(await request("GET","/api/pdv/comandas/central/"+legacy.id,200)).comanda;
 assert.equal(shared.itens.length,2,"Cancelado nao pode aparecer na comanda compartilhada");
 assert.deepEqual(new Set(shared.itens.map(i=>i.empresaId)),new Set([store,service]));
 assert.equal((await prisma.comandaItem.findUnique({where:{id:removed.id}})).status,"CANCELADO",
  "Cancelamento fica no banco para auditoria, sem afetar o total");
 await request("POST",legacyUrl+"/continuar-unificado",403);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="1";
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS=org;
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS=store+","+service;
 const converted=(await request("POST",legacyUrl+"/continuar-unificado",200)).dados;
 assert.equal(converted.id,legacy.id,"Converter nunca duplica comanda");
 const convertedUrl=`/api/pdv-unificado/rascunhos/${legacy.id}`;
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos",200)).dados
  .some(c=>c.id===legacy.id&&c.itens.length===2),true);
 assert.equal((await request("GET",convertedUrl+"/pre-fechamento?versao="+converted.versao,200))
  .dados.pendencias.length,0);
 const v=converted.versao;
 const reservada=(await request("POST",convertedUrl+"/reservar",201,{versao:v})).dados;
 assert.equal(reservada.operacoes.length,2);
 const alocacaoTradicional={versao:v,alocacoes:[
  {empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[{forma:"PIX",valorCentavos:150}]},
  {empresaId:service,sessaoCaixaId:sessionService.id,pagamentos:[{forma:"DINHEIRO",valorCentavos:1000}]}
 ]};
 assert.equal((await request("POST",convertedUrl+"/conferencia-alocacao",200,alocacaoTradicional))
  .dados.preConferenciaAprovada,true);
 await request("POST",convertedUrl+"/preparacao-execucao",201,alocacaoTradicional);
 const declaracaoTradicional={versao:v,alocacoes:[
  {empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[
   {forma:"PIX",valorCentavos:150,confirmadoPeloAtendente:true,referencia:"PIX fora do sistema"}]},
  {empresaId:service,sessaoCaixaId:sessionService.id,pagamentos:[
   {forma:"DINHEIRO",valorCentavos:1000,confirmadoPeloAtendente:true,referencia:"Dinheiro em caixa"}]}
 ]};
 const sell=(await request("POST",convertedUrl+"/fechar-manual",201,declaracaoTradicional)).dados;
 assert.equal(sell.vendas.length,2,"Uma venda por CNPJ");
 assert.deepEqual(new Set(sell.vendas.map(x=>x.empresaId)),new Set([store,service]));
 assert.equal((await request("POST",convertedUrl+"/fechar-manual",200,declaracaoTradicional)).dados.reutilizada,true,
  "Replay nao deve duplicar venda nem estoque");
 assert.equal(await prisma.venda.count({where:{comandaId:legacy.id}}),2);
 assert.equal(await prisma.pagamento.count({where:{venda:{comandaId:legacy.id}}}),2);
 assert.equal((await prisma.comanda.findUnique({where:{id:legacy.id}})).status,"FECHADA");
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),0.900);
 const returned=(await request("POST",convertedUrl+"/estornar-manual",201,{
  versao:v,motivo:"Cancelamento de venda conjunta de teste da comanda tradicional",
  referenciaExterna:"LEGADO_CI_"+suffix,confirmouDevolucaoExterna:true
 },supervisorAuth)).dados;
 assert.equal(returned.reutilizada,false);
 assert.equal((await prisma.comanda.findUnique({where:{id:legacy.id}})).status,"CANCELADA");
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),1,
  "Estorno conjunto deve restaurar estoque do produto no CNPJ da loja");
 assert.equal(await prisma.venda.count({where:{comandaId:legacy.id,status:"ESTORNADA"}}),2);
 assert.equal(await prisma.pagamento.count({where:{venda:{comandaId:legacy.id},status:"ESTORNADO"}}),2);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="0";
 // Confirma que a auditoria permanece visível mesmo com novas vendas OFF.
 assert.equal((await request("GET","/api/pdv-unificado/rascunhos-estornados",200)).dados
  .some(x=>x.comanda?.id===legacy.id),true);

 // Issue #42: real HTTP clinic + grooming + PDV visit; never use production.
 await prisma.moduloOrganizacao.createMany({data:["CONSULTORIO","BANHO_TOSA"].map(modulo=>({organizacaoId:org,modulo,contratado:true,habilitado:true})),skipDuplicates:true});
 for(const [codigo,cargoId] of [["consultorio.prontuario",roleStore.id],["banho_tosa.gerenciar",roleService.id],["agenda.gerenciar",roleService.id]]){
  const perm=await prisma.permissao.upsert({where:{codigo},update:{},create:{codigo,nome:codigo}});
  await prisma.cargoPermissao.createMany({data:[{cargoId,permissaoId:perm.id}],skipDuplicates:true});
 }
 const clinicItem="chk-clinic-"+suffix;
 await prisma.itemCatalogo.create({data:{id:clinicItem,empresaId:store,nome:"Consulta CI",tipo:"SERVICO",precoVenda:"80.00"}});
 const visit=(await request("POST","/api/pdv/comandas",201,{clienteId:client})).comanda;
 const otherVisit=(await request("POST","/api/pdv/comandas",201,{clienteId:client})).comanda;
 const anonymous=(await request("POST","/api/pdv/comandas",201,{})).comanda;
 const selectorUrl="/api/pdv/comandas/central/vinculaveis?clienteId="+client;
 const selectable=(await request("GET",selectorUrl,200,null,auth,service)).dados;
 assert(selectable.some(x=>x.id===visit.id)&&selectable.some(x=>x.id===otherVisit.id));
 assert(!selectable.some(x=>x.id===anonymous.id||x.id===legacy.id));
 assert.deepEqual((await request("GET","/api/pdv/comandas/central/vinculaveis?clienteId=outside",200)).dados,[]);
 await request("GET","/api/pdv/comandas/central/vinculaveis",400);
 const otherClient=await prisma.cliente.create({data:{organizacaoId:org,nome:"Outro tutor CI"}});
 const wrongVisit=(await request("POST","/api/pdv/comandas",201,{clienteId:otherClient.id})).comanda;
 const attendanceBody={clienteId:client,petId:pet.id,comandaId:visit.id,itemConsultaId:clinicItem,lancarComanda:true};
 await request("POST","/api/consultorio/atendimentos",403,{...attendanceBody,comandaId:wrongVisit.id});
 const foreignVisit=await prisma.comanda.create({data:{organizacaoId:foreignOrg,empresaOrigemId:foreignCompany}});
 await request("POST","/api/consultorio/atendimentos",403,{...attendanceBody,comandaId:foreignVisit.id});
 await prisma.configuracaoOrganizacao.update({where:{organizacaoId:org},data:{pdvUnificadoHabilitado:false}});
 assert(!(await request("GET",selectorUrl,200,null,auth,service)).dados.some(x=>x.id===visit.id));
 await request("POST","/api/banho-tosa/ordens",403,{checklist:intakeBase,clienteId:client,petId:pet.id,comandaId:visit.id,itens:[{itemCatalogoId:serviceId,quantidade:1}]},auth,service);
 await prisma.configuracaoOrganizacao.update({where:{organizacaoId:org},data:{pdvUnificadoHabilitado:true}});
 const clinic=(await request("POST","/api/consultorio/atendimentos",201,attendanceBody)).atendimento;
 assert.equal(clinic.comandaId,visit.id);
 await request("POST","/api/banho-tosa/agenda",409,{clienteId:client,petId:pet.id,inicio:new Date().toISOString(),itens:[{itemCatalogoId:serviceId,quantidade:1}]},auth,service);
 const employee=await prisma.funcionario.create({data:{organizacaoId:org,nome:"Profissional CI",empresas:{create:{empresaId:service,ativo:true}}}});
 await prisma.moduloOrganizacao.update({where:{organizacaoId_modulo:{organizacaoId:org,modulo:"BANHO_TOSA"}},data:{configuracao:{capacidadeAgendaPorEmpresa:{[service]:{banheiras:1,mesas:1,equipe:[{id:employee.id,habilidades:["BANHO","TOSA"]}],servicos:[{id:serviceId,recursos:["BANHO"]}]}}}}});
 const agenda=(await request("POST","/api/banho-tosa/agenda",201,{clienteId:client,petId:pet.id,inicio:new Date(Date.now()-7200000).toISOString(),itens:[{itemCatalogoId:serviceId,quantidade:1}]},auth,service)).agendamento;
 assert(agenda.ordem?.id&&agenda.ordem.comandaId);
 const scheduledCommand=(await request("GET","/api/pdv/comandas/central/"+agenda.ordem.comandaId,200,null,auth,service)).comanda;
 assert.equal(scheduledCommand.status,"ABERTA");assert.equal(scheduledCommand.ordensBanhoTosa[0].pet.id,pet.id);assert.equal(scheduledCommand.itens.length,0);
 await request("PATCH","/api/banho-tosa/ordens/"+agenda.ordem.id+"/status",409,{status:"EM_BANHO"},auth,service);
 const checkinPath="/api/banho-tosa/agenda/"+agenda.id+"/checkin";
 const checkinBody={checklist:{...intakeBase,alergico:true,alergiaDescricao:"Alergia CI"},comandaId:visit.id,itens:[{itemCatalogoId:serviceId,quantidade:1}]};
 // Missing, incomplete, or stringified answers cannot mutate agenda/OS/comanda.
 await request("POST",checkinPath,400,{},auth,service);
 await request("POST",checkinPath,400,{checklist:{...intakeBase,lesao:true}},auth,service);
 await request("POST",checkinPath,400,{checklist:{...intakeBase,pulgas:"false"}},auth,service);
 const beforeInvalidDirect=await prisma.ordemServicoBanhoTosa.count({where:{empresaId:service}});
 await request("POST","/api/banho-tosa/ordens",400,{clienteId:client,petId:pet.id,itens:[{itemCatalogoId:serviceId,quantidade:1}]},auth,service);
 assert.equal(await prisma.ordemServicoBanhoTosa.count({where:{empresaId:service}}),beforeInvalidDirect);
 assert.equal(await prisma.checklistEntradaBanhoTosa.findUnique({where:{ordemId:agenda.ordem.id}}),null);
 // Two simultaneous HTTP attempts must produce one OS, one item, one conflict.
 const concurrent=await Promise.all([1,2].map(()=>fetch(base+checkinPath,{method:"POST",headers:{authorization:"Bearer "+auth,"x-empresa-id":service,"content-type":"application/json"},body:JSON.stringify(checkinBody),signal:AbortSignal.timeout(12000)}).then(async r=>({status:r.status,body:await r.json()}))));
 assert.deepEqual(concurrent.map(x=>x.status).sort(),[201,409],JSON.stringify(concurrent));
 const os=concurrent.find(x=>x.status===201).body.ordem;
 assert.equal(os.id,agenda.ordem.id);assert.equal(os.comandaId,visit.id);
 assert.equal(os.checklistEntrada.alergico,true);assert.equal(os.checklistEntrada.alergiaDescricao,"Alergia CI");assert.equal(os.checklistEntrada.usuarioId,seller);assert.equal(os.checklistEntrada.versao,1);
 assert.equal((await prisma.comanda.findUnique({where:{id:agenda.ordem.comandaId}})).status,"CANCELADA");
 assert.equal(await prisma.ordemServicoBanhoTosa.count({where:{agendamentoId:agenda.id}}),1);
 await request("POST","/api/pdv/comandas/"+visit.id+"/itens",201,{itemCatalogoId:itemId,quantidade:0.100,desconto:0});
 const detailVisit=(await request("GET","/api/pdv/comandas/central/"+visit.id,200)).comanda;
 assert.equal(detailVisit.itens.length,3);
 assert.equal(detailVisit.itens.reduce((sum,i)=>sum+Math.round(Number(i.valorTotal)*100),0),9150);
 assert.equal((await request("GET","/api/pdv/comandas/central/"+otherVisit.id,200)).comanda.itens.length,0);
 // Post-check-in cancellation: an exclusive command and its service must
 // disappear from the active workflow together, but keep the historical links.
 const cancelBody={clienteId:client,petId:pet.id,inicio:new Date(Date.now()+7*86400000).toISOString(),itens:[{itemCatalogoId:serviceId,quantidade:1}]};
 const desist=(await request("POST","/api/banho-tosa/agenda",201,cancelBody,auth,service)).agendamento;
 const desistOrder=(await request("POST","/api/banho-tosa/agenda/"+desist.id+"/checkin",201,{checklist:{...intakeBase,pulgas:true,observacoes:"Desistência CI"}},auth,service)).ordem;
 const desistPath="/api/banho-tosa/ordens/"+desistOrder.id+"/status";
 assert.equal(desistOrder.comandaId,desist.ordem.comandaId);
 assert.equal(await prisma.comandaItem.count({where:{comandaId:desistOrder.comandaId,status:"ATIVO"}}),1);
 await prisma.agendamentoBanhoTosa.update({where:{id:desist.id},data:{pagamentoConfirmadoEm:new Date()}});
 await request("PATCH",desistPath,409,{status:"CANCELADO",motivoCancelamento:"Cliente desistiu após check-in"},auth,service);
 assert.equal((await prisma.ordemServicoBanhoTosa.findUnique({where:{id:desistOrder.id}})).status,"AGUARDANDO");
 assert.equal(await prisma.comandaItem.count({where:{comandaId:desistOrder.comandaId,status:"ATIVO"}}),1);
 await prisma.agendamentoBanhoTosa.update({where:{id:desist.id},data:{pagamentoConfirmadoEm:null}});
 await request("PATCH",desistPath,400,{status:"CANCELADO",motivoCancelamento:"x"},auth,service);
 const cancellations=await Promise.all([1,2].map(()=>request("PATCH",desistPath,200,{status:"CANCELADO",motivoCancelamento:"Cliente desistiu após check-in"},auth,service)));
 assert(cancellations.every(r=>r.ordem.status==="CANCELADO"&&r.ordem.comanda.status==="CANCELADA"));
 assert.equal((await prisma.agendamentoBanhoTosa.findUnique({where:{id:desist.id}})).status,"CANCELADO");
 assert.equal(await prisma.comandaItem.count({where:{comandaId:desistOrder.comandaId,status:"ATIVO"}}),0);
 assert.equal(await prisma.venda.count({where:{comandaId:desistOrder.comandaId}}),0);
 const sharedBooking=(await request("POST","/api/banho-tosa/agenda",201,cancelBody,auth,service)).agendamento;
 const sharedOrder=(await request("POST","/api/banho-tosa/agenda/"+sharedBooking.id+"/checkin",201,{checklist:intakeBase,comandaId:visit.id},auth,service)).ordem;
 assert.equal(sharedOrder.comandaId,visit.id);
 await request("PATCH","/api/banho-tosa/ordens/"+sharedOrder.id+"/status",200,{status:"EM_BANHO"},auth,service);
 const sharedCancelled=(await request("PATCH","/api/banho-tosa/ordens/"+sharedOrder.id+"/status",200,{status:"CANCELADO",motivoCancelamento:"Desistência durante a produção"},auth,service)).ordem;
 assert.equal(sharedCancelled.comanda.status,"ABERTA");
 assert.equal((await prisma.agendamentoBanhoTosa.findUnique({where:{id:sharedBooking.id}})).status,"CANCELADO");
 assert.equal(await prisma.comandaItem.count({where:{comandaId:visit.id,status:"ATIVO"}}),3);
 const packageRecord=await prisma.pacoteCliente.create({data:{organizacaoId:org,empresaId:service,clienteId:client,petId:pet.id,tipo:"FIXO",nome:"Pacote CI",valorPacote:10,inicioValidade:new Date("2020-01-01"),itens:{create:{itemCatalogoId:serviceId,quantidadeTotal:1}}},include:{itens:true}});
 const packageOrder=(await request("POST","/api/banho-tosa/ordens",201,{checklist:intakeBase,clienteId:client,petId:pet.id,itens:[{itemCatalogoId:serviceId,quantidade:1,pacoteClienteItemId:packageRecord.itens[0].id}]},auth,service)).ordem;
 assert(packageOrder.comandaId&&packageOrder.agendamentoId);
 assert.equal((await prisma.agendamentoBanhoTosa.findUnique({where:{id:packageOrder.agendamentoId}})).status,"EM_ATENDIMENTO");
 const directCommand=(await request("GET","/api/pdv/comandas/central/"+packageOrder.comandaId,200,null,auth,service)).comanda;
 assert.equal(directCommand.ordensBanhoTosa[0].itens[0].viaPacote,true);assert.equal(directCommand.itens.length,0);
 assert.equal(Number((await prisma.pacoteClienteItem.findUnique({where:{id:packageRecord.itens[0].id}})).quantidadeConsumida),0);
 assert.equal(packageOrder.itens[0].creditoPendente,true);
 assert.equal(await prisma.comandaItem.count({where:{comandaId:visit.id,status:"ATIVO"}}),3);
 // Cancelling an unused/completed-never OS restores the credit once, not twice.
 assert.equal((await prisma.pacoteCliente.findUnique({where:{id:packageRecord.id}})).status,"ATIVO");
 for(let attempt=0;attempt<2;attempt++){
  const cancelled=(await request("PATCH","/api/banho-tosa/ordens/"+packageOrder.id+"/status",200,{status:"CANCELADO",motivoCancelamento:"Desistência do atendimento de pacote"},auth,service)).ordem;
  assert.equal(cancelled.status,"CANCELADO");assert.equal(cancelled.comanda.status,"CANCELADA");
  assert.equal((await prisma.agendamentoBanhoTosa.findUnique({where:{id:packageOrder.agendamentoId}})).status,"CANCELADO");
  assert.equal(Number((await prisma.pacoteClienteItem.findUnique({where:{id:packageRecord.itens[0].id}})).quantidadeConsumida),0);
  assert.equal(await prisma.consumoPacote.count({where:{pacoteClienteItemId:packageRecord.itens[0].id}}),0);
  assert.equal((await prisma.pacoteCliente.findUnique({where:{id:packageRecord.id}})).status,"ATIVO");
 }
 const reusedPackageOrder=(await request("POST","/api/banho-tosa/ordens",201,{checklist:intakeBase,clienteId:client,petId:pet.id,itens:[{itemCatalogoId:serviceId,quantidade:1,pacoteClienteItemId:packageRecord.itens[0].id}]},auth,service)).ordem;
 assert(reusedPackageOrder.comandaId&&reusedPackageOrder.agendamentoId);
 await request("PATCH","/api/banho-tosa/ordens/"+reusedPackageOrder.id+"/status",200,{status:"AGUARDANDO_RETIRADA"},auth,service);
 await request("PATCH","/api/banho-tosa/ordens/"+reusedPackageOrder.id+"/status",200,{status:"AGUARDANDO_RETIRADA"},auth,service);
 assert.equal(Number((await prisma.pacoteClienteItem.findUnique({where:{id:packageRecord.itens[0].id}})).quantidadeConsumida),1);
 await request("PATCH","/api/banho-tosa/ordens/"+reusedPackageOrder.id+"/status",200,{status:"ENTREGUE"},auth,service);
 assert.equal((await prisma.comanda.findUnique({where:{id:reusedPackageOrder.comandaId}})).status,"FECHADA");
 assert.equal(await prisma.venda.count({where:{comandaId:reusedPackageOrder.comandaId}}),0);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="1";
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ENABLED="1";
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_ORG_IDS=org;
 process.env.POINTVET_UNIFIED_MANUAL_REVERSAL_COMPANY_IDS=store+","+service;
 const integrated=(await request("POST","/api/pdv/comandas/"+visit.id+"/continuar-unificado",200)).dados;
 assert.equal(integrated.id,visit.id);
 assert(!(await request("GET",selectorUrl,200,null,auth,service)).dados.some(x=>x.id===visit.id));
 const procedureCategory=await prisma.categoriaItem.create({data:{organizacaoId:org,tipo:"SERVICO",nome:"Procedimentos"}});
 const procedureItem=await prisma.itemCatalogo.create({data:{empresaId:store,categoriaId:procedureCategory.id,nome:"Procedimento CI",tipo:"SERVICO",precoVenda:"80.00",servico:{create:{}}}});
 const rejectedProcedure=await request("POST","/api/consultorio/atendimentos/"+clinic.id+"/procedimentos",409,{itemCatalogoId:procedureItem.id,quantidade:1,lancarComanda:true,precoEsperado:80,chaveLancamento:randomUUID()});
 assert.match(rejectedProcedure.message,/comanda aberta/i);
 assert.equal(await prisma.procedimentoClinico.count({where:{atendimentoId:clinic.id}}),1,"Procedimento rejeitado não persiste");
 // OS cancellation during checkout must not alter the prepared snapshot.
 const cancelOs=await fetch(base+"/api/banho-tosa/ordens/"+os.id+"/status",{method:"PATCH",headers:{authorization:"Bearer "+auth,"x-empresa-id":service,"content-type":"application/json"},body:JSON.stringify({status:"CANCELADO"})});
 assert.equal(cancelOs.status,409,await cancelOs.text());
 const integratedUrl="/api/pdv-unificado/rascunhos/"+visit.id;
 const iv=integrated.versao;
 await request("POST",integratedUrl+"/reservar",201,{versao:iv});
 const integratedAllocation={versao:iv,alocacoes:[{empresaId:store,sessaoCaixaId:sessionStore.id,pagamentos:[{forma:"PIX",valorCentavos:8150}]},{empresaId:service,sessaoCaixaId:sessionService.id,pagamentos:[{forma:"PIX",valorCentavos:1000}]}]};
 await request("POST",integratedUrl+"/preparacao-execucao",201,integratedAllocation);
 const integratedReceipt={...integratedAllocation,alocacoes:integratedAllocation.alocacoes.map(a=>({...a,pagamentos:a.pagamentos.map(p=>({...p,confirmadoPeloAtendente:true}))}))};
 const integratedSale=(await request("POST",integratedUrl+"/fechar-manual",201,integratedReceipt)).dados;
 assert.equal(integratedSale.vendas.length,2);
 const actualSales=await prisma.venda.findMany({where:{comandaId:visit.id}});
 assert.equal(Number(actualSales.find(x=>x.empresaId===store).valorTotal),81.5);
 assert.equal(Number(actualSales.find(x=>x.empresaId===service).valorTotal),10);
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),0.9);
 await request("POST",integratedUrl+"/estornar-manual",201,{versao:iv,motivo:"Estorno integral de visita integrada CI",confirmouDevolucaoExterna:true},supervisorAuth);
 assert.equal(await prisma.venda.count({where:{comandaId:visit.id,status:"ESTORNADA"}}),2);
 assert.equal(Number((await prisma.estoqueSaldo.findUnique({where:{produtoId:product.id}})).quantidade),1);
 assert.equal((await prisma.atendimentoClinico.findUnique({where:{id:clinic.id}})).comandaId,visit.id);
 assert.equal((await prisma.ordemServicoBanhoTosa.findUnique({where:{id:os.id}})).comandaId,visit.id);
 process.env.POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED="0";

 // S3 — agenda/pacotes: concurrent appointment and same-credit debit; exhausted but unpaid can be received.
 const appointmentBody={clienteId:client,petId:pet.id,profissionalId:employee.id,inicio:new Date(Date.now()+86400000).toISOString(),itens:[{itemCatalogoId:serviceId,quantidade:1}]};
 async function concurrentPost(path,body,selectedCompany=service){const response=await fetch(base+path,{method:"POST",headers:{authorization:"Bearer "+auth,"x-empresa-id":selectedCompany,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});return {status:response.status,body:await response.json()};}
 const appointmentRace=await Promise.all([1,2].map(()=>concurrentPost("/api/banho-tosa/agenda",appointmentBody)));
 assert.deepEqual(appointmentRace.map(r=>r.status).sort(),[201,409],JSON.stringify(appointmentRace));
 assert.equal(await prisma.agendamentoBanhoTosa.count({where:{profissionalId:employee.id,inicio:new Date(appointmentBody.inicio)}}),1);
 const otherPetCapacity=await prisma.pet.create({data:{clienteId:client,especieId:specie.id,nome:"Outro pet capacidade CI"}});
 await request("POST","/api/banho-tosa/agenda",409,{...appointmentBody,petId:otherPetCapacity.id,profissionalId:null},auth,service);
 const employee2=await prisma.funcionario.create({data:{organizacaoId:org,nome:"Segundo profissional CI",empresas:{create:{empresaId:service,ativo:true}}}});
 const capacityFixture={banheiras:1,mesas:1,equipe:[{id:employee.id,habilidades:["BANHO","TOSA"]},{id:employee2.id,habilidades:["BANHO","TOSA"]}],servicos:[{id:serviceId,recursos:["BANHO"]}]};
 await prisma.moduloOrganizacao.update({where:{organizacaoId_modulo:{organizacaoId:org,modulo:"BANHO_TOSA"}},data:{configuracao:{capacidadeAgendaPorEmpresa:{[service]:capacityFixture}}}});
 await request("POST","/api/banho-tosa/agenda",409,{...appointmentBody,petId:otherPetCapacity.id,profissionalId:employee2.id},auth,service);
 capacityFixture.banheiras=2;
 await prisma.moduloOrganizacao.update({where:{organizacaoId_modulo:{organizacaoId:org,modulo:"BANHO_TOSA"}},data:{configuracao:{capacidadeAgendaPorEmpresa:{[service]:capacityFixture}}}});
 const secondBooking=(await request("POST","/api/banho-tosa/agenda",201,{...appointmentBody,petId:otherPetCapacity.id,profissionalId:null},auth,service)).agendamento;
 assert.equal(secondBooking.profissionalId,employee2.id);
 const thirdPetCapacity=await prisma.pet.create({data:{clienteId:client,especieId:specie.id,nome:"Terceiro pet capacidade CI"}});
 const trimId="chk-trim-"+suffix;
 await prisma.itemCatalogo.create({data:{id:trimId,empresaId:service,nome:"Tosa CI",tipo:"SERVICO",precoVenda:30}});
 capacityFixture.servicos.push({id:trimId,recursos:["TOSA"]});
 capacityFixture.equipe[1].habilidades=["TOSA"];
 await prisma.moduloOrganizacao.update({where:{organizacaoId_modulo:{organizacaoId:org,modulo:"BANHO_TOSA"}},data:{configuracao:{capacidadeAgendaPorEmpresa:{[service]:capacityFixture}}}});
 const laterBody={...appointmentBody,inicio:new Date(Date.now()+172800000).toISOString()};
 await request("POST","/api/banho-tosa/agenda",201,laterBody,auth,service);
 await request("POST","/api/banho-tosa/agenda",409,{...laterBody,petId:thirdPetCapacity.id,profissionalId:employee2.id},auth,service);
 const trimBooking=(await request("POST","/api/banho-tosa/agenda",201,{...laterBody,petId:thirdPetCapacity.id,profissionalId:null,itens:[{itemCatalogoId:trimId,quantidade:1}]},auth,service)).agendamento;
 assert.equal(trimBooking.profissionalId,employee2.id);
 // Cancel an existing booking without deleting history or altering billing.
 async function patchBooking(id,status,body,selectedCompany=service,token=auth){const response=await fetch(base+"/api/banho-tosa/agenda/"+id,{method:"PATCH",headers:{authorization:"Bearer "+token,"x-empresa-id":selectedCompany,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});const result=await response.json();assert.equal(response.status,status,JSON.stringify(result));return result;}
 await patchBooking(os.agendamentoId||agenda.id,409,{status:"CANCELADO"});
 const canceledBooking=(await patchBooking(secondBooking.id,200,{status:"CANCELADO"})).agendamento;
 assert.equal(canceledBooking.status,"CANCELADO");assert.equal(canceledBooking.profissionalId,employee2.id);assert.equal(canceledBooking.itens.length,1);assert.equal(canceledBooking.ordem.status,"CANCELADO");assert.equal(canceledBooking.ordem.comanda.status,"CANCELADA");
 await patchBooking(secondBooking.id,409,{status:"CONFIRMADO"});
 await request("POST","/api/banho-tosa/agenda/"+secondBooking.id+"/checkin",409,{checklist:intakeBase},auth,service);
 // Earlier bath/tosa skills changed, so reuse the exact canceled slot with a trim.
 const reused=(await request("POST","/api/banho-tosa/agenda",201,{...appointmentBody,petId:otherPetCapacity.id,profissionalId:employee2.id,itens:[{itemCatalogoId:trimId,quantidade:1}]},auth,service)).agendamento;
 assert.equal(reused.profissionalId,employee2.id);assert.notEqual(reused.id,secondBooking.id);
 await prisma.agendamentoBanhoTosa.update({where:{id:reused.id},data:{pagamentoConfirmadoEm:new Date()}});
 await patchBooking(reused.id,409,{status:"CANCELADO"});
 assert.equal((await prisma.agendamentoBanhoTosa.findUnique({where:{id:reused.id}})).status,"CONFIRMADO");
 for(const codigo of ["pacotes.gerenciar","pacotes.visualizar"]){const permission=await prisma.permissao.upsert({where:{codigo},update:{},create:{codigo,nome:codigo}});await prisma.cargoPermissao.createMany({data:[{cargoId:roleService.id,permissaoId:permission.id}],skipDuplicates:true});}
 // Service credits must be whole units at every creation boundary.
 const modelBody={nome:"Modelo inteiro CI",tipo:"FIXO",valorPacote:25,itens:[{itemCatalogoId:serviceId,quantidade:2}]};
 await request("POST","/api/pacotes/modelos",400,{...modelBody,itens:[{itemCatalogoId:serviceId,quantidade:1.5}]},auth,service);
 const wholeModel=(await request("POST","/api/pacotes/modelos",201,modelBody,auth,service)).pacote;
 await request("PATCH","/api/pacotes/modelos/"+wholeModel.id,400,{itens:[{itemCatalogoId:serviceId,quantidade:0.5}]},auth,service);
 assert.equal(Number((await prisma.pacoteModeloItem.findFirst({where:{pacoteModeloId:wholeModel.id}})).quantidade),2);
 const modelSale={modeloId:wholeModel.id,clienteId:client,petId:pet.id,inicioValidade:"2020-01-01"};
 // A historical fractional model cannot generate new unusable credits.
 await prisma.pacoteModeloItem.updateMany({where:{pacoteModeloId:wholeModel.id},data:{quantidade:1.5}});
 await request("POST","/api/pacotes/clientes",400,modelSale,auth,service);
 assert.equal(await prisma.pacoteCliente.count({where:{modeloId:wholeModel.id}}),0);
 await prisma.pacoteModeloItem.updateMany({where:{pacoteModeloId:wholeModel.id},data:{quantidade:2}});
 const fromModel=(await request("POST","/api/pacotes/clientes",201,modelSale,auth,service)).pacote;
 assert.equal(Number(fromModel.itens[0].quantidadeTotal),2);
 await request("POST","/api/pacotes/clientes",400,{clienteId:client,petId:pet.id,nome:"Fracionado CI",valorPacote:25,inicioValidade:"2020-01-01",itens:[{itemCatalogoId:serviceId,quantidade:1.5}]},auth,service);
 await request("POST","/api/pacotes/clientes/itens/"+fromModel.itens[0].id+"/consumir",400,{petId:pet.id,quantidade:0.5},auth,service);
 assert.equal(Number((await prisma.pacoteClienteItem.findUnique({where:{id:fromModel.itens[0].id}})).quantidadeConsumida),0);
 const expiredPackage=(await request("POST","/api/pacotes/clientes",201,{clienteId:client,petId:pet.id,nome:"Pacote vencido CI",valorPacote:25,inicioValidade:"2020-01-01",fimValidade:"2020-01-02",itens:[{itemCatalogoId:serviceId,quantidade:1}]},auth,service)).pacote;
 await request("POST","/api/pacotes/clientes/itens/"+expiredPackage.itens[0].id+"/consumir",409,{petId:pet.id,quantidade:1},auth,service);
 const expiredRead=(await request("GET","/api/pacotes/clientes/"+expiredPackage.id,200,null,auth,service)).pacote;
 assert.equal(expiredRead.status,"EXPIRADO");
 assert.equal(Number(expiredRead.itens[0].quantidadeConsumida),0);
 const reservePack=(await request("POST","/api/pacotes/clientes",201,{clienteId:client,petId:pet.id,nome:"Reserva agenda CI",valorPacote:60,inicioValidade:"2020-01-01",itens:[{itemCatalogoId:serviceId,quantidade:2}]},auth,service)).pacote;
 const reserveId=reservePack.itens[0].id;
 const reserveBody={...appointmentBody,inicio:new Date(Date.now()+345600000).toISOString(),itens:[{itemCatalogoId:serviceId,quantidade:2,pacoteClienteItemId:reserveId}]};
 const reservation=(await request("POST","/api/banho-tosa/agenda",201,reserveBody,auth,service)).agendamento;
 assert.equal(reservation.itens[0].pacoteClienteItemId,reserveId);assert(reservation.ordem?.comandaId);
 const visibleReservation=(await request("GET","/api/pdv/comandas/central/"+reservation.ordem.comandaId,200,null,auth,service)).comanda;
 assert.equal(visibleReservation.ordensBanhoTosa[0].itens[0].creditoPendente,true);assert.equal(visibleReservation.itens.length,0);
 async function reserveState(){return (await request("GET","/api/pacotes/clientes/"+reservePack.id,200,null,auth,service)).pacote.itens[0];}
 let rs=await reserveState();assert.equal(Number(rs.quantidadeConsumida),0);assert.equal(rs.quantidadeReservada,2);assert.equal(rs.saldoDisponivel,0);
 await request("POST","/api/pacotes/clientes/itens/"+reserveId+"/consumir",409,{petId:pet.id,quantidade:1},auth,service);
 await request("POST","/api/banho-tosa/agenda",409,{...reserveBody,inicio:new Date(Date.now()+432000000).toISOString()},auth,service);
 await request("POST","/api/banho-tosa/agenda/"+reservation.id+"/checkin",409,{checklist:intakeBase,itens:[{itemCatalogoId:serviceId,quantidade:2}]},auth,service);
 await patchBooking(reservation.id,200,{status:"CANCELADO"});
 assert.equal((await prisma.ordemServicoBanhoTosa.findUnique({where:{id:reservation.ordem.id}})).status,"CANCELADO");
 assert.equal((await prisma.comanda.findUnique({where:{id:reservation.ordem.comandaId}})).status,"CANCELADA");
 rs=await reserveState();assert.equal(rs.saldoDisponivel,2);assert.equal(rs.quantidadeReservada,0);
 const booked=(await request("POST","/api/banho-tosa/agenda",201,reserveBody,auth,service)).agendamento;
 const reservedOrder=(await request("POST","/api/banho-tosa/agenda/"+booked.id+"/checkin",201,{checklist:intakeBase},auth,service)).ordem;
 // Private OS upload: use only a synthetic PNG and a stubbed S3 endpoint.
 {
  const storageEnv={STORAGE_ENDPOINT:"https://storage-ci.invalid",STORAGE_BUCKET:"ci-only",STORAGE_ACCESS_KEY_ID:"ci-key",STORAGE_SECRET_ACCESS_KEY:"ci-secret",STORAGE_URL_STYLE:"path",STORAGE_MAX_UPLOAD_MB:"10"};
  const before=Object.fromEntries(Object.keys(storageEnv).map(k=>[k,process.env[k]]));
  const realFetch=globalThis.fetch;let storageWrites=0;
  Object.assign(process.env,storageEnv);
  globalThis.fetch=async (url,options)=>{
    if(String(url).startsWith("https://storage-ci.invalid/")){
      assert.equal(options.method,"PUT");assert.equal(options.headers["Content-Type"],"image/png");
      assert.equal(Buffer.from(options.body).toString("hex"),"89504e470d0a1a0a");storageWrites++;
      return new Response(null,{status:200});
    }
    return realFetch(url,options);
  };
  try{
    const prefix="/api/banho-tosa/ordens/"+reservedOrder.id+"/anexos";
    const payload={tipo:"ENTRADA",legenda:"Foto CI",nomeOriginal:"entrada.png",mimeType:"image/png",base64:"iVBORw0KGgo="};
    await request("POST",prefix+"/upload",403,payload,auth,store);
    await request("POST",prefix+"/upload",400,{...payload,base64:Buffer.from("<html>fake</html>").toString("base64")},auth,service);
    assert.equal(storageWrites,0);
    const item=(await request("POST",prefix+"/upload",201,payload,auth,service)).anexo;
    assert.equal(storageWrites,1);assert.equal(item.privado,true);assert.equal(item.url,null);assert.equal(item.arquivo.nomeOriginal,"entrada.png");
    const row=await prisma.anexoBanhoTosa.findUnique({where:{id:item.id}});
    const fileId=row.url.split(":")[1];
    const file=await prisma.arquivoPetRise.findUnique({where:{id:fileId}});
    assert.equal(file.empresaId,service);assert.equal(file.organizacaoId,org);assert.equal(file.petId,pet.id);assert.equal(file.status,"ATIVO");assert.equal(file.privado,true);
    await request("POST",prefix,400,{tipo:"ENTRADA",url:row.url},auth,service);
    // The cashier fixture had manage permission only: prove the read ACL is independent.
    await request("GET",prefix+"/"+item.id+"/url",403,null,auth,service);
    for(const codigo of ["banho_tosa.acessar","arquivos.gerenciar"]){
      const perm=await prisma.permissao.upsert({where:{codigo},update:{},create:{codigo,nome:codigo}});
      await prisma.cargoPermissao.createMany({data:[{cargoId:roleService.id,permissaoId:perm.id}],skipDuplicates:true});
    }
    const historyPath="/api/banho-tosa/pets/"+pet.id+"/checklists";
    const history=await request("GET",historyPath,200,null,auth,service);
    const first=history.dados.find(row=>row.id===os.id), cancelled=history.dados.find(row=>row.id===desistOrder.id);
    assert(first&&cancelled);assert.equal(first.checklistEntrada.alergiaDescricao,"Alergia CI");
    assert.equal(cancelled.checklistEntrada.pulgas,true);assert.equal(cancelled.status,"CANCELADO");
    assert.equal(cancelled.checklistEntrada.observacoes,"Desistência CI");
    assert(history.dados.every(row=>row.checklistEntrada.versao===1));
    await request("GET",historyPath,403,null,auth,store);
    const secondPage=await request("GET",historyPath+"?pagina=2",200,null,auth,service);
    assert.equal(secondPage.pagina,2);
    await request("GET","/api/seguranca/arquivos/"+fileId+"/url",404,null,auth,service);
    await request("DELETE","/api/seguranca/arquivos/"+fileId,404,null,auth,service);
    const detail=(await request("GET","/api/banho-tosa/ordens/"+reservedOrder.id,200,null,auth,service)).ordem;
    assert.equal(detail.anexos[0].arquivo.tamanhoBytes,"8");assert.equal(detail.anexos[0].url,null);
    const link=(await request("GET",prefix+"/"+item.id+"/url",200,null,auth,service)).url;
    assert.equal(new URL(link).searchParams.get("X-Amz-Expires"),"300");
    await request("GET",prefix+"/"+item.id+"/url",403,null,auth,store);
    await request("GET","/api/banho-tosa/ordens/not-this-order/anexos/"+item.id+"/url",404,null,auth,service);
    await request("GET","/api/banho-tosa/ordens/"+reservedOrder.id+"/anexos/missing/url",404,null,auth,service);
    await request("DELETE",prefix+"/"+item.id,200,null,auth,service);
    await request("GET",prefix+"/"+item.id+"/url",404,null,auth,service);
    assert.equal((await prisma.arquivoPetRise.findUnique({where:{id:fileId}})).status,"EXCLUIDO");
  } finally{
    globalThis.fetch=realFetch;
    for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
 }

 assert.equal(reservedOrder.id,booked.ordem.id);assert.equal(reservedOrder.comandaId,booked.ordem.comandaId);assert.equal(reservedOrder.itens[0].creditoPendente,true);
 rs=await reserveState();assert.equal(Number(rs.quantidadeConsumida),0);assert.equal(rs.quantidadeReservada,2);
 await request("PATCH","/api/banho-tosa/ordens/"+reservedOrder.id+"/status",200,{status:"AGUARDANDO_RETIRADA"},auth,service);
 await request("PATCH","/api/banho-tosa/ordens/"+reservedOrder.id+"/status",200,{status:"AGUARDANDO_RETIRADA"},auth,service);
 rs=await reserveState();assert.equal(Number(rs.quantidadeConsumida),2);assert.equal(rs.quantidadeReservada,0);
 assert.equal(await prisma.consumoPacote.count({where:{pacoteClienteItemId:reserveId}}),1);
 await request("PATCH","/api/banho-tosa/ordens/"+reservedOrder.id+"/status",200,{status:"ENTREGUE"},auth,service);
 assert.equal((await prisma.agendamentoBanhoTosa.findUnique({where:{id:booked.id}})).status,"CONCLUIDO");
 assert.equal((await prisma.comanda.findUnique({where:{id:reservedOrder.comandaId}})).status,"FECHADA");assert.equal(await prisma.venda.count({where:{comandaId:reservedOrder.comandaId}}),0);
 assert.equal(await prisma.consumoPacote.count({where:{pacoteClienteItemId:reserveId}}),1);
 const packageCreated=(await request("POST","/api/pacotes/clientes",201,{clienteId:client,petId:pet.id,nome:"Pacote S3 CI",valorPacote:25,inicioValidade:"2020-01-01",itens:[{itemCatalogoId:serviceId,quantidade:1}]},auth,service)).pacote;
 const creditId=packageCreated.itens[0].id;
 const wrongPet=await prisma.pet.create({data:{clienteId:client,especieId:specie.id,nome:"Outro pet CI"}});
 await request("POST","/api/pacotes/clientes/itens/"+creditId+"/consumir",404,{petId:wrongPet.id,quantidade:1},auth,service);
 const consumePath="/api/pacotes/clientes/itens/"+creditId+"/consumir";
 const debitRace=await Promise.all([concurrentPost(consumePath,{petId:pet.id,quantidade:1}),concurrentPost("/api/banho-tosa/ordens",{checklist:intakeBase,clienteId:client,petId:pet.id,itens:[{itemCatalogoId:serviceId,quantidade:1,pacoteClienteItemId:creditId}]})]);
 assert.equal(debitRace.filter(r=>r.status===201).length,1,JSON.stringify(debitRace));assert(debitRace.every(r=>[201,404,409].includes(r.status)));
 if(debitRace[1].status===201){const direct=debitRace[1].body.ordem;assert.equal(direct.itens[0].creditoPendente,true);await request("PATCH","/api/banho-tosa/ordens/"+direct.id+"/status",200,{status:"FINALIZADO"},auth,service);}
 assert.equal(Number((await prisma.pacoteClienteItem.findUnique({where:{id:creditId}})).quantidadeConsumida),1);
 assert.equal(await prisma.consumoPacote.count({where:{pacoteClienteItemId:creditId}}),1);
 assert.equal((await prisma.pacoteCliente.findUnique({where:{id:packageCreated.id}})).status,"ESGOTADO");
 assert((await request("GET","/api/pdv/pacotes-pendentes",200,null,auth,service)).dados.some(p=>p.id===packageCreated.id));
 const receivePath="/api/pdv/pacotes/"+packageCreated.id+"/receber",receiveBody={sessaoCaixaId:sessionService.id,pagamentos:[{forma:"PIX",valor:25}]};
 const paymentRace=await Promise.all([1,2].map(()=>concurrentPost(receivePath,receiveBody)));
 assert.equal(paymentRace.filter(r=>r.status===201).length,1,JSON.stringify(paymentRace));assert(paymentRace.every(r=>[201,404,409].includes(r.status)));
 const packageSale=paymentRace.find(r=>r.status===201).body.venda;
 assert.equal(await prisma.pagamento.count({where:{vendaId:packageSale.id}}),1);
 assert.equal((await prisma.pacoteCliente.findUnique({where:{id:packageCreated.id}})).vendaId,packageSale.id);
 assert(!(await request("GET","/api/pdv/pacotes-pendentes",200,null,auth,service)).dados.some(p=>p.id===packageCreated.id));
 await request("POST","/api/pdv/vendas/"+packageSale.id+"/cancelar",200,{motivo:"Cancelamento de pacote CI"},supervisorAuth,service);
 assert.equal((await prisma.pacoteCliente.findUnique({where:{id:packageCreated.id}})).vendaId,null);
 assert.equal(await prisma.pagamento.count({where:{vendaId:packageSale.id,status:"ESTORNADO"}}),1);

 // Gate pos-estorno: os relatorios e o fechamento dos DOIS CNPJs devem
 // neutralizar a venda integral, sem gerar saida duplicada de dinheiro.
 // Permissao financeira concedida SOMENTE ao tenant CI descartavel.
 const financePermission=await prisma.permissao.upsert({
  where:{codigo:"financeiro.visualizar"},update:{},
  create:{codigo:"financeiro.visualizar",nome:"Visualizar financeiro"}
 });
 await prisma.cargoPermissao.createMany({
  data:[roleStore.id,roleService.id].map(cargoId=>({cargoId,permissaoId:financePermission.id})),
  skipDuplicates:true
 });
 for(const [company,session] of [[store,sessionStore],[service,sessionService]]){
  const scope={organizacaoId:org,empresaId:company,usuarioId:supervisor,
   escopo:"empresa",dataInicio:"2020-01-01",dataFim:"2099-12-31"};
  const summary=await resumoFinanceiro(scope);
  assert.equal(summary.vendas,0,"Estorno nao deixa venda FINALIZADA no CNPJ");
  assert.equal(summary.faturamento,0,"Faturamento nao pode incluir venda estornada");
  assert.equal(summary.receitasRealizadas,0,"Pagamento estornado nao pode ser receita");
  assert.equal(summary.saldoPeriodo,0,"Estorno nao duplica receita/despesa");
  assert.equal(summary.empresas.length,1,"Financeiro deve ser restrito ao CNPJ");
  assert.equal(summary.empresas[0].id,company);
  assert.equal(summary.empresas[0].faturamento,0);
  assert.equal(summary.empresas[0].receitas,0);
  assert.equal((await fluxoFinanceiro(scope)).filter(x=>x.origem==="VENDA").length,0,
   "O fluxo nao pode incluir pagamento estornado");
  const fechamento=await fecharCaixa({empresaId:company,usuarioId:supervisor,
   sessaoId:session.id,dados:{valorFechamento:0}});
  assert.equal(Number(fechamento.valorEsperado),0,
   "Caixa sem pagamento aprovado tem esperado zero, inclusive apos auditoria do estorno");
  assert.equal(Number(fechamento.diferencaFechamento),0,
   "Caixa de teste fecha sem divergencia de estorno");
 }
});

