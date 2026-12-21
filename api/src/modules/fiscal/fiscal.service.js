import {contingencyEnabled} from "./nfce/fiscal-client.js";
import { partitionFiscalSale, selectFiscalPartition, partitionSummary, partitionMessages } from "./fiscal-partition.js";
import { Prisma } from "../../generated/prisma/client.ts";
import prisma from "../../config/prisma.js";
import { enqueueNative, requeueNative, cancelNative, isNative, lockSale, validateNative } from "./nfce/fiscal.service.js";
import { pilotEnabled } from "./nfce/fiscal-client.js";
import { nfceStSchema, nfceRtcCompanySchema, nfceRtcItemSchema } from "./fiscal.schema.js";

function n(value) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value) {
  return Math.round((n(value) + Number.EPSILON) * 100) / 100;
}

function clean(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function onlyDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function isoDate(value) {
  if (!value) return null;
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function auditar(tx, { organizacaoId, empresaId, usuarioId, acao, entidade, entidadeId, dadosNovos }) {
  return tx.auditoria.create({
    data: {
      organizacaoId,
      empresaId,
      usuarioId,
      acao,
      entidade,
      entidadeId,
      dadosNovos: dadosNovos || undefined,
    },
  });
}

const vendaInclude = {
  empresa: true,
  cliente: true,
  itens: {
    include: {
      itemCatalogo: {
        include: {
          produto: true,
          servico: true,
          fiscalConfig: true,
        },
      },
      pet: { select: { id: true, nome: true } },
    },
  },
  pagamentos: { include: { sessaoCaixa: { include: { caixa: { select: { empresaId: true } } } } } },
  documentosFiscais: { orderBy: { createdAt: "desc" } },
};

function documentSeries(config, tipo) {
  if (tipo === "NFE") return config?.serieNfe || null;
  if (tipo === "NFCE") return config?.serieNfce || null;
  if (tipo === "NFSE") return config?.serieNfse || null;
  return "INT";
}

function fiscalItemIssues(vendaItem, tipo) {
  const issues = [];
  const item = vendaItem.itemCatalogo;
  if (tipo === "RECIBO") return issues;
  if (item?.produto?.somenteInsumo && ["NFE", "NFCE"].includes(tipo)) { issues.push("Insumos de uso interno não compõem documento de venda."); return issues; }
  if (!item) {
    issues.push(`O item “${vendaItem.descricao}” não está vinculado ao catálogo fiscal.`);
    return issues;
  }
  const fiscal = item.fiscalConfig;
  if (!fiscal) {
    issues.push(`“${item.nome}” não possui configuração fiscal.`);
    return issues;
  }
  if (["NFE", "NFCE"].includes(tipo)) {
    if (!fiscal.ncm) issues.push(`Informe o NCM de “${item.nome}”.`);
    if (!fiscal.cfop) issues.push(`Informe o CFOP de “${item.nome}”.`);
    if (!fiscal.origemMercadoria) issues.push(`Informe a origem da mercadoria de “${item.nome}”.`);
    if (!fiscal.cstCsosn) issues.push(`Informe CST/CSOSN de “${item.nome}”.`);
  }
  if (tipo === "NFSE") {
    if (!fiscal.codigoServicoMunicipal) issues.push(`Informe o código de serviço municipal de “${item.nome}”.`);
  }
  return issues;
}

function companyIssues(empresa, config, tipo) {
  const issues = [];
  const warnings = [];
  if (tipo === "RECIBO") return { issues, warnings };
  if (onlyDigits(empresa.cnpj).length !== 14) issues.push("O CNPJ da empresa está inválido ou incompleto.");
  if (!empresa.razaoSocial) issues.push("Informe a razão social da empresa.");
  if (!empresa.cidade || !empresa.estado) issues.push("Complete cidade e UF no cadastro da empresa.");
  if (!config) {
    issues.push("Crie a configuração fiscal deste CNPJ.");
    return { issues, warnings };
  }
  if (config.regime === "OUTRO") warnings.push("Revise o regime tributário antes de emitir em produção.");
  if (["NFE", "NFCE"].includes(tipo) && !documentSeries(config, tipo)) issues.push(`Informe a série de ${tipo === "NFE" ? "NF-e" : "NFC-e"}.`);
  if (tipo === "NFSE" && !config.codigoMunicipioIbge) issues.push("Informe o código IBGE do município para NFS-e.");
  if (!config.provedorFiscal) warnings.push("Nenhum provedor fiscal está configurado; o documento poderá ser preparado, mas não enviado.");
  if (config.certificadoValidoAte) {
    const expiration = new Date(config.certificadoValidoAte);
    const inThirtyDays = new Date(); inThirtyDays.setDate(inThirtyDays.getDate() + 30);
    if (expiration < new Date()) issues.push("O certificado fiscal informado está vencido.");
    else if (expiration < inThirtyDays) warnings.push("O certificado fiscal vence em menos de 30 dias.");
  }
  return { issues, warnings };
}

function snapshotRecipient(cliente) {
  if (!cliente) return null;
  return {
    id: cliente.id,
    nome: cliente.nome,
    cpfCnpj: cliente.cpfCnpj || null,
    email: cliente.email || null,
    telefone: cliente.telefone || cliente.whatsapp || null,
    endereco: {
      cep: cliente.cep || null,
      logradouro: cliente.logradouro || null,
      numero: cliente.numero || null,
      complemento: cliente.complemento || null,
      bairro: cliente.bairro || null,
      cidade: cliente.cidade || null,
      estado: cliente.estado || null,
    },
  };
}

function snapshotItems(items) {
  return items.map((part) => {
    const line = part.line;
    const item = line.itemCatalogo;
    const fiscal = item?.fiscalConfig;
    return {
      vendaItemId: line.id,
      itemCatalogoId: item?.id || null,
      tipo: item?.tipo || null,
      descricao: line.descricao,
      quantidade: n(line.quantidade),
      valorUnitario: money(line.valorUnitario),
      descontoItem: part.itemDiscount/100,
      descontoGlobalRateado: part.discount/100,
      acrescimoRateado: part.surcharge/100,
      desconto: (part.itemDiscount+part.discount)/100,
      valorTotalOriginal: part.base/100,
      valorTotal: part.total/100,
      pet: line.pet || null,
      fiscal: fiscal ? {
        ncm: fiscal.ncm || null,
        cest: fiscal.cest || null,
        cfop: fiscal.cfop || null,
        origemMercadoria: fiscal.origemMercadoria || null,
        cstCsosn: fiscal.cstCsosn || null,
        codigoServicoMunicipal: fiscal.codigoServicoMunicipal || null,
        aliquotaIcms: fiscal.aliquotaIcms === null ? null : n(fiscal.aliquotaIcms),
        aliquotaIss: fiscal.aliquotaIss === null ? null : n(fiscal.aliquotaIss),
      } : null,
    };
  });
}

function snapshotPayments(payments) {
  return payments.map(({payment,original,value}) => ({
    id: payment.id,
    forma: payment.forma,
    status: payment.status,
    valorOriginal: original/100,
    valor: value/100,
    parcelas: payment.parcelas || 1,
  }));
}

async function fetchSale(empresaId, vendaId, db=prisma, organizacaoId) {
  const venda = await db.venda.findFirst({ where: { id: vendaId, empresaId, ...(organizacaoId?{empresa:{organizacaoId}}:{}) }, include: vendaInclude });
  if (!venda) throw new Error("VENDA_NAO_ENCONTRADA");
  return venda;
}

export async function obterConfiguracao(empresaId) {
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, include: { configuracaoFiscal: true } });
  if (!empresa) return null;
  return {
    empresa: {
      id: empresa.id,
      razaoSocial: empresa.razaoSocial,
      nomeFantasia: empresa.nomeFantasia,
      cnpj: empresa.cnpj,
      inscricaoEstadual: empresa.inscricaoEstadual,
      inscricaoMunicipal: empresa.inscricaoMunicipal,
      cidade: empresa.cidade,
      estado: empresa.estado,
    },
    ...(empresa.configuracaoFiscal || {
      empresaId,
      regime: "OUTRO",
      crt: null,
      nfceHabilitada: false,
      nfceMeiSobDemanda: true,
      ambiente: "HOMOLOGACAO",
      provedorFiscal: null,
      provedorContaReferencia: null,
      serieNfe: null,
      serieNfce: null,
      serieNfse: null,
      tipoDocumentoPadrao: null,
      emissaoAutomaticaVenda: false,
      naturezaOperacaoPadrao: null,
      codigoMunicipioIbge: null,
      certificadoReferencia: null,
      certificadoValidoAte: null,
    }),
  };
}

