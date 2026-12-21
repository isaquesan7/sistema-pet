// The SDK's unauthorized DANFE path inserts a fictitious protocol. Render a
// separate two-copy homologation-only document from the signed XML instead.
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
const pay={"01":"Dinheiro","02":"Cheque","03":"Cartão de crédito","04":"Cartão de débito","05":"Crédito loja","17":"Pix","99":"Outros"};
const money=v=>Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const fail=()=>{throw Error("NFCE_XML_INVALIDO")};
export async function renderContingencyDanfe(nfe,key){
  const {ide,emit,det,total,pag,dest}=nfe.infNFe;
  const items=Array.isArray(det)?det:[det],payments=Array.isArray(pag.detPag)?pag.detPag:[pag.detPag];
  if(!items.length||items.length>300||!payments.length||payments.length>100||ide.tpEmis!=="9"||ide.tpAmb!=="2")fail();
  const qr=await QRCode.toBuffer(nfe.infNFeSupl.qrCode,{errorCorrectionLevel:"M",margin:4,width:480});
  const width=226.772,margin=8,w=width-2*margin;
  const d=new PDFDocument({autoFirstPage:false,margin:0,compress:false});
  const chunks=[];const complete=new Promise((resolve,reject)=>{d.on("data",c=>chunks.push(c));d.on("end",()=>resolve(Buffer.concat(chunks)));d.on("error",reject)});
  const rows=copy=>[
    [emit.xNome,10,true,"center"],["CNPJ: "+emit.CNPJ+" · IE: "+emit.IE,8,false,"center"],
    [[emit.enderEmit.xLgr,emit.enderEmit.nro,emit.enderEmit.xBairro,emit.enderEmit.xMun,emit.enderEmit.UF].join(", "),8,false,"center"],
    ["DANFE NFC-e — Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica",8,true,"center"],
    ["EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL",9,true,"center"],
    ["EMITIDA EM CONTINGÊNCIA",10,true,"center"],["Pendente de autorização",9,true,"center"],
    ["Código / Descrição / Quantidade / Valor (R$)",8,true,"left"],
    ...items.flatMap(({prod:p})=>[[p.cProd+" — "+p.xProd,8,true,"left"],[p.qCom+" "+p.uCom+" × "+money(p.vUnCom)+" = "+money(p.vProd)+(p.vDesc?" | Desc. "+money(p.vDesc):""),8,false,"left"]]),
    ["Quantidade total de itens: "+items.length,8,false,"left"],["Valor dos produtos: R$ "+money(total.ICMSTot.vProd),8,false,"left"],
    ["Desconto: R$ "+money(total.ICMSTot.vDesc),8,false,"left"],["Valor a pagar: R$ "+money(total.ICMSTot.vNF),10,true,"left"],
    ...payments.map(p=>[(pay[p.tPag]||"Forma "+p.tPag)+": R$ "+money(p.vPag),8,false,"left"]),
    ...(pag.vTroco?[["Troco: R$ "+money(pag.vTroco),8,false,"left"]]:[]),
    ["Consulte pela chave de acesso em",8,true,"center"],[nfe.infNFeSupl.urlChave,7,false,"center"],[key.match(/.{1,4}/g).join(" "),8,false,"center"],
    [dest?.CPF?"Consumidor — CPF "+dest.CPF:"Consumidor não identificado",8,false,"center"],
    ["NFC-e nº "+ide.nNF+" · Série "+ide.serie,9,true,"center"],[ide.dhEmi+" · "+copy,8,false,"center"],
    ["EMITIDA EM CONTINGÊNCIA",10,true,"center"],["Pendente de autorização",9,true,"center"],
    ...(total.ICMSTot.vTotTrib?[["Tributos totais incidentes: R$ "+money(total.ICMSTot.vTotTrib),8,false,"center"]]:[]),
    ...(nfe.infNFe.infAdic?.infCpl?[[nfe.infNFe.infAdic.infCpl,8,false,"left"]]:[])
  ];
  for(const copy of ["Via do consumidor","Via do estabelecimento"]){
    const list=rows(copy); d.font("Helvetica");
    // Height measured from exactly the font, width and line gap used below.
    let h=margin*2+105;
    for(const [t,size,bold] of list){d.font(bold?"Helvetica-Bold":"Helvetica").fontSize(size);h+=d.heightOfString(t,{width:w,lineGap:1})+4;}
    if(h>14000)fail();
    d.addPage({size:[width,h],margin:0});
    let y=margin;
    for(const [t,size,bold,align] of list){
      d.font(bold?"Helvetica-Bold":"Helvetica").fontSize(size);
      const height=d.heightOfString(t,{width:w,lineGap:1});
      d.text(t,margin,y,{width:w,lineGap:1,align});y+=height+4;
    }
    d.image(qr,(width-96)/2,y+2,{width:96,height:96});
  }
  d.end();return complete;
}
