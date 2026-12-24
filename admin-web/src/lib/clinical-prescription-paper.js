import {formulaLabel} from "./clinical-prescription.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const val=v=>esc(v||"Não informado");
export function safeBrandUrl(v){
 try{const u=new URL(v);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}
}
export function brandAccent(v){
 if(!/^#[\da-f]{6}$/i.test(v||""))return "#6551c8";
 const rgb=[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
 // Darken the brand only as needed for legible text on white.
 const luminance=xs=>xs.map(v=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
 let out=rgb;while(luminance(out)>.17)out=out.map(c=>Math.floor(c*.9));
 return "#"+out.map(c=>c.toString(16).padStart(2,"0")).join("");
}
const icons={
 person:'<circle cx="12" cy="8" r="3"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 pet:'<circle cx="5" cy="8" r="2"/><circle cx="10" cy="5" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="20" cy="8" r="2"/><path d="M12 10c-3 0-7 4-7 7a3 3 0 0 0 4 3l3-1 3 1a3 3 0 0 0 4-3c0-3-4-7-7-7Z"/>',
 pill:'<path d="M5 19a6 6 0 0 1 0-8l6-6a6 6 0 0 1 8 8l-6 6a6 6 0 0 1-8 0Z"/><path d="m8 8 8 8"/>',
 note:'<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h6"/>'
};
const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const line=(label,value)=>value?'<div><b>'+esc(label)+':</b> '+esc(value)+'</div>':"";
const fact=(label,value)=>value?'<div class="rx-fact"><small>'+esc(label)+':</small> <strong>'+esc(value)+'</strong></div>':"";
export function prescriptionMarkup(snapshot,{draft=false,copy="",recordHtml,textOf,dateFmt,dateOnly,sex}){
 const {empresa:e,tutor:t,pet:p,profissional:v}=snapshot.identificacao;
 const url=safeBrandUrl(e.marca?.logoUrl),accent=brandAccent(e.marca?.corPrimaria);
 const image=klass=>url?'<img class="'+klass+'" src="'+esc(url)+'" alt="" referrerpolicy="no-referrer">':"";
 let previous=null;
 const meds=snapshot.itens.map((item,i)=>{
  const route=item.via!==previous?'<h3 class="rx-route">'+icon("pill")+' '+val(item.via)+'</h3>':"";previous=item.via;
  return route+'<div class="rx-med"><div class="rx-med-top"><strong>'+String(i+1).padStart(2,"0")+'. '+val(item.medicamento)+'</strong><span>'+esc(formulaLabel(item.formula))+'</span></div><div class="rx-facts">'+fact("Quantidade",item.quantidade)+fact("Concentração",item.concentracao)+fact("Dose",item.dose)+fact("Frequência",item.frequencia)+fact("Duração",item.duracao)+'</div><div class="rx-instructions"><small>Posologia e instruções de uso:</small> <p>'+val(item.orientacao)+'</p></div></div>';
 }).join("");
 return '<article class="pv-paper paper-rx-v2" style="--rx-accent:'+accent+'">'+image("rx-watermark")+'<div class="rx-body"><header class="rx-header"><div class="rx-brand">'+image("rx-logo")+'<div><h2>'+val(e.nome)+'</h2><div>'+val(e.razaoSocial)+' · CNPJ '+val(e.cnpj)+'</div><div>Registro do estabelecimento: '+val(e.registroCrmv)+'</div>'+line("Endereço",e.endereco)+line("Telefone",e.telefone)+line("E-mail",e.email)+'</div></div><div class="rx-date">'+esc(draft?"Data prevista":"Emissão")+'<strong>'+esc(dateFmt(snapshot.emitidoEm))+'</strong>'+(draft?'<span class="rx-draft">Prévia · Não emitida</span>':copy?'<span>'+esc(copy)+'</span>':"")+'</div></header><div class="rx-title"><h1>Receituário veterinário</h1>'+(snapshot.titulo==="Receituário simples"?'<span class="rx-title-type">Simples</span>':snapshot.titulo?'<span class="rx-title-type">'+esc(snapshot.titulo)+'</span>':"")+'</div><h3 class="rx-section-title">'+icon("pet")+' Identificação</h3><div class="rx-identities"><section><h3>'+icon("person")+' Responsável pelo animal</h3><strong>'+val(t.nome)+'</strong>'+line("CPF",t.cpf)+line("Contato",t.telefone)+line("Endereço",t.endereco)+'</section><section><h3>'+icon("pet")+' Paciente</h3><strong>'+val(p.nome)+' <span>· '+val(p.especie)+'</span></strong>'+line("Raça",p.raca)+line("Sexo",sex(p.sexo))+line("Peso no atendimento",p.peso?p.peso+" kg":null)+(p.nascimento?line("Nascimento",dateOnly(p.nascimento)):line("Idade",p.idadeInformada))+line("Pelagem",p.cor)+line("Microchip",p.microchip)+'</section></div><h3 class="rx-section-title">'+icon("pill")+' Prescrição</h3>'+meds+(textOf(snapshot.orientacoes)?'<h3 class="rx-section-title">'+icon("note")+' Informações complementares</h3><div class="paper-rich rx-notes">'+recordHtml(snapshot.orientacoes)+'</div>':"")+'<footer class="rx-sign"><div class="rx-stamp-area" aria-hidden="true"></div><div class="rx-sign-line"></div><strong>'+val(v.nome)+'</strong><div>'+val(v.crmv)+'</div><small>Assinatura e carimbo do médico-veterinário</small>'+(copy.startsWith("2ª")?'<div class="rx-receipt">Recebimento pelo responsável: ____________________________________</div>':"")+'</footer><div class="rx-credit">Gerado pelo sistema PointVet</div></div></article>';
}