export async function salvarConfiguracao({ empresaId, organizacaoId, usuarioId, dados }) {
  const payload = {
    regime: dados.regime,
    ambiente: dados.ambiente,
    provedorFiscal: clean(dados.provedorFiscal),
    provedorContaReferencia: clean(dados.provedorContaReferencia),
    serieNfe: clean(dados.serieNfe),
    serieNfce: clean(dados.serieNfce),
    serieNfse: clean(dados.serieNfse),
    tipoDocumentoPadrao: dados.tipoDocumentoPadrao || null,
    emissaoAutomaticaVenda: Boolean(dados.emissaoAutomaticaVenda),
    naturezaOperacaoPadrao: clean(dados.naturezaOperacaoPadrao),
    codigoMunicipioIbge: clean(dados.codigoMunicipioIbge),
    certificadoReferencia: clean(dados.certificadoReferencia),
    certificadoValidoAte: isoDate(dados.certificadoValidoAte),
  };
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT "id" FROM "empresas" WHERE "id"=${empresaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
    if(!locked.length)throw new Error("NFCE_EMPRESA_NAO_ENCONTRADA");
    const current = await tx.configuracaoFiscalEmpresa.findUnique({where:{empresaId}});
    if(current?.nfceHabilitada && (current.regime!==dados.regime || current.ambiente!==dados.ambiente || current.emissaoAutomaticaVenda!==Boolean(dados.emissaoAutomaticaVenda) || current.codigoMunicipioIbge!==payload.codigoMunicipioIbge || dados.tipoDocumentoPadrao!=="NFCE"))
      throw new Error("NFCE_DESABILITE_ANTES_DE_CONFIGURAR");
    if(dados.nfceRtcConfig!==undefined){
      const rtc=dados.nfceRtcConfig===null?null:nfceRtcCompanySchema.safeParse(dados.nfceRtcConfig);
      if(rtc&&(!rtc.success||dados.regime!=="SIMPLES_NACIONAL")) throw new Error("NFCE_RTC_CONFIG_INVALIDA");
      const value=rtc?.data??null;
      const previous=current?.nfceRtcConfig??null;
      const old=previous===null?null:nfceRtcCompanySchema.safeParse(previous);
      if(current?.nfceHabilitada && JSON.stringify(old?.data??previous)!==JSON.stringify(value))throw new Error("NFCE_DESABILITE_ANTES_DE_CONFIGURAR");
      payload.nfceRtcConfig=value===null?Prisma.DbNull:value;
    }else if(dados.regime!=="SIMPLES_NACIONAL"&&current?.nfceRtcConfig){
      payload.nfceRtcConfig=Prisma.DbNull;
    }
    const config = await tx.configuracaoFiscalEmpresa.upsert({
      where: { empresaId },
      update: payload,
      create: { empresaId, ...payload },
    });
    await auditar(tx, { organizacaoId, empresaId, usuarioId, acao: "CONFIGURAR", entidade: "CONFIGURACAO_FISCAL", entidadeId: config.id, dadosNovos: { ...payload, ...(payload.nfceRtcConfig===Prisma.DbNull?{nfceRtcConfig:null}:{}), certificadoReferencia: payload.certificadoReferencia ? "[CONFIGURADO]" : null } });
    return config;
  });
}

