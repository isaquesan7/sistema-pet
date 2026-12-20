// A small, bounded rich-text document format, not arbitrary HTML.
// Browser content is normalized to whitelisted tags and literal text.
const tags = new Set(["p","div","h2","h3","h4","strong","em","u","s","ul","ol","li","blockquote","br","table","thead","tbody","tr","th","td","a"]);
export function validClinicalRecord(doc) {
 if (!doc || typeof doc!=="object" || Array.isArray(doc) || doc.version!==1 || !Array.isArray(doc.children) || Object.keys(doc).some(k=>!["version","children"].includes(k))) return false;
 let count=0,chars=0;
 function valid(node,depth){
  if (++count>3000||depth>16||!node||typeof node!=="object"||Array.isArray(node))return false;
  if(node.t==="text"){if(Object.keys(node).some(k=>!["t","v"].includes(k))||typeof node.v!=="string")return false;chars+=node.v.length;return chars<=100000;}
  if(!tags.has(node.t)||Object.keys(node).some(k=>!["t","c",...(node.t==="a"?["href"]:[])].includes(k))||!Array.isArray(node.c))return false;
  if(node.t==="a"){
   if(typeof node.href!=="string"||node.href.length>2048)return false;
   try{const url=new URL(node.href);if(!["https:","http:"].includes(url.protocol)||url.username||url.password)return false;}catch{return false;}
  }
  if(node.t==="br"&&node.c.length)return false;
  return node.c.every(x=>valid(x,depth+1));
 }
 return doc.children.every(x=>valid(x,0))&&JSON.stringify(doc).length<=200000;
}

export function assertClinicalRevision(atendimento, versaoProntuario) {
 if(atendimento.status==="FINALIZADO"||atendimento.status==="CANCELADO")throw Error("ATENDIMENTO_ENCERRADO");
 if(versaoProntuario!==undefined&&new Date(versaoProntuario).getTime()!==new Date(atendimento.updatedAt).getTime())throw Error("PRONTUARIO_DESATUALIZADO");
}
