import prisma from "../../config/prisma.js";
import {DOCUMENT_TYPES,typeKey,fingerprint,plainClinicalText,addressOf,completeIdentity,validateTypeName} from "./clinical-issuance.contract.js";
const address={logradouro:true,numero:true,complemento:true,bairro:true,cidade:true,estado:true,cep:true};
const completeAddress=x=>Boolean(x.logradouro&&x.numero&&x.bairro&&x.cidade&&x.estado);
async function context(db,{empresaId,organizacaoId,atendimentoId,usuarioId},lock=false,isRx=false){
 if(lock)await db.$queryRaw`SELECT "id" FROM "atendimentos_clinicos" WHERE "id"=${atendimentoId} AND "empresaId"=${empresaId} FOR UPDATE`;
 const a=await db.atendimentoClinico.findFirst({where:{id:atendimentoId,empresaId,empresa:{organizacaoId,tipo:{not:"BANHO_TOSA"}},cliente:{organizacaoId}},select:{id:true,status:true,petId:true,clienteId:true,empresa:{select:{nomeFantasia:true,razaoSocial:true,cnpj:true,telefone:true,email:true,registroCrmv:true,enderecoClinico:true,telefoneClinico:true,...address}},cliente:{select:{nome:true,cpfCnpj:true,telefone:true,...address}},pet:{select:{nome:true,sexo:true,cor:true,microchip:true,dataNascimento:true,clienteId:true,especie:{select:{nome:true}},raca:{select:{nome:true}}}}}});
 if(!a||a.pet.clienteId!==a.clienteId)throw Error("ATENDIMENTO_NAO_ENCONTRADO");
 if(a.status==="CANCELADO")throw Error("ATENDIMENTO_ENCERRADO");
 const link=await db.usuarioEmpresa.findFirst({where:{usuarioId,empresaId,ativo:true,empresa:{organizacaoId,ativo:true},usuario:{status:"ATIVO",organizacoes:{some:{organizacaoId,ativo:true}}}},select:{crmv:true,usuario:{select:{nome:true,email:!isRx,telefone:!isRx}}}});
 if(!link)throw Error("EMISSAO_PROFISSIONAL_INVALIDO");
 const user=link.usuario;
 const weight=await db.petPeso.findFirst({where:{petId:a.petId,origem:"CONSULTORIO",observacao:`Atendimento ${a.id}`},orderBy:[{data:"desc"},{id:"desc"}],select:{peso:true}});
 // For prescriptions the only document contact channels are the selected clinical CNPJ's professional channels. Never substitute a private account contact or a different company.
 const clinicalPhone=a.empresa.telefoneClinico||a.empresa.telefone;
 const clinicalAddress=a.empresa.enderecoClinico||(completeAddress(a.empresa)?addressOf(a.empresa):null);
 const dados={empresa:{nome:a.empresa.nomeFantasia,razaoSocial:a.empresa.razaoSocial,cnpj:a.empresa.cnpj,telefone:isRx?clinicalPhone:a.empresa.telefone,email:a.empresa.email,registroCrmv:a.empresa.registroCrmv||null,endereco:isRx?clinicalAddress:addressOf(a.empresa),enderecoCompleto:isRx?Boolean(clinicalAddress):completeAddress(a.empresa)},tutor:{nome:a.cliente.nome,cpf:a.cliente.cpfCnpj,telefone:a.cliente.telefone,endereco:addressOf(a.cliente),enderecoCompleto:completeAddress(a.cliente)},pet:{nome:a.pet.nome,sexo:a.pet.sexo,especie:a.pet.especie.nome,raca:a.pet.raca?.nome||null,cor:a.pet.cor,microchip:a.pet.microchip,nascimento:a.pet.dataNascimento?.toISOString().slice(0,10)||null,peso:weight?String(weight.peso):null},profissional:{id:usuarioId,nome:user.nome,email:isRx?a.empresa.email:user.email,crmv:link.crmv||null,telefone:isRx?clinicalPhone:(user.telefone||clinicalPhone),endereco:clinicalAddress}};
 if(isRx){
  const brand=await db.configuracaoOrganizacao.findUnique({where:{organizacaoId},select:{logoUrl:true,corPrimaria:true}});
  dados.empresa.marca={logoUrl:brand?.logoUrl||null,corPrimaria:brand?.corPrimaria||null};
 }
 return {dados,contextoHash:fingerprint(dados)};
}
export async function consultarContexto(ctx,withTypes=false){
 const result=await context(prisma,ctx,false,!withTypes);
 return {...result,dataPrevia:new Date().toISOString(),...(withTypes?{tipos:[...DOCUMENT_TYPES,...await prisma.tipoDocumentoClinicoPersonalizado.findMany({where:{empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId}},orderBy:{nome:"asc"},select:{id:true,nome:true}})]}:{})};
}
export async function criarTipo(ctx,valor){
 const {nome,chave}=validateTypeName(valor);
 const c=await prisma.empresa.findFirst({where:{id:ctx.empresaId,organizacaoId:ctx.organizacaoId,tipo:{not:"BANHO_TOSA"}},select:{id:true}});
 if(!c)throw Error("ATENDIMENTO_NAO_ENCONTRADO");
 return prisma.tipoDocumentoClinicoPersonalizado.upsert({where:{empresaId_chave:{empresaId:ctx.empresaId,chave}},create:{empresaId:ctx.empresaId,nome,chave},update:{},select:{id:true,nome:true}});
}
export async function emitir(ctx,kind,input){
 const isRx=kind==="RECEITA";
 return prisma.$transaction(async tx=>{
  // Serializes simultaneous emission and cancellation; retries use the same immutable key.
  const current=await context(tx,ctx,true,isRx);
  const model=isRx?tx.prescricaoClinica:tx.documentoClinico;
  const requestHash=fingerprint(input);
  const previous=await model.findUnique({where:{chaveEmissao:input.chaveEmissao},...(isRx?{include:{itens:true,veterinario:{select:{id:true,nome:true}}}}:{})});
  if(previous){
   if(previous.atendimentoId!==ctx.atendimentoId||previous.emissao?.identificacao?.profissional?.id!==ctx.usuarioId||previous.emissao?.requestHash!==requestHash)throw Error("EMISSAO_CHAVE_CONFLITO");
   return {registro:previous,repetida:true};
  }
  if(current.contextoHash!==input.contextoHash)throw Error("EMISSAO_CONTEXTO_ALTERADO");
  const identificacao=completeIdentity(current.dados,input.identificacao);
  const now=new Date();
  const common={version:1,identificacao,requestHash,emitidoEm:now.toISOString(),assinatura:"MANUAL_PENDENTE"};
  if(isRx){
   if(input.modalidade!=="SIMPLES")throw Error("EMISSAO_MODALIDADE_INVALIDA");
   if(input.itens.some(item=>item.formula==="FARMACIA"))throw Error("EMISSAO_FARMACIA_INVALIDA");
   for(const item of input.itens)if(item.itemCatalogoId){
    const itemDb=await tx.itemCatalogo.findFirst({where:{id:item.itemCatalogoId,empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId},tipo:"PRODUTO",ativo:true},select:{id:true}});
    if(!itemDb)throw Error("ITEM_NAO_ENCONTRADO");
   }
   const itens=input.itens.map(i=>({...i,itemCatalogoId:i.itemCatalogoId||null}));
   const registro=await tx.prescricaoClinica.create({data:{atendimentoId:ctx.atendimentoId,veterinarioId:ctx.usuarioId,chaveEmissao:input.chaveEmissao,emitidaEm:now,orientacoes:plainClinicalText(input.orientacoes)||null,emissao:{...common,tipo:"RECEITA",titulo:"Receituário simples",itens,orientacoes:input.orientacoes},itens:{create:itens.map(({formula,...i})=>i)}},include:{itens:true,veterinario:{select:{id:true,nome:true}}}});
   return {registro,repetida:false};
  }
  const fixed=DOCUMENT_TYPES.find(t=>t.id===input.tipoId);
  const custom=fixed?null:await tx.tipoDocumentoClinicoPersonalizado.findFirst({where:{id:input.tipoId,empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId}},select:{id:true,nome:true}});
  if(!fixed&&!custom)throw Error("TIPO_DOCUMENTO_INVALIDO");
  const titulo=fixed?.id==="OUTRO"?input.tituloOutro.trim():fixed?.nome||custom.nome;
  const conteudo=plainClinicalText(input.conteudo);
  if(!titulo||!conteudo)throw Error("EMISSAO_CONTEUDO_INVALIDO");
  const tipo=fixed?.id||"OUTRO";
  const visivelCliente=["ATESTADO","ORIENTACAO"].includes(tipo)&&input.visivelCliente===true;
  const registro=await tx.documentoClinico.create({data:{atendimentoId:ctx.atendimentoId,tipo,titulo,conteudo,visivelCliente,chaveEmissao:input.chaveEmissao,emitidoEm:now,emissao:{...common,tipo:"DOCUMENTO",tipoId:input.tipoId,titulo,conteudo:input.conteudo}}});
  return {registro,repetida:false};
 },{maxWait:10000,timeout:30000});
}