function itemFiscalReady(item) {
  const fiscal = item.fiscalConfig;
  if (item.tipo === "PRODUTO") return Boolean(fiscal?.ncm && fiscal?.cfop && fiscal?.origemMercadoria && fiscal?.cstCsosn);
  if (item.tipo === "SERVICO") return Boolean(fiscal?.codigoServicoMunicipal);
  return false;
}

export async function listarItens({ empresaId, busca, tipo, pendente }) {
  const items = await prisma.itemCatalogo.findMany({
    where: {
      empresaId,
      ...(tipo ? { tipo } : {}),
      ...(busca ? { OR: [
        { nome: { contains: busca, mode: "insensitive" } },
        { codigoInterno: { contains: busca, mode: "insensitive" } },
        { codigoBarras: { contains: busca } },
      ] } : {}),
    },
    orderBy: [{ ativo: "desc" }, { nome: "asc" }],
    include: { fiscalConfig: true, produto: true, servico: true, categoria: true },
  });
  const decorated = items.map((item) => ({ ...item, fiscalPronto: itemFiscalReady(item) }));
  return pendente ? decorated.filter((item) => !item.fiscalPronto) : decorated;
}

export async function salvarConfiguracaoItem({ empresaId, organizacaoId, usuarioId, itemId, dados }) {
  const item = await prisma.itemCatalogo.findFirst({ where: { id: itemId, empresaId, empresa:{organizacaoId} } });
  if (!item) throw new Error("ITEM_NAO_ENCONTRADO");
  const payload = {
    ncm: clean(dados.ncm),
    cest: clean(dados.cest),
    cfop: clean(dados.cfop),
    origemMercadoria: clean(dados.origemMercadoria),
    cstCsosn: clean(dados.cstCsosn),
    codigoServicoMunicipal: clean(dados.codigoServicoMunicipal),
    aliquotaIcms: dados.aliquotaIcms === undefined || dados.aliquotaIcms === null ? null : n(dados.aliquotaIcms),
    aliquotaIss: dados.aliquotaIss === undefined || dados.aliquotaIss === null ? null : n(dados.aliquotaIss),
  };
  if(dados.nfceRtcItem!==undefined){
    const rtc=dados.nfceRtcItem===null?null:nfceRtcItemSchema.safeParse(dados.nfceRtcItem);
    if(rtc&&(!rtc.success||item.tipo!=="PRODUTO"||rtc.data.ncm!==payload.ncm||rtc.data.cfop!==payload.cfop||rtc.data.csosn!==payload.cstCsosn||rtc.data.cest!==(payload.cest||null)||rtc.data.origem!==payload.origemMercadoria))throw new Error("NFCE_RTC_ITEM_INVALIDO");
    payload.nfceRtcItem=rtc?.data??Prisma.DbNull;
  }
  if (dados.nfceIcmsSt !== undefined) {
    if (dados.nfceIcmsSt && (!nfceStSchema.safeParse(dados.nfceIcmsSt).success || item.tipo !== "PRODUTO" || payload.cfop !== "5405" || payload.cstCsosn !== "500" || !/^\d{7}$/.test(payload.cest || ""))) throw new Error("NFCE_ST_CONFIG_INVALIDA");
    payload.nfceIcmsSt = dados.nfceIcmsSt === null ? Prisma.DbNull : dados.nfceIcmsSt;
  }
  return prisma.$transaction(async (tx) => {
    await tx.configuracaoFiscalItem.upsert({
      where: { itemCatalogoId: itemId },
      update: payload,
      create: { itemCatalogoId: itemId, ...payload },
    });
    await auditar(tx, { organizacaoId, empresaId, usuarioId, acao: "CONFIGURAR", entidade: "CONFIGURACAO_FISCAL_ITEM", entidadeId: itemId, dadosNovos: { ...payload, ...(dados.nfceRtcItem===null?{nfceRtcItem:null}:{}), ...(dados.nfceIcmsSt === null ? { nfceIcmsSt: null } : {}) } });
    return tx.itemCatalogo.findUnique({ where: { id: itemId }, include: { fiscalConfig: true, produto: true, servico: true, categoria: true } });
  });
}

