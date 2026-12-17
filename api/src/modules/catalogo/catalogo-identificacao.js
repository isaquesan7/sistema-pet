// Server-owned catalogue identifiers and normalization of persisted brand names.
import { randomUUID } from "node:crypto";

export function gerarCodigoInterno(tipo) {
  const prefixo=tipo==="PRODUTO"?"PRD":"SRV";
  return prefixo+"-"+randomUUID().replaceAll("-","").slice(0,16).toUpperCase();
}

export function codigoEfetivo({tipo,informado,atual}) {
  return informado?.trim() || atual?.trim() || gerarCodigoInterno(tipo);
}

export function consolidarMarcas(rows) {
  const marcas=new Map();
  for(const row of rows){
    const marca=row.marca?.trim();
    if(marca&&!marcas.has(marca.toLocaleLowerCase("pt-BR")))marcas.set(marca.toLocaleLowerCase("pt-BR"),marca);
  }
  return [...marcas.values()].sort((a,b)=>a.localeCompare(b,"pt-BR"));
}
