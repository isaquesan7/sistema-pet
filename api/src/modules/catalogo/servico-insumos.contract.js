const integerUnits = new Set(["UNIDADE","PACOTE","CAIXA","GRAMA"]);
export const money = n => Math.round((Number(n)+Number.EPSILON)*100)/100;
export const quantityMillis = value => {
 const n=Number(value), m=Math.round(n*1000);
 if(!Number.isSafeInteger(m)||m<=0||m>99999999999999||Math.abs(n-m/1000)>1e-8)throw Error("INSUMO_QUANTIDADE_INVALIDA");
 return m;
};
export function validateSupplyQuantity(unit,value){
 const m=quantityMillis(value);
 if(integerUnits.has(unit)&&m%1000)throw Error("INSUMO_QUANTIDADE_INVALIDA");
 return m/1000;
}
export function compositionCost(lines,quantity=1){
 if(!Number.isInteger(quantity)||quantity<=0)throw Error("QUANTIDADE_SERVICO_INTEIRA");
 return money(lines.reduce((sum,line)=>sum+Number(line.quantidade)*quantity*Number(line.produto.custoMedio),0));
}
const normalize=value=>String(value||"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
export function isApplicationProduct(item){
 const category=normalize(item?.categoria?.nome);
 return item?.categoria?.tipo==="PRODUTO"&&item.categoria.ativo&&/^(vacina(s)?|vermifugo(s)?)$/.test(category);
}