function validatePartition(venda,config,tipo) {
  const issues=[],warnings=[];
  let partida,particaoFiscal;
  try{
    const partition=partitionFiscalSale(venda);
    particaoFiscal=partitionSummary(partition);
    partida=selectFiscalPartition(partition,tipo);
  }catch(error){
    if(!partitionMessages[error.message])throw error;
    issues.push(partitionMessages[error.message]);
  }
  const items=(partida?.lines||[]).map(l=>l.line);
  const company=companyIssues(venda.empresa,config,tipo);
  issues.push(...company.issues);
  warnings.push(...company.warnings);
  for(const item of items)issues.push(...fiscalItemIssues(item,tipo));
  const ignored=partida?venda.itens.length-items.length:0;
  if(ignored&&tipo!=="RECIBO")warnings.push(`${ignored} item(ns) pertencem à outra parcela fiscal e não serão cobrados neste documento.`);
  if(tipo==="NFSE"){
    warnings.push("NFS-e: o PointVet prepara o documento; autorização real depende da integração fiscal de serviços.");
    const codes=new Set(items.map(i=>i.itemCatalogo?.fiscalConfig?.codigoServicoMunicipal).filter(Boolean));
    if(codes.size>1)warnings.push("Há códigos de serviço distintos; a futura integração poderá exigir documentos separados por atividade.");
  }
  if(tipo==="RECIBO")warnings.push("Recibo interno do valor integral, sem substituir os documentos fiscais.");
  return {ok:issues.length===0,tipo,issues:[...new Set(issues)],warnings:[...new Set(warnings)],itensCompativeis:items.length,itensIgnorados:ignored,valorDocumento:partida?partida.total/100:null,particaoFiscal,ambiente:config?.ambiente||"HOMOLOGACAO",provedor:config?.provedorFiscal||null};
}
export async function validarVendaParaDocumento({ empresaId, vendaId, tipo }) {
  const venda=await fetchSale(empresaId,vendaId);
  if(venda.status!=="FINALIZADA")throw new Error("VENDA_NAO_FINALIZADA");
  const config=await prisma.configuracaoFiscalEmpresa.findUnique({where:{empresaId}});
  if(tipo==="NFCE"&&config?.nfceHabilitada)return validateNative({empresaId,vendaId});
  return validatePartition(venda,config,tipo);
}
async function buildDocumentSnapshot(empresaId,vendaId,tipo,db=prisma,organizacaoId){
  const venda=await fetchSale(empresaId,vendaId,db,organizacaoId);
  if(venda.status!=="FINALIZADA")throw new Error("VENDA_NAO_FINALIZADA");
  const partition=partitionFiscalSale(venda);
  const group=selectFiscalPartition(partition,tipo);
  const config=await db.configuracaoFiscalEmpresa.findUnique({where:{empresaId}});
  return {
    venda,config,valorTotal:group.total/100,
    particaoFiscal:partitionSummary(partition),
    destinatario:snapshotRecipient(venda.cliente),
    itens:snapshotItems(group.lines),
    pagamentos:snapshotPayments(group.payments),
  };
}
export async function criarDocumento({empresaId,organizacaoId,usuarioId,vendaId,tipo,motivoContingencia=null}){
  const nativeConfig=await prisma.configuracaoFiscalEmpresa.findUnique({where:{empresaId}});
  if(tipo==="NFCE"&&nativeConfig?.nfceHabilitada)return enqueueNative({empresaId,organizacaoId,usuarioId,vendaId,motivoContingencia});
  if(motivoContingencia!==null)throw Error("NFCE_CONTINGENCIA_DESABILITADA");
  const tiposConflitantes=["NFE","NFCE"].includes(tipo)?["NFE","NFCE"]:[tipo];
  return prisma.$transaction(async tx=>{
    await lockSale(tx,empresaId,vendaId);
    const duplicate=await tx.documentoFiscal.findFirst({where:{empresaId,vendaId,tipo:{in:tiposConflitantes},OR:[{status:{not:"CANCELADO"}},{provedorReferencia:"POINTVET-NFCE"}]}});
    if(duplicate)throw new Error("DOCUMENTO_DUPLICADO");
    const snapshot=await buildDocumentSnapshot(empresaId,vendaId,tipo,tx,organizacaoId);
    if(tipo==="NFCE"&&snapshot.config?.nfceHabilitada)throw new Error("NFCE_CONFIG_MUDOU");
    const documento=await tx.documentoFiscal.create({data:{
      empresaId,vendaId,usuarioId,tipo,status:"PENDENTE",ambiente:snapshot.config?.ambiente||"HOMOLOGACAO",
      serie:documentSeries(snapshot.config,tipo),valorTotal:snapshot.valorTotal,
      destinatarioSnapshot:snapshot.destinatario||undefined,itensSnapshot:snapshot.itens,pagamentosSnapshot:snapshot.pagamentos,
    }});
    await auditar(tx,{organizacaoId,empresaId,usuarioId,acao:"CRIAR",entidade:"DOCUMENTO_FISCAL",entidadeId:documento.id,dadosNovos:{tipo,vendaId,valorTotal:snapshot.valorTotal,ambiente:documento.ambiente,particaoFiscal:snapshot.particaoFiscal}});
    return documento;
  });
}

