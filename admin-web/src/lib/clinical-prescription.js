// Formatting only: never infer a prescription, dosage, interval or duration.
export const FORMULA_LABELS=Object.freeze({FARMACIA:"Farmácia",FARMACIA_HUMANA:"Farmácia humana",FARMACIA_VETERINARIA:"Farmácia veterinária",MANIPULADA:"Fórmula manipulada"});
export const formulaLabel=value=>FORMULA_LABELS[value]||"Farmácia";
export const CUSTOM="__custom";
export const QUANTITY_UNITS=["unidade(s)","comprimido(s)","cápsula(s)","drágea(s)","caixa(s)","frasco(s)","ampola(s)","bisnaga(s)","sachê(s)","envelope(s)","cartela(s)","seringa(s)","dose(s)","g","mg","µg","kg","mL","L","UI"];
export const ROUTES=["Oral","Tópica","Otológica (auditiva)","Oftálmica","Intranasal","Inalatória","Subcutânea","Intramuscular","Intravenosa","Intradérmica","Retal","Transdérmica","Vaginal"];
export const CONCENTRATION_UNITS=["mg/mL","mg/g","mg/comprimido","mg/cápsula","µg/mL","µg/g","g/L","g/100 mL","%","UI/mL","UI/g","mg","g","µg","UI"];
export const DOSE_UNITS=["mg","g","µg","mL","gota(s)","comprimido(s)","cápsula(s)","dose(s)","UI","mg/kg","µg/kg","mL/kg","UI/kg"];
export const DURATION_UNITS=["hora(s)","dia(s)","semana(s)","mês(es)"];
export const DURATION_MODES=["Uso contínuo","Dose única","Conforme orientação"];
export const FREQUENCIES=["1 vez ao dia","2 vezes ao dia","3 vezes ao dia","4 vezes ao dia","A cada","Vezes por período","Dose única","Conforme orientação"];
export const blankStructuredMedication=()=>({
 quantidadeValor:"",quantidadeUnidade:"",quantidadeOutra:"",via:"",viaOutra:"",
 concentracaoValor:"",concentracaoUnidade:"",concentracaoOutra:"",
 doseValor:"",doseUnidade:"",doseOutra:"",frequencia:"",frequenciaValor:"",frequenciaPeriodo:"",frequenciaOutra:"",
 duracaoValor:"",duracaoUnidade:"",duracaoOutra:""
});
export const numericDraft=v=>/^\d{0,9}(?:[,.]\d{0,8})?$/.test(v);
const numberText=(v,label,integer=false)=>{
 if(!/^\d{1,9}(?:[,.]\d{1,8})?$/.test(v)||Number(v.replace(",","."))<=0||(integer&&!/^\d+$/.test(v)))throw Error(label+": informe um número "+(integer?"inteiro ":"")+"maior que zero.");
 return v.replace(".",",");
};
const unitText=(value,unit)=>{
 const singular=Number(value.replace(",","."))===1;
 if(unit==="mês(es)")return singular?"mês":"meses";
 if(unit.endsWith("(s)"))return unit.slice(0,-3)+(singular?"":"s");
 return unit;
};
const clean=v=>String(v??"").trim();
function custom(v,label){const t=clean(v);if(!t)throw Error(label+": descreva a opção personalizada.");return t;}
function pair(item,key,label,required=false,standalone=[]){
 const unit=item[key+"Unidade"], value=item[key+"Valor"], other=item[key+"Outra"];
 if(unit===CUSTOM){const t=custom(other,label);return key==="quantidade"?numberText(value,label)+" "+t:t;}
 if(standalone.includes(unit))return unit;
 if(!unit&&!value&&!required)return "";
 if(!unit)throw Error(label+": selecione a unidade.");
 const n=numberText(value,label);return n+" "+unitText(n,unit);
}
export function serializeMedication(item){
 const medicamento=clean(item.medicamento),orientacao=clean(item.orientacao);
 if(!medicamento)throw Error("Informe o medicamento ou fórmula.");
 if(!["FARMACIA_HUMANA","FARMACIA_VETERINARIA","MANIPULADA"].includes(item.formula))throw Error("Selecione o tipo de farmácia ou fórmula manipulada.");
 const quantidade=pair(item,"quantidade","Quantidade",true);
 const via=item.via===CUSTOM?custom(item.viaOutra,"Via de administração"):item.via;
 if(!via)throw Error("Selecione a via de administração.");
 const concentracao=pair(item,"concentracao","Concentração");
 const dose=pair(item,"dose","Dose");
 let frequencia=item.frequencia;
 if(frequencia===CUSTOM)frequencia=custom(item.frequenciaOutra,"Frequência");
 else if(["A cada","Vezes por período"].includes(frequencia)){
  const n=numberText(item.frequenciaValor,"Frequência",frequencia==="Vezes por período");
  if(!item.frequenciaPeriodo)throw Error("Frequência: selecione o período.");
  frequencia=frequencia==="A cada"?"A cada "+n+" "+unitText(n,item.frequenciaPeriodo):n+(Number(n)===1?" vez por ":" vezes por ")+item.frequenciaPeriodo;
 }
 const duracao=pair(item,"duracao","Duração",false,DURATION_MODES);
 if(!orientacao)throw Error("Informe a posologia e as instruções de uso.");
 return {itemCatalogoId:item.itemCatalogoId||null,medicamento,formula:item.formula,quantidade,via,concentracao,dose,frequencia,duracao,orientacao};
}
