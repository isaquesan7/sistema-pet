// Validation of the administrative customer profile; no registry/existence check.
export const digits = value => String(value ?? "").replace(/\D/g, "");
const documentChars = value => /^[0-9.\-\/\s]+$/.test(String(value ?? ""));
const phoneChars = value => /^[0-9()\-\s]+$/.test(String(value ?? ""));
export function validDocument(value) {
  if (!documentChars(value)) return false;
  const d=digits(value);
  if (!/^\d{11}$|^\d{14}$/.test(d)||/^(\d)\1+$/.test(d)) return false;
  const check=(base,weights,cpf=false)=>{const sum=[...base].reduce((a,n,i)=>a+Number(n)*weights[i],0),r=sum%11;return cpf?(r<2?0:11-r):(r<2?0:11-r);};
  if(d.length===11){const a=check(d.slice(0,9),[10,9,8,7,6,5,4,3,2],true);const b=check(d.slice(0,10),[11,10,9,8,7,6,5,4,3,2],true);return d.endsWith(`${a}${b}`);}
  const a=check(d.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2]);const b=check(d.slice(0,13),[6,5,4,3,2,9,8,7,6,5,4,3,2]);return d.endsWith(`${a}${b}`);
}
export function validPhone(value) {
  if(!phoneChars(value))return false;
  const d=digits(value);
  return /^[1-9][1-9](?:[2-5]\d{7}|9\d{8})$/.test(d);
}
export function validBirth(value, now=new Date()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value??"")))return false;
  const date=new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value&&value>="1900-01-01"&&value<=now.toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"});
}
export function registrationErrors(form,now=new Date()){
  const errors={};
  if(String(form.nome??"").trim().length<2)errors.nome="Informe o nome completo.";
  if(!validDocument(form.cpfCnpj))errors.cpfCnpj="Informe um CPF ou CNPJ numérico com dígitos verificadores válidos.";
  if(digits(form.cpfCnpj).length!==14&&!validBirth(form.dataNascimento,now))errors.dataNascimento="Informe uma data de nascimento válida.";
  else if(form.dataNascimento&&!validBirth(form.dataNascimento,now))errors.dataNascimento="Informe uma data de nascimento válida.";
  if(!validPhone(form.whatsapp))errors.whatsapp="Informe WhatsApp/celular válido com DDD.";
  if(form.telefone&&!validPhone(form.telefone))errors.telefone="Informe telefone válido com DDD.";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.email??"").trim()))errors.email="Informe um e-mail válido.";
  if(form.cep&&(!/^[0-9\-\s]+$/.test(form.cep)||digits(form.cep).length!==8))errors.cep="Informe um CEP de 8 dígitos.";
  return errors;
}
export function phoneMask(value){const d=digits(value).slice(0,11);if(d.length<=2)return d;if(d.length<=6)return `(${d.slice(0,2)}) ${d.slice(2)}`;const split=d.length===11?7:6;return `(${d.slice(0,2)}) ${d.slice(2,split)}-${d.slice(split)}`;}
export function documentMask(value){const d=digits(value).slice(0,14);if(d.length<=11)return d.replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3}\.\d{3})(\d)/,'$1.$2').replace(/(\.\d{3})(\d{1,2})$/,'$1-$2');return d.replace(/^(\d{2})(\d)/,'$1.$2').replace(/^(\d{2}\.\d{3})(\d)/,'$1.$2').replace(/^(\d{2}\.\d{3}\.\d{3})(\d)/,'$1/$2').replace(/(\/\d{4})(\d)/,'$1-$2');}
export function cepMask(value){return digits(value).slice(0,8).replace(/^(\d{5})(\d)/,'$1-$2');}
// Never overwrite a manually changed field when a delayed lookup arrives.
export function mergeCepAddress(current,initial,result){if(digits(current.cep)!==result.cep)return current;const next={...current};for(const key of ['logradouro','bairro','cidade','estado'])if(current[key]===initial[key]&&result[key])next[key]=result[key];return next;}
