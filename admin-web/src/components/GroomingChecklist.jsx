import { useId } from "react";
import { CheckCircle2, ClipboardCheck, AlertCircle, Clock3, UserRound } from "lucide-react";
import { formatDateTime } from "../lib/formatters.js";
import "./grooming-checklist.css";

export const questions=[
 {key:"alergico",label:"Animal alérgico?",details:"alergiaDescricao",prompt:"Descreva a alergia"},
 {key:"pulgas",label:"Pulga?"},
 {key:"carrapatos",label:"Carrapato?"},
 {key:"lesao",label:"Alguma lesão?",details:"lesaoDescricao",prompt:"Descreva onde está a lesão"},
 {key:"problemaSaude",label:"Algum problema de saúde?",details:"saudeDescricao",prompt:"Qual problema de saúde?"},
 {key:"quedaRecente",label:"Alguma queda recente?",details:"quedaDescricao",prompt:"Descreva como foi a queda"},
 {key:"agressivoReativoMedroso",label:"Animal agressivo, reativo ou medroso?"},
 {key:"emboloNo",label:"Embolo ou nó?"},
 {key:"itemDeixado",label:"Algum item deixado com o animal?",details:"itemDescricao",prompt:"Descreva qual item"},
];
export function emptyChecklist(){return {observacoes:""};}
export function checklistComplete(value){return questions.every(q=>typeof value?.[q.key]==="boolean"&&(!q.details||!value[q.key]||!!value[q.details]?.trim()));}
export default function GroomingChecklist({value,onChange,disabled=false,readOnly=false}){
 const uid=useId();
 const count=questions.filter(q=>typeof value?.[q.key]==="boolean"&&(!q.details||!value[q.key]||!!value[q.details]?.trim())).length;
 function answer(q,answer){onChange({...value,[q.key]:answer,...(q.details&&!answer?{[q.details]:""}:{})});}
 if(readOnly&&!value)return <section className="pv-intake"><div className="pv-intake-heading"><ClipboardCheck size={21}/><h3>Checklist de entrada</h3></div><div className="pv-intake-empty">Não há checklist registrado para esta OS. Atendimentos anteriores à implantação foram preservados.</div></section>;
 return <section className="pv-intake" aria-label={readOnly?"Checklist registrado":"Checklist obrigatório de entrada"}>
  <div className="pv-intake-heading"><ClipboardCheck size={22}/><div><h3>Checklist de entrada</h3><p>{readOnly?"Registro permanente desta ordem de serviço.":"Responda todas as perguntas antes de confirmar a entrada."}</p></div>{!readOnly&&<span className={`pv-intake-progress ${count===questions.length?"is-complete":""}`}>{count}/{questions.length}</span>}</div>
  {readOnly?<div className="pv-intake-recorded"><span><Clock3 size={15}/> {value.registradoEm?formatDateTime(value.registradoEm):"Data não informada"}</span>{value.usuarioNome&&<span><UserRound size={15}/> {value.usuarioNome}</span>}</div>:<div className="pv-intake-progressbar" role="progressbar" aria-label="Checklist respondido" aria-valuenow={count} aria-valuemin={0} aria-valuemax={questions.length}><span style={{width:100*count/questions.length+"%"}}/></div>}
  <div className="pv-intake-questions">{questions.map(q=>{
   const current=value?.[q.key];
   return <fieldset key={q.key} className={`pv-intake-question ${current===true?"has-yes":""}`} disabled={disabled}>
    <legend className="pv-intake-sr">{q.label}</legend><div className="pv-intake-question-row"><span aria-hidden="true" className="pv-intake-question-label">{q.label}</span>
    {readOnly?<span className={`pv-intake-answer ${current===true?"is-yes":current===false?"is-no":""}`}>{current===true?"Sim":current===false?"Não":"Não informado"}</span>:<div className="pv-intake-radios">{[true,false].map(v=><label key={String(v)} className={`pv-intake-radio ${current===v?"is-selected":""} ${v?"is-yes":"is-no"}`}><input type="radio" name={uid+"-"+q.key} value={v?"sim":"nao"} checked={current===v} required onChange={()=>answer(q,v)}/><span>{v?"Sim":"Não"}</span></label>)}</div>}</div>
    {current===true&&q.details&&(readOnly?<p className="pv-intake-description">{value[q.details]||"Descrição não registrada"}</p>:<label className="pv-intake-description-field"><span>{q.prompt} <small>Obrigatório</small></span><textarea required maxLength={2000} rows={2} value={value[q.details]||""} onChange={e=>onChange({...value,[q.details]:e.target.value})}/></label>)}
   </fieldset>;
  })}</div>
  {readOnly?<div className="pv-intake-observations"><strong>Observações</strong><p>{value.observacoes||"Nenhuma observação registrada."}</p></div>:<label className="pv-intake-description-field"><span>Observações <small>Opcional</small></span><textarea disabled={disabled} maxLength={4000} rows={3} value={value?.observacoes||""} placeholder="Informações adicionais relevantes à entrada do pet" onChange={e=>onChange({...value,observacoes:e.target.value})}/></label>}
  {!readOnly&&<div className={`pv-intake-validation ${count===questions.length?"is-complete":""}`}>{count===questions.length?<><CheckCircle2 size={17}/> Checklist completo</>:<><AlertCircle size={17}/> {questions.length-count} resposta(s) pendente(s).</>}</div>}
 </section>;
}
