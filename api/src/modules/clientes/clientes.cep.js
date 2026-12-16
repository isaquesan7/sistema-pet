// Only the CEP is sent to the external postal lookup. No customer data or credentials.
const states=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
export async function consultarCep(cep,{fetcher=fetch}={}){
 if(!/^\d{8}$/.test(cep))throw new Error('CEP_INVALIDO');
 let data;
 try{
  const response=await fetcher(`https://viacep.com.br/ws/${cep}/json/`,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(4500),redirect:'error'});
  if(!response.ok)throw new Error('CEP_SERVICO_INDISPONIVEL');
  data=await response.json();
 }catch{throw new Error('CEP_SERVICO_INDISPONIVEL');}
 if(data?.erro===true||data?.erro==='true')throw new Error('CEP_NAO_ENCONTRADO');
 if(String(data?.cep??'').replace(/\D/g,'')!==cep||!states.has(data?.uf)||!data?.localidade)throw new Error('CEP_SERVICO_INDISPONIVEL');
 return {cep,logradouro:String(data.logradouro??'').slice(0,200),bairro:String(data.bairro??'').slice(0,150),cidade:String(data.localidade).slice(0,150),estado:data.uf};
}