function providerName(config) {
  return String(config?.provedorFiscal || "").trim().toLowerCase();
}

function buildProviderPayload(snapshot, tipo, config) {
  return {
    schema: "petrise-fiscal-v1",
    ambiente: config?.ambiente || "HOMOLOGACAO",
    tipo,
    naturezaOperacao: config?.naturezaOperacaoPadrao || (tipo === "NFSE" ? "Prestação de serviços" : "Venda de mercadorias"),
    emitente: {
      razaoSocial: snapshot.venda.empresa.razaoSocial,
      nomeFantasia: snapshot.venda.empresa.nomeFantasia,
      cnpj: onlyDigits(snapshot.venda.empresa.cnpj),
      inscricaoEstadual: snapshot.venda.empresa.inscricaoEstadual || null,
      inscricaoMunicipal: snapshot.venda.empresa.inscricaoMunicipal || null,
      endereco: {
        cep: snapshot.venda.empresa.cep || null,
        logradouro: snapshot.venda.empresa.logradouro || null,
        numero: snapshot.venda.empresa.numero || null,
        complemento: snapshot.venda.empresa.complemento || null,
        bairro: snapshot.venda.empresa.bairro || null,
        cidade: snapshot.venda.empresa.cidade || null,
        estado: snapshot.venda.empresa.estado || null,
        codigoMunicipioIbge: config?.codigoMunicipioIbge || null,
      },
    },
    destinatario: snapshot.destinatario,
    itens: snapshot.itens,
    pagamentos: snapshot.pagamentos,
    valorTotal: snapshot.valorTotal,
    particaoFiscal: snapshot.particaoFiscal,
    referencia: { vendaId: snapshot.venda.id, vendaNumero: snapshot.venda.numero },
  };
}

