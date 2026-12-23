import prisma from "../../config/prisma.js";
import {DOCUMENT_TYPES,typeKey,fingerprint,plainClinicalText,addressOf,completeIdentity,validateTypeName} from "./clinical-issuance.contract.js";
const address={logradouro:true,numero:true,complemento:true,bairro:true,cidade:true,estado:true,cep:true};
const completeAddress=x=>Boolean(x.logradouro&&x.numero&&x.bairro&&x.cidade&&x.estado);
async function context(db,{empresaId,organizacaoId,atendimentoId,usuarioId},lock=false,includeBrand=false){
 if(lock)await db.$queryRaw`SELECT "id" FROM "atendimentos_clinicos" WHERE "id"=${atendimentoId} AND "empresaId"=${empresaId} FOR UPDATE`;
 const a=await db.atendimentoClinico.findFirst({where:{id:atendimentoId,empresaId,empresa:{organizacaoId,tipo:{not:"BANHO_TOSA"}},cliente:{organizacaoId}},select:{id:true,status:true,petId:true,clienteId:true,empresa:{select:{nomeFantasia:true,razaoSocial:true,cnpj:true,telefone:true,email:true,...address}},cliente:{select:{nome:true,cpfCnpj:true,telefone:true,...address}},pet:{select:{nome:true,sexo:true,cor:true,microchip:true,dataNascimento:true,clienteId:true,especie:{select:{nome:true}},raca:{select:{nome:true}}}}}});
 if(!a||a.pet.clienteId!==a.clienteId)throw Error("ATENDIMENTO_NAO_ENCONTRADO");
 if(a.status==="CANCELADO")throw Error("ATENDIMENTO_ENCERRADO");
 const user=await db.usuario.findFirst({where:{id:usuarioId,status:"ATIVO"},select:{nome:true,email:true,telefone:true}});
 if(!user)throw Error("EMISSAO_PROFISSIONAL_INVALIDO");
 const weight=await db.petPeso.findFirst({where:{petId:a.petId,origem:"CONSULTORIO",observacao:`Atendimento ${a.id}`},orderBy:[{data:"desc"},{id:"desc"}],select:{peso:true}});
 const dados={empresa:{nome:a.empresa.nomeFantasia,razaoSocial:a.empresa.razaoSocial,cnpj:a.empresa.cnpj,telefone:a.empresa.telefone,email:a.empresa.email,endereco:addressOf(a.empresa),enderecoCompleto:completeAddress(a.empresa)},tutor:{nome:a.cliente.nome,cpf:a.cliente.cpfCnpj,telefone:a.cliente.telefone,endereco:addressOf(a.cliente),enderecoCompleto:completeAddress(a.cliente)},pet:{nome:a.pet.nome,sexo:a.pet.sexo,especie:a.pet.especie.nome,raca:a.pet.raca?.nome||null,cor:a.pet.cor,microchip:a.pet.microchip,nascimento:a.pet.dataNascimento?.toISOString().slice(0,10)||null,peso:weight?String(weight.peso):null},profissional:{id:usuarioId,nome:user.nome,email:user.email,telefone:user.telefone||a.empresa.telefone}};
 if(includeBrand){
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
