const num=v=>Number(v)||0;
export const validSale=v=>["ABERTA","FINALIZADA"].includes(v.status);
export function saleSummary(rows){return rows.filter(validSale).reduce((r,v)=>({total:r.total+num(v.valorTotal),paid:r.paid+num(v.valorPago),open:r.open+Math.max(0,num(v.valorTotal)-num(v.valorPago))}),{total:0,paid:0,open:0});}