export async function processarDocumento({empresaId,organizacaoId,usuarioId,id}){
  const initial=await prisma.documentoFiscal.findFirst({where:{id,empresaId,empresa:{organizacaoId}}});
  if(!initial)throw new Error("DOCUMENTO_NAO_ENCONTRADO");
  if(isNative(initial))return requeueNative({empresaId,organizacaoId},id);
  const result=await prisma.$transaction(async tx=>{
    if(!initial.vendaId)throw new Error("DOCUMENTO_NAO_PROCESSAVEL");
    await lockSale(tx,empresaId,initial.vendaId);
    const documento=await tx.documentoFiscal.findFirst({where:{id,empresaId,empresa:{organizacaoId}}});
    if(!documento||!["PENDENTE","ERRO","REJEITADO"].includes(documento.status))throw new Error("DOCUMENTO_NAO_PROCESSAVEL");
    const snapshot=await buildDocumentSnapshot(empresaId,documento.vendaId,documento.tipo,tx,organizacaoId);
    const config=snapshot.config;
    if(documento.tipo==="NFCE"&&config?.nfceHabilitada)throw new Error("NFCE_LEGADO_REQUER_REVISAO");
    const validacao=validatePartition(snapshot.venda,config,documento.tipo);
    if(!validacao.ok){
      const error=new Error(documento.tipo==="RECIBO"?"CONFIGURACAO_FISCAL_INCOMPLETA":"ITEM_FISCAL_INCOMPLETO");
      error.detalhes=validacao;throw error;
    }
    const payload=buildProviderPayload(snapshot,documento.tipo,config),now=new Date();
    const internal=documento.tipo==="RECIBO",provider=providerName(config);
    if(!internal&&!config)throw new Error("CONFIGURACAO_FISCAL_INCOMPLETA");
    if(!internal&&!provider)throw new Error("PROVEDOR_NAO_CONFIGURADO");
    const simulated=!internal&&["development","simulador","mock"].includes(provider);
    if(simulated&&config.ambiente==="PRODUCAO")throw new Error("SIMULADOR_PROIBIDO_PRODUCAO");
    if(!internal&&!simulated){
      await tx.documentoFiscal.update({where:{id},data:{status:"ERRO",ambiente:config.ambiente,payloadEnvio:payload,tentativas:{increment:1},ultimaTentativaEm:now,mensagemErro:`Adaptador do provedor “${config.provedorFiscal}” ainda não está conectado.`}});
      return {unavailable:true};
    }
    const reference=internal?`INT-${Date.now()}`:`SIM-${documento.tipo}-${snapshot.venda.numero}-${Date.now()}`;
    const updated=await tx.documentoFiscal.update({where:{id},data:{
      status:"AUTORIZADO",ambiente:internal?(config?.ambiente||"HOMOLOGACAO"):"HOMOLOGACAO",simulado:simulated,
      numero:internal?`REC-${snapshot.venda.numero}`:`HOM-${snapshot.venda.numero}`,
      serie:internal?"INT":(documentSeries(config,documento.tipo)||"HOM"),
      chave:null,valorTotal:snapshot.valorTotal,protocolo:reference,provedorReferencia:internal?"PETRISE-RECIBO":reference,
      destinatarioSnapshot:snapshot.destinatario||undefined,itensSnapshot:snapshot.itens,pagamentosSnapshot:snapshot.pagamentos,payloadEnvio:payload,
      respostaProvedor:internal?{tipo:"RECIBO_INTERNO",aviso:"Recibo interno. Não substitui documento fiscal exigido pela legislação."}:{simulated:true,status:"AUTORIZADO",message:"Documento simulado em homologação. Não possui validade fiscal."},
      tentativas:{increment:1},ultimaTentativaEm:now,mensagemErro:null,emitidoEm:now,
    }});
    await auditar(tx,{organizacaoId,empresaId,usuarioId,acao:"EMITIR",entidade:"DOCUMENTO_FISCAL",entidadeId:id,dadosNovos:{tipo:documento.tipo,status:"AUTORIZADO",interno:internal,simulado:simulated,particaoFiscal:snapshot.particaoFiscal}});
    return {updated};
  });
  if(result.unavailable)throw new Error("PROVEDOR_NAO_IMPLEMENTADO");
  return result.updated;
}