const clinicalCompanyWhere=({empresaId,organizacaoId})=>({id:empresaId,organizacaoId,ativo:true,tipo:{not:"BANHO_TOSA"}});
const clinicalIssuerWhere=({empresaId,organizacaoId})=>({empresaId,ativo:true,empresa:{organizacaoId,ativo:true,tipo:{not:"BANHO_TOSA"}},usuario:{status:"ATIVO",organizacoes:{some:{organizacaoId,ativo:true}}},cargo:{ativo:true,empresaId,permissoes:{some:{permissao:{codigo:{in:["consultorio.prescrever","consultorio.documentos"]}}}}}});
export async function consultarConfiguracaoIdentificacao(ctx){
 const [empresa,rows]=await Promise.all([
  prisma.empresa.findFirst({where:clinicalCompanyWhere(ctx),select:{id:true,nomeFantasia:true,cnpj:true,registroCrmv:true,enderecoClinico:true,telefoneClinico:true,telefone:true,email:true,...address}}),
  prisma.usuarioEmpresa.findMany({where:clinicalIssuerWhere(ctx),select:{usuarioId:true,crmv:true,usuario:{select:{nome:true,email:true}}},orderBy:{usuario:{nome:"asc"}}})
 ]);
 if(!empresa)throw Error("ATENDIMENTO_NAO_ENCONTRADO");
 const {id,nomeFantasia,cnpj,registroCrmv,enderecoClinico,telefoneClinico,telefone,email}=empresa;
 return {empresa:{id,nome:nomeFantasia,cnpj,registroCrmv,enderecoClinico,telefoneClinico,enderecoCadastrado:completeAddress(empresa)?addressOf(empresa):null,telefoneCadastrado:telefone,emailCadastrado:email},profissionais:rows.map(x=>({id:x.usuarioId,nome:x.usuario.nome,email:x.usuario.email,crmv:x.crmv}))};
}
export async function configurarEstabelecimentoClinico(ctx,fields){
 const result=await prisma.empresa.updateMany({where:clinicalCompanyWhere(ctx),data:{registroCrmv:fields.registroCrmv||null,enderecoClinico:fields.enderecoClinico||null,telefoneClinico:fields.telefoneClinico||null}});
 if(result.count!==1)throw Error("ATENDIMENTO_NAO_ENCONTRADO");
 return consultarConfiguracaoIdentificacao(ctx);
}
export async function configurarCrmvProfissional(ctx,usuarioId,crmv){
 const result=await prisma.usuarioEmpresa.updateMany({where:{...clinicalIssuerWhere(ctx),usuarioId},data:{crmv:crmv||null}});
 if(result.count!==1)throw Error("EMISSAO_PROFISSIONAL_INVALIDO");
 return consultarConfiguracaoIdentificacao(ctx);
}
