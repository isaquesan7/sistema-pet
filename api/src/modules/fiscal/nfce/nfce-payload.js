import { randomInt } from "node:crypto";
import { partitionFiscalSale, selectFiscalPartition } from "../fiscal-partition.js";
import { nfceStSchema, nfceRtcCompanySchema, nfceRtcItemSchema } from "../fiscal.schema.js";
export const UF_CODES={AC:12,AL:27,AP:16,AM:13,BA:29,CE:23,DF:53,ES:32,GO:52,MA:21,MT:51,MS:50,MG:31,PA:15,PB:25,PR:41,PE:26,PI:22,RJ:33,RN:24,RS:43,RO:11,RR:14,SC:42,SP:35,SE:28,TO:17};
const UNITS={UNIDADE:"UN",QUILOGRAMA:"KG",GRAMA:"G",LITRO:"L",MILILITRO:"ML",PACOTE:"PCT",CAIXA:"CX"};
const PAY={DINHEIRO:"01",PIX:"17",CARTAO_DEBITO:"04",CARTAO_CREDITO:"03"};
const fail=code=>{throw new Error(code)};
const cents=value=>{const n=Number(value);if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100)))fail("NFCE_VALORES_INVALIDOS");return Math.round(n*100)};
const money=n=>(n/100).toFixed(2);
const text=(v,max)=>String(v??"").trim().slice(0,max);
const digits=v=>String(v??"").replace(/\D/g,"");
function validCpf(cpf){
  if(!/^\d{11}$/.test(cpf)||/^(\d)\1{10}$/.test(cpf))return false;
  for(const length of [9,10]){
    const sum=Array.from(cpf.slice(0,length)).reduce((n,d,i)=>n+Number(d)*(length+1-i),0);
    const digit=(sum*10)%11;
    if(Number(cpf[length])!==(digit===10?0:digit))return false;
  }
  return true;
}
// Retention values are apportioned by sold units with integer rounding to cents.
const units4=v=>BigInt(String(v).split(".")[0])*10000n+BigInt((String(v).split(".")[1]||"").padEnd(4,"0"));
function retainedCents(value,q){
  const scaled=(units4(value)*units4(q.toFixed(4))+500000n)/1000000n;
  if(scaled>9999999999999n)fail("NFCE_ST_CONFIG_INVALIDA");
  return Number(scaled);
}
function stLine(f,q){
  const parsed=nfceStSchema.safeParse(f.nfceIcmsSt);
  if(!parsed.success||!/^\d{7}$/.test(f.cest||"")||q>999999999||Number(q.toFixed(4))!==q)fail("NFCE_ST_CONFIG_INVALIDA");
  const v=parsed.data;
  const rate=x=>Number(x).toFixed(4);
  return {referencia:v.referencia,base:retainedCents(v.baseUnit,q),aliquota:rate(v.aliquota),substituto:retainedCents(v.substitutoUnit,q),retido:retainedCents(v.retidoUnit,q),
    fcp:v.fcp?{base:retainedCents(v.fcp.baseUnit,q),aliquota:rate(v.fcp.aliquota),retido:retainedCents(v.fcp.retidoUnit,q)}:null};
}
// Same local issuer checks used by readiness and emission.
export function assertIssuerReady(e,config){
  if(!e||!e.ativo||!config||![1,4].includes(config.crt)||config.ambiente!=="HOMOLOGACAO")fail("NFCE_EMITENTE_INCOMPLETO");
  if(!UF_CODES[e.estado]||digits(e.cnpj).length!==14||!/^\d{7}$/.test(config.codigoMunicipioIbge||"")||!String(config.codigoMunicipioIbge).startsWith(String(UF_CODES[e.estado]))||digits(e.inscricaoEstadual).length<2||digits(e.cep).length!==8||[e.razaoSocial,e.logradouro,e.numero,e.bairro,e.cidade].some(v=>!text(v,60)))fail("NFCE_EMITENTE_INCOMPLETO");
}
// Internal retail sales only; never invent fiscal classifications or payment values.
export function buildSnapshot(venda,config,date=new Date()){
  const e=venda.empresa;
  if(venda.status!=="FINALIZADA"||!e?.ativo||e.id!==venda.empresaId||![1,4].includes(config?.crt)||config.ambiente!=="HOMOLOGACAO")fail("NFCE_VENDA_INCOMPATIVEL");
  assertIssuerReady(e,config);
  const full=partitionFiscalSale(venda),projected=selectFiscalPartition(full,"NFCE");
  const total=projected.total;
  if(cents(venda.acrescimo)!==0)fail("NFCE_ACRESCIMO_NAO_SUPORTADO");
  const competence=localIso(date,e.estado).slice(0,7);
  const needsRtc=config.crt===1&&competence>="2027-01";
  let rtc=null;
  if(needsRtc){
    const parsed=nfceRtcCompanySchema.safeParse(config.nfceRtcConfig);
    if(!parsed.success)fail("NFCE_RTC_CONFIG_INVALIDA");
    if(parsed.data.modo!=="DAS")fail("NFCE_RTC_REGULAR_PENDENTE");
    if(parsed.data.competencia!==competence||!venda.finalizadaEm||localIso(new Date(venda.finalizadaEm),e.estado).slice(0,7)!==competence)fail("NFCE_RTC_COMPETENCIA_INVALIDA");
    rtc=parsed.data;
  }
  const items=projected.lines.map(part=>{
    const l=part.line;
    const i=l.itemCatalogo,f=i.fiscalConfig;
    const q=Number(l.quantidade), unit=cents(l.valorUnitario), gross=part.gross, discount=part.itemDiscount+part.discount, net=part.total;
    if(!Number.isFinite(q)||q<=0||gross-discount!==net||gross<=0||discount>gross||!UNITS[i.produto.unidade])fail("NFCE_VALORES_INVALIDOS");
    if(!f||!/^\d{8}$/.test(f.ncm||"")||! /^[0-8]$/.test(f.origemMercadoria||""))fail("NFCE_TRIBUTACAO_NAO_SUPORTADA");
    const standard=f.cstCsosn==="102"&&f.cfop==="5102";
    const st=config.crt===1&&f.cstCsosn==="500"&&f.cfop==="5405";
    if(!standard&&!st)fail("NFCE_TRIBUTACAO_NAO_SUPORTADA");
    const retention=st?stLine(f,q):null;
    const gtin=text(i.codigoBarras,32);
    if(gtin&&!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(gtin))fail("NFCE_GTIN_INVALIDO");
    if(f.cest&&!/^\d{7}$/.test(f.cest))fail("NFCE_TRIBUTACAO_NAO_SUPORTADA");
    let classification=null;
    if(rtc){
      const p=nfceRtcItemSchema.safeParse(f.nfceRtcItem);
      if(!p.success||p.data.ncm!==f.ncm||p.data.cfop!==f.cfop||p.data.csosn!==f.cstCsosn||p.data.cest!==(f.cest||null)||p.data.origem!==f.origemMercadoria)fail("NFCE_RTC_ITEM_INVALIDO");
      classification=p.data;
    }
    return {...(classification?{rtc:classification}:{}),id:l.id,code:text(i.codigoInterno||i.id,60),name:text(l.descricao||i.nome,120),gtin:gtin||"SEM GTIN",q,unit,gross,discount,net,discountItem:part.itemDiscount,discountGlobal:part.discount,u:UNITS[i.produto.unidade],ncm:f.ncm,cfop:f.cfop,origin:f.origemMercadoria,cest:f.cest||null,csosn:f.cstCsosn,retention};
  });
  if(rtc){
    // Effective DAS percentages applied to net retail revenue, not added to the sale.
    const tax=(base,rate)=>Number((BigInt(base)*units4(rate)+500000n)/1000000n);
    for(const line of items){
      const base=line.gross-line.discount;
      line.rtc={...line.rtc,modo:rtc.modo,competencia:rtc.competencia,referenciaEmpresa:rtc.referencia,base,aliquotaIbs:rtc.aliquotaIbs,aliquotaCbs:rtc.aliquotaCbs,ibs:tax(base,rtc.aliquotaIbs),cbs:tax(base,rtc.aliquotaCbs)};
    }
  }
  // No unsupported credit/transfer or foreign terminal may be hidden by allocation.
  const payments=full.payments.map(p=>p.payment);
  if(!payments.length||payments.some(p=>p.status!=="APROVADO"||!PAY[p.forma]||!p.sessaoCaixa?.caixaId||p.sessaoCaixa.caixa?.empresaId!==e.id))fail("NFCE_PAGAMENTO_NAO_SUPORTADO");
  const terminals=new Set(payments.map(p=>p.sessaoCaixa.caixaId));if(terminals.size!==1)fail("NFCE_CAIXA_INDEFINIDO");
  // Only identified CPF consumers in the initial NFC-e flow; do not issue B2B by assumption.
  const recipient=digits(venda.cliente?.cpfCnpj);
  if(recipient && !validCpf(recipient))fail("NFCE_DESTINATARIO_NAO_SUPORTADO");
  if(e.estado==="BA"&&full.total>=50000&&!recipient)fail("NFCE_DESTINATARIO_OBRIGATORIO_BA");
  return {caixaId:[...terminals][0],crt:config.crt,rtc,emit:{cnpj:digits(e.cnpj),ie:digits(e.inscricaoEstadual),nome:text(e.razaoSocial,60),fantasia:text(e.nomeFantasia,60),cep:digits(e.cep),rua:text(e.logradouro,60),numero:text(e.numero,60),bairro:text(e.bairro,60),cidade:text(e.cidade,60),uf:e.estado,ibge:config.codigoMunicipioIbge,complemento:text(e.complemento,60)},recipient:recipient||null,items,total,commercialTotal:full.total,ignoredItems:venda.itens.length-items.length,payments:projected.payments.map(({payment:p,value,original})=>({id:p.id,code:PAY[p.forma],value,originalValue:original}))};
}
export function localIso(date,uf){
  const zone=({AC:"America/Rio_Branco",AM:"America/Manaus",RO:"America/Porto_Velho",RR:"America/Boa_Vista",MT:"America/Cuiaba",MS:"America/Campo_Grande",BA:"America/Bahia",PA:"America/Belem",AP:"America/Belem",TO:"America/Araguaina",MA:"America/Fortaleza",CE:"America/Fortaleza",PI:"America/Fortaleza",PE:"America/Recife",AL:"America/Maceio",PB:"America/Fortaleza",RN:"America/Fortaleza",SE:"America/Maceio"})[uf]||"America/Sao_Paulo";
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"longOffset"}).formatToParts(date).map(p=>[p.type,p.value]));
  return parts.year+"-"+parts.month+"-"+parts.day+"T"+parts.hour+":"+parts.minute+":"+parts.second+parts.timeZoneName.replace("GMT","");
}
// The 2026 pilot cannot silently emit a 2027 Simples profile without RTC support.
export function assertTaxProfileDate(crt,date,uf,rtc=null){
  const competence=localIso(date,uf).slice(0,7);
  if(crt===1&&competence>="2027-01"){
    const checked=nfceRtcCompanySchema.safeParse(rtc);
    if(!checked.success||checked.data.modo!=="DAS"||checked.data.competencia!==competence)fail("NFCE_RTC_PENDENTE");
  }else if(rtc)fail("NFCE_RTC_COMPETENCIA_INVALIDA");
}
export function assertRtcTransportAllowed(snapshot,date,env=process.env){
  assertTaxProfileDate(snapshot.crt,date,snapshot.emit.uf,snapshot.rtc);
  if(snapshot.rtc&&env.POINTVET_NFCE_RTC_HOMOLOGACAO_ENABLED!=="1")fail("NFCE_RTC_HOMOLOGACAO_BLOQUEADA");
}
export function assertRtcPayloadTransport(payload,date,uf,env=process.env){
  const n=payload?.NFe?.[0]?.infNFe;
  if(!n||![1,4].includes(n.emit?.CRT)||n.ide?.tpAmb!==2)fail("NFCE_XML_INVALIDO");
  const current=localIso(date,uf).slice(0,7);
  const issued=String(n.ide.dhEmi||"").slice(0,7);
  const rtc=n.emit.CRT===1&&current>="2027-01";
  if(rtc){
    if(current!==issued||!n.det?.length||n.det.some(l=>l.prod?.cAtivSN!=="01"||!l.imposto?.IBSCBS?.gTribSN||l.imposto.IBSCBS.gIBSCBS)||!n.total?.IBSCBSTot?.gTribSN||n.emit.tpRegimeIBSCBS!==undefined)fail("NFCE_RTC_COMPETENCIA_INVALIDA");
    if(env.POINTVET_NFCE_RTC_HOMOLOGACAO_ENABLED!=="1")fail("NFCE_RTC_HOMOLOGACAO_BLOQUEADA");
  }else if(n.total?.IBSCBSTot||n.det?.some(l=>l.imposto?.IBSCBS)||n.emit.tpRegimeIBSCBS!==undefined)fail("NFCE_RTC_COMPETENCIA_INVALIDA");
}
export function makeNfcePayload(s,serie,numero,date=new Date(),cnf=String(randomInt(10000000,100000000)),motivoContingencia=null){
  if(!Number.isInteger(numero)||numero<1||numero>999999999||!Number.isInteger(serie)||serie<0||serie>889)fail("NFCE_NUMERACAO_INVALIDA");
  const e=s.emit;
  if(motivoContingencia!==null&&(typeof motivoContingencia!=="string"||motivoContingencia.trim().length<15||motivoContingencia.trim().length>255))fail("NFCE_CONTINGENCIA_MOTIVO_INVALIDO");
  const gross=s.items.reduce((sum,x)=>sum+x.gross,0),discount=s.items.reduce((sum,x)=>sum+x.discount,0);
  if(gross-discount!==s.total)fail("NFCE_VALORES_INVALIDOS");
  assertTaxProfileDate(s.crt,date,e.uf,s.rtc);
  if(s.rtc&&s.items.some(l=>!l.rtc||l.rtc.competencia!==s.rtc.competencia||l.rtc.base!==l.gross-l.discount))fail("NFCE_RTC_ITEM_INVALIDO");
  const rtcTotals=s.rtc?{vBCIBSCBS:"0.00",gTribSN:{vIBSSN:money(s.items.reduce((sum,l)=>sum+l.rtc.ibs,0)),vCBSSN:money(s.items.reduce((sum,l)=>sum+l.rtc.cbs,0))}}:null;
  const retainedFcp=s.items.reduce((sum,l)=>sum+(l.retention?.fcp?.retido||0),0);
  if(!Number.isSafeInteger(retainedFcp)||retainedFcp>9999999999999)fail("NFCE_ST_CONFIG_INVALIDA");
  const icms=l=>{
    if(l.csosn==="500"){
      if(s.crt!==1||!l.retention||l.cfop!=="5405")fail("NFCE_ST_CONFIG_INVALIDA");
      const r=l.retention;
      return {ICMSSN500:{orig:l.origin,CSOSN:"500",vBCSTRet:money(r.base),pST:r.aliquota,vICMSSubstituto:money(r.substituto),vICMSSTRet:money(r.retido),...(r.fcp?{vBCFCPSTRet:money(r.fcp.base),pFCPSTRet:r.fcp.aliquota,vFCPSTRet:money(r.fcp.retido)}:{})}};
    }
    if(l.csosn!=="102"||l.cfop!=="5102")fail("NFCE_TRIBUTACAO_NAO_SUPORTADA");
    return {ICMSSN102:{orig:l.origin,CSOSN:"102"}};
  };
  const zeros=keys=>Object.fromEntries(keys.map(k=>[k,"0.00"]));
  return {idLote:String(numero),indSinc:1,NFe:[{infNFe:{
    ide:{cUF:UF_CODES[e.uf],cNF:cnf,natOp:"VENDA DE MERCADORIA",mod:65,serie,nNF:numero,dhEmi:localIso(date,e.uf),tpNF:1,idDest:1,cMunFG:e.ibge,tpImp:4,tpEmis:motivoContingencia?9:1,tpAmb:2,finNFe:1,indFinal:1,indPres:1,procEmi:0,verProc:"PointVet-1",...(motivoContingencia?{dhCont:localIso(date,e.uf),xJust:motivoContingencia.trim()}: {})},
    emit:{CNPJCPF:e.cnpj,xNome:e.nome,xFant:e.fantasia||e.nome,enderEmit:{xLgr:e.rua,nro:e.numero,...(e.complemento?{xCpl:e.complemento}:{}),xBairro:e.bairro,cMun:e.ibge,xMun:e.cidade,UF:e.uf,CEP:e.cep,cPais:1058,xPais:"BRASIL"},IE:e.ie,CRT:s.crt},
    ...(s.recipient?{dest:{CNPJCPF:s.recipient,indIEDest:9}}:{}),
    det:s.items.map((l,i)=>({prod:{cProd:l.code,cEAN:l.gtin,xProd:i===0?"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL":l.name,NCM:l.ncm,...(l.cest?{CEST:l.cest}:{}),CFOP:l.cfop,uCom:l.u,qCom:l.q.toFixed(4),vUnCom:money(l.unit),vProd:money(l.gross),cEANTrib:l.gtin,uTrib:l.u,qTrib:l.q.toFixed(4),vUnTrib:money(l.unit),...(l.discount?{vDesc:money(l.discount)}:{}),indTot:1,...(l.rtc?{cAtivSN:l.rtc.cAtivSN}:{})},
      imposto:{ICMS:icms(l),PIS:{PISOutr:{CST:"99",vBC:"0.00",pPIS:"0.00",vPIS:"0.00"}},COFINS:{COFINSOutr:{CST:"99",vBC:"0.00",pCOFINS:"0.00",vCOFINS:"0.00"}},...(l.rtc?{IBSCBS:{CST:l.rtc.cst,cClassTrib:l.rtc.cClassTrib,gTribSN:{gIBSSN:{pIBSSN:l.rtc.aliquotaIbs,vIBSSN:money(l.rtc.ibs)},gCBSSN:{pCBSSN:l.rtc.aliquotaCbs,vCBSSN:money(l.rtc.cbs)}}}}:{})},...(l.rtc?{vItem:money(l.rtc.base)}:{})})),
    total:{ICMSTot:{...zeros(["vBC","vICMS","vICMSDeson","vFCP","vBCST","vST","vFCPST"]),vFCPSTRet:money(retainedFcp),vProd:money(gross),...zeros(["vFrete","vSeg"]),vDesc:money(discount),...zeros(["vII","vIPI","vIPIDevol","vPIS","vCOFINS","vOutro"]),vNF:money(s.total)},...(rtcTotals?{IBSCBSTot:rtcTotals,vNFTot:money(s.total)}:{})},
    transp:{modFrete:9},pag:{detPag:s.payments.map(p=>({tPag:p.code,vPag:money(p.value),...(["03","04"].includes(p.code)?{card:{tpIntegra:2}}:{})}))}
  }}]};
}