export async function cancelarDocumento({empresaId,organizacaoId,usuarioId,id,motivo}){
  const initial=await prisma.documentoFiscal.findFirst({where:{id,empresaId,empresa:{organizacaoId}}});
  if(!initial)throw new Error("DOCUMENTO_NAO_ENCONTRADO");
  if(isNative(initial))return cancelNative({empresaId,organizacaoId,usuarioId},id,motivo);
  return prisma.$transaction(async tx=>{
    if(initial.vendaId)await lockSale(tx,empresaId,initial.vendaId);
    const documento=await tx.documentoFiscal.findFirst({where:{id,empresaId,empresa:{organizacaoId}}});
    if(!documento||!["PENDENTE","ERRO","REJEITADO","AUTORIZADO"].includes(documento.status))throw new Error("DOCUMENTO_NAO_CANCELAVEL");
    if(documento.status==="AUTORIZADO"&&!documento.simulado&&documento.tipo!=="RECIBO")throw new Error("CANCELAMENTO_PROVEDOR_NAO_IMPLEMENTADO");
    const updated=await tx.documentoFiscal.update({where:{id},data:{status:"CANCELADO",canceladoEm:new Date(),motivoCancelamento:motivo,cancelamentoProtocolo:documento.simulado||documento.tipo==="RECIBO"?`CANC-${Date.now()}`:null}});
    await auditar(tx,{organizacaoId,empresaId,usuarioId,acao:"CANCELAR",entidade:"DOCUMENTO_FISCAL",entidadeId:id,dadosNovos:{motivo,tipo:documento.tipo}});
    return updated;
  });
}

