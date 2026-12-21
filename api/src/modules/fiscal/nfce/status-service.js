import {parseStringPromise,processors} from "xml2js";
const fail=()=>{throw Error("NFCE_STATUS_INVALIDO");};
export const STATUS_XML='<consStatServ xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>2</tpAmb><cUF>29</cUF><xServ>STATUS</xServ></consStatServ>';
// NT 2016.002: standard SOAP output nfeResultMsg. Narrowly parse the result; never return raw messages or XML to the browser.
export async function parseStatusResponse(raw){
  if(typeof raw!=="string"||raw.length>4_000_000||/<!DOCTYPE|<!ENTITY/i.test(raw))fail();
  let parsed;
  try{parsed=await parseStringPromise(raw,{explicitArray:false,tagNameProcessors:[processors.stripPrefix]});}catch{fail();}
  const result=parsed.Envelope?.Body?.nfeResultMsg?.retConsStatServ;
  if(!result||Array.isArray(result)||String(result.tpAmb)!=="2"||String(result.cUF)!=="29"||!/^\d{3}$/.test(String(result.cStat)))fail();
  return {ambiente:"HOMOLOGACAO",uf:"BA",cStat:Number(result.cStat)};
}
