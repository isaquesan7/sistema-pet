import { createHash } from "node:crypto";

export const categoryName = name => String(name||"").normalize("NFD").replace(/\p{Diacritic}/gu,"").trim().toLowerCase();
export const matchesApplicationCategory = (category, kind) => Boolean(category?.ativo && category.tipo==="PRODUTO" && (kind==="VACINA"?["vacina","vacinas"]:["vermifugo","vermifugos"]).includes(categoryName(category.nome)));
export const applicationHash = (body) => createHash("sha256").update(JSON.stringify(body)).digest("hex");
export function brazilDay(value = new Date()) {
 return new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(value);
}
export function clinicalDate(value) {
 if(!value)return null;
 const date=new Date(value+"T00:00:00.000Z");
 if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==value)throw Error("DATA_APLICACAO_INVALIDA");
 return date;
}
export function validateAppliedDates(input,now=new Date()){
 const at=input.aplicadaEm?new Date(input.aplicadaEm):now;
 if(!Number.isFinite(+at)||at>new Date(+now+60000))throw Error("DATA_APLICACAO_INVALIDA");
 const validity=clinicalDate(input.dataValidade),next=clinicalDate(input.proximaDose);
 if(validity&&validity.toISOString().slice(0,10)<brazilDay(at))throw Error("LOTE_VENCIDO");
 if(next&&next.toISOString().slice(0,10)<=brazilDay(at))throw Error("DATA_APLICACAO_INVALIDA");
 return {at,validity,next};
}