export async function listarDocumentos({ empresaId, status, tipo, busca, limite = 100 }) {
  return prisma.documentoFiscal.findMany({
    where: {
      empresaId,
      ...(status ? { status } : {}),
      ...(tipo ? { tipo } : {}),
      ...(busca ? { OR: [
        { numero: { contains: busca, mode: "insensitive" } },
        { chave: { contains: busca } },
        { venda: { cliente: { nome: { contains: busca, mode: "insensitive" } } } },
      ] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(Number(limite) || 100, 300),
    include: {
      venda: { select: { id: true, numero: true, valorTotal: true, finalizadaEm: true, cliente: { select: { id: true, nome: true, cpfCnpj: true } } } },
    },
  });
}

export async function buscarDocumento({ empresaId, id }) {
  const document = await prisma.documentoFiscal.findFirst({
    where: { id, empresaId },
    include: { venda: { include: { cliente: true, itens: true, pagamentos: true } }, empresa: true },
  });
  if (!document) throw new Error("DOCUMENTO_NAO_ENCONTRADO");
  return {...document,contingenciaDisponivel:contingencyEnabled()&&document.empresa.estado==="BA"&&document.ambiente==="HOMOLOGACAO"&&String(process.env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS||"").split(",").includes(empresaId)};
}

export async function listarVendas({ empresaId, vendaId, busca, limite = 100 }) {
  const vendas = await prisma.venda.findMany({
    where: {
      empresaId,
      status: "FINALIZADA",
      ...(vendaId?{id:vendaId}:{}),
      ...(busca ? { OR: [
        { cliente: { nome: { contains: busca, mode: "insensitive" } } },
        { itens: { some: { descricao: { contains: busca, mode: "insensitive" } } } },
      ] } : {}),
    },
    orderBy: { finalizadaEm: "desc" },
    take: Math.min(Number(limite) || 100, 300),
    include: {
      cliente: { select: { id: true, nome: true, cpfCnpj: true } },
      itens: { include: { itemCatalogo: { select: { id: true, tipo: true, empresaId:true, produto:{select:{somenteInsumo:true}}, servico:{select:{id:true}} } } } },
      pagamentos:{include:{sessaoCaixa:{include:{caixa:{select:{empresaId:true}}}}}},
      documentosFiscais: { orderBy: { createdAt: "desc" } },
    },
  });
  return vendas.map(({pagamentos,...venda})=>{
    let particaoFiscal,particaoErro,tiposPossiveis=[];
    try{
      const p=partitionFiscalSale({...venda,pagamentos});particaoFiscal=partitionSummary(p);
      for(const tipo of ["RECIBO","NFCE","NFE","NFSE"]){
        try{selectFiscalPartition(p,tipo);tiposPossiveis.push(tipo);}catch(error){if(!partitionMessages[error.message])throw error;}
      }
    }catch(error){if(!partitionMessages[error.message])throw error;particaoErro=partitionMessages[error.message];}
    return {...venda,particaoFiscal,particaoErro,tiposPossiveis};
  });
}

export async function obterResumo({ empresaId }) {
  const [config, totalItems, items, docs, pendingSales] = await Promise.all([
    prisma.configuracaoFiscalEmpresa.findUnique({ where: { empresaId } }),
    prisma.itemCatalogo.count({ where: { empresaId, ativo: true } }),
    prisma.itemCatalogo.findMany({ where: { empresaId, ativo: true }, include: { fiscalConfig: true } }),
    prisma.documentoFiscal.groupBy({ by: ["status"], where: { empresaId }, _count: { _all: true } }),
    prisma.venda.count({ where: { empresaId, status: "FINALIZADA", documentosFiscais: { none: { status: { not: "CANCELADO" } } } } }),
  ]);
  const countByStatus = Object.fromEntries(docs.map((row) => [row.status, row._count._all]));
  const configuredItems = items.filter(itemFiscalReady).length;
  const pendingNativeIntents=await prisma.venda.count({where:{empresaId,status:"FINALIZADA",nfceAutoPendente:true}});
  return {
    configurado: Boolean(config),
    ambiente: config?.ambiente || "HOMOLOGACAO",
    provedor: config?.provedorFiscal || null,
    emissaoAutomaticaVenda: Boolean(config?.emissaoAutomaticaVenda),
    tipoDocumentoPadrao: config?.tipoDocumentoPadrao || null,
    itens: { total: totalItems, configurados: configuredItems, pendentes: Math.max(0, totalItems - configuredItems) },
    documentos: {
      autorizados: countByStatus.AUTORIZADO || 0,
      pendentes: (countByStatus.PENDENTE || 0)+(countByStatus.PROCESSANDO || 0)+(countByStatus.CONTINGENCIA || 0),
      contingencia: countByStatus.CONTINGENCIA || 0,
      erros: (countByStatus.ERRO || 0) + (countByStatus.REJEITADO || 0),
      cancelados: countByStatus.CANCELADO || 0,
    },
    vendasSemDocumento: pendingSales,
    intencoesNfcePendentes:pendingNativeIntents,
  };
}

export async function criarDocumentoAutomaticoVenda({ empresaId, organizacaoId, usuarioId, vendaId }) {
  try {
    const config = await prisma.configuracaoFiscalEmpresa.findUnique({ where: { empresaId } });
    if (config?.nfceHabilitada && config.tipoDocumentoPadrao==="NFCE") {
      if(!pilotEnabled())return null;
      return await enqueueNative({empresaId,organizacaoId,usuarioId,vendaId,automatico:true});
    }
    if (!config?.emissaoAutomaticaVenda || !config.tipoDocumentoPadrao) return null;
    const tiposConflitantes = ["NFE", "NFCE"].includes(config.tipoDocumentoPadrao) ? ["NFE", "NFCE"] : [config.tipoDocumentoPadrao];
    const existing = await prisma.documentoFiscal.findFirst({ where: { empresaId, vendaId, tipo: { in: tiposConflitantes }, status: { not: "CANCELADO" } } });
    if (existing) return existing;
    return await criarDocumento({ empresaId, organizacaoId, usuarioId, vendaId, tipo: config.tipoDocumentoPadrao });
  } catch (error) {
    console.warn("PetRise: não foi possível criar o documento fiscal automático da venda.", { vendaId, empresaId, code: error.message });
    return null;
  }
}

