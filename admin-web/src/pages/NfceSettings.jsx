import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {AlertTriangle,CheckCircle2,KeyRound,LockKeyhole,ReceiptText,RefreshCw,Save,ShieldCheck,Store,Upload,Power,Settings2,Server} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import StyledSelect from "../components/StyledSelect.jsx";
import {formatDateTime} from "../lib/formatters.js";

const maxBytes=2_000_000;
function encodeFile(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result).split(",")[1]);
  reader.onerror=()=>reject(new Error("Não foi possível ler o certificado."));
  reader.readAsDataURL(file);
 });
}
export default function NfceSettings({companyId,onGeneralSettings}){
 const qc=useQueryClient();
 const query=useQuery({queryKey:["nfce-settings",companyId],enabled:!!companyId,queryFn:async()=>(await api.get("/fiscal/nfce/configuracao",{expectedCompanyId:companyId})).data});
 const data=query.data;
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(null),[sefazStatus,setSefazStatus]=useState(null);
 const [file,setFile]=useState(null),[senha,setSenha]=useState(""),[idCsc,setIdCsc]=useState(""),[token,setToken]=useState("");
 const fileInput=useRef(null);
 const [caixaId,setCaixaId]=useState(""),[serie,setSerie]=useState(""),[ultimo,setUltimo]=useState("0");
 const [mode,setMode]=useState(null);
 const activeMode=mode??(data?.crt===4&&data?.meiSobDemanda?"MANUAL":data?.emissaoAutomaticaVenda?"AUTO":"MANUAL");
 const readyRegime=[1,4].includes(data?.crt)&&data?.ambiente==="HOMOLOGACAO";
 const validCert=data?.credencial&&new Date(data.credencial.certificadoValidoAte)>new Date();
 const activeSeries=(data?.series||[]).filter(s=>s.ativo&&s.ultimoNumeroNfce<999999999&&data.caixas.some(c=>c.id===s.caixaId));
 const availableCash=(data?.caixas||[]).filter(c=>!(data?.series||[]).some(s=>s.caixaId===c.id));
 const readOnly=!data?.disponivel||data?.habilitada||busy;
 const readyInfra=data?.emitenteCompleto&&data?.armazenamentoConfigurado&&data?.criptografiaConfigurada;
 const headers={expectedCompanyId:companyId,timeout:65_000};
 async function action(fn,message){
  if(busy)return;
  setBusy(true);setNotice(null);
  try{
   await fn();
   setNotice({tone:"success",text:message});
   await query.refetch();
   for(const key of ["fiscal-summary","fiscal-config","fiscal-sales","fiscal-documents"])qc.invalidateQueries({queryKey:[key,companyId]});
  }catch(e){setNotice({tone:"error",text:getApiErrorMessage(e)});}
  finally{setBusy(false);}
 }
 async function upload(e){
  e.preventDefault();
  if(!file||file.size>maxBytes||!file.name.toLowerCase().endsWith(".pfx")||!/^\d{1,6}$/.test(idCsc)||!token.trim())return;
  // The secret is never persisted in local storage or React Query's mutation cache.
  await action(async()=>{
   setSefazStatus(null);
   try{const pfxBase64=await encodeFile(file);await api.put("/fiscal/nfce/credencial",{uf:"BA",pfxBase64,senha,idCsc,tokenCsc:token.trim()},headers);}
   finally{setFile(null);setSenha("");setToken("");setIdCsc("");if(fileInput.current)fileInput.current.value="";}
  },"Certificado e CSC de homologação salvos com segurança.");
 }
 function saveSeries(e){
  e.preventDefault();
  if(!caixaId||!/^\d{1,3}$/.test(serie)||Number(serie)>889||!/^\d{1,9}$/.test(ultimo))return;
  action(async()=>{await api.post("/fiscal/nfce/series",{caixaId,serieNfce:Number(serie),ultimoNumeroNfce:Number(ultimo)},headers);setCaixaId("");setSerie("");setUltimo("0");},"Série cadastrada para este caixa.");
 }
 async function testSefaz(){
  if(busy||!data?.disponivel||!validCert)return;
  setBusy(true);setSefazStatus(null);setNotice(null);
  try{const r=await api.post("/fiscal/nfce/status-sefaz",{},headers);setSefazStatus(r.data.status);}
  catch(e){setNotice({tone:"error",text:getApiErrorMessage(e)});}
  finally{setBusy(false);}
 }
 function changeEnabled(habilitada){
  action(()=>api.put("/fiscal/nfce/configuracao",{habilitada,meiSobDemanda:activeMode==="MANUAL",emissaoAutomaticaVenda:activeMode==="AUTO"},headers),habilitada?"Piloto habilitado para NFC-e de homologação.":"Piloto desativado. Documentos já em processamento podem concluir.");
 }
 if(query.isLoading)return <section className="panel admin-empty"><RefreshCw size={22}/>Carregando configuração NFC-e...</section>;
 if(query.isError)return <InlineNotice tone="error">{getApiErrorMessage(query.error)}</InlineNotice>;
 if(!data)return null;
 return <div className="nfce-settings">
  <section className="panel nfce-intro">
   <div className="nfce-section-title"><span className="settings-section__icon"><ReceiptText size={22}/></span><div><h2>NFC-e nativa</h2><p>Modelo 65 · SEFAZ-BA · Configuração exclusiva do CNPJ selecionado</p></div><span className={"admin-status "+(data.habilitada?"success":"warning")}>{data.habilitada?"Piloto habilitado":"Desativada"}</span></div>
   <div className="nfce-pilot-notice"><ShieldCheck size={19}/><div><strong>Ambiente de homologação</strong><p>Documentos sem valor fiscal. A emissão oficial em produção permanece bloqueada.</p></div></div>
   {data.crt===1&&<InlineNotice tone="warning">Configure IBS/CBS na aba Configuração e confirme a tributação de cada produto. O perfil de 2027 ainda depende de liberação específica em homologação. Consultas e cancelamentos anteriores permanecem disponíveis.</InlineNotice>}
   {!data.disponivel&&<InlineNotice tone="warning">O piloto ainda não foi autorizado para este CNPJ no servidor. Você pode consultar a configuração, mas cadastrar credenciais e habilitar a emissão está bloqueado.</InlineNotice>}
   {data.disponivel&&!data.emissaoDisponivel&&<InlineNotice tone="info">Preparação liberada: cadastre credenciais, série e teste a conexão. A transmissão permanece bloqueada no servidor.</InlineNotice>}
   {notice&&<InlineNotice tone={notice.tone}>{notice.text}</InlineNotice>}
   <div className="nfce-readiness">
    <Check label="Regime tributário" done={readyRegime} details={data.crt===4?"MEI · CRT 4":data.crt===1?"Simples Nacional · CRT 1":"Configure MEI ou Simples Nacional"}/>
    <Check label="Certificado A1 e CSC" done={validCert} details={validCert?"Credencial cadastrada e não vencida":"Aguardando credencial válida"}/>
    <Check label="Série por caixa" done={activeSeries.length>0} details={activeSeries.length+" caixa(s) disponível(is)"}/>
    <Check label="Dados do emitente" done={data.emitenteCompleto} details={data.emitenteCompleto?"CNPJ, inscrição estadual, endereço e município":"Complete os dados fiscais da empresa"}/>
    <Check label="Criptografia" done={data.criptografiaConfigurada} details={data.criptografiaConfigurada?"Chave configurada":"Aguardando configuração segura no servidor"}/>
    <Check label="Armazenamento fiscal" done={data.armazenamentoConfigurado} details={data.armazenamentoConfigurado?"Configuração presente":"Aguardando configuração do servidor"}/>
   </div>
   <button className="secondary-button" onClick={onGeneralSettings} type="button"><Settings2 size={15}/> Configuração geral do CNPJ</button>
  </section>
  <section className="panel nfce-section">
   <div className="nfce-section-title"><span className="settings-section__icon"><KeyRound size={20}/></span><div><h2>Certificado digital e CSC</h2><p>Envie o arquivo A1 e informe as credenciais da SEFAZ para homologação.</p></div></div>
   {data.credencial&&<div className="nfce-cert-meta"><LockKeyhole size={18}/><div><strong>Certificado cadastrado</strong><small>Validade: {formatDateTime(data.credencial.certificadoValidoAte)} · ID CSC: {data.credencial.idCsc}</small></div><span className={"badge badge--"+(validCert?"success":"danger")}>{validCert?"Válido por data":"Vencido"}</span></div>}
   <form onSubmit={upload} className="nfce-form">
    <FormField label="Certificado digital A1 (.pfx)" className="fiscal-wide"><div className="nfce-upload"><Upload size={22}/><span><strong>{file?.name||"Selecionar certificado"}</strong><small>Arquivo .pfx, até 2 MB</small></span><input ref={fileInput} aria-label="Selecionar certificado A1" type="file" accept=".pfx,application/x-pkcs12" disabled={readOnly} onChange={e=>{const f=e.target.files?.[0];if(f&&(f.size>maxBytes||!f.name.toLowerCase().endsWith(".pfx"))){setFile(null);e.target.value="";setNotice({tone:"error",text:"Selecione um arquivo .pfx de até 2 MB."});}else setFile(f||null);}}/></div></FormField>
    <FormField label="Senha do certificado"><input className="form-control" type="password" autoComplete="off" maxLength={256} value={senha} onChange={e=>setSenha(e.target.value)} disabled={readOnly}/></FormField>
    <FormField label="Identificador CSC"><input className="form-control" inputMode="numeric" maxLength={6} value={idCsc} onChange={e=>setIdCsc(e.target.value.replace(/\D/g,""))} disabled={readOnly} required/></FormField>
    <FormField label="Token CSC de homologação" className="fiscal-wide"><input className="form-control" type="password" autoComplete="off" maxLength={100} value={token} onChange={e=>setToken(e.target.value)} disabled={readOnly} required/></FormField>
    <div className="nfce-actions fiscal-wide"><small><LockKeyhole size={14}/> Senha e token não serão exibidos novamente.</small><button className="primary-button" type="submit" disabled={readOnly||!file||!idCsc||!token.trim()}><Save size={16}/> {busy?"Aguarde...":"Salvar credenciais"}</button></div>
   </form>
  </section>
  <section className="panel nfce-section">
   <div className="nfce-section-title"><span className="settings-section__icon"><Store size={20}/></span><div><h2>Numeração dos caixas</h2><p>Cada terminal possui uma série e seu próprio contador de homologação.</p></div></div>
   <div className="table-scroll"><table className="data-table fiscal-table"><thead><tr><th>Caixa</th><th>Série</th><th>Último número</th><th>Próximo número</th><th>Status</th></tr></thead><tbody>{data.series.map(s=><tr key={s.id}><td>{data.caixas.find(c=>c.id===s.caixaId)?.nome||"Caixa inativo"}</td><td><strong>{s.serieNfce}</strong></td><td>{s.ultimoNumeroNfce}</td><td>{s.ultimoNumeroNfce<999999999?s.ultimoNumeroNfce+1:"Esgotada"}</td><td><span className={"badge badge--"+(s.ativo?"success":"muted")}>{s.ativo?"Ativa":"Inativa"}</span></td></tr>)}{!data.series.length&&<tr><td colSpan={5} className="empty-cell">Nenhuma série cadastrada.</td></tr>}</tbody></table></div>
   <form onSubmit={saveSeries} className="nfce-form nfce-series-form">
    <FormField label="Terminal"><StyledSelect className="form-control" value={caixaId} onChange={e=>setCaixaId(e.target.value)} disabled={readOnly||!availableCash.length} required><option value="">Selecionar caixa</option>{availableCash.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect></FormField>
    <FormField label="Série (0–889)"><input className="form-control" inputMode="numeric" maxLength={3} required value={serie} onChange={e=>setSerie(e.target.value.replace(/\D/g,""))} disabled={readOnly}/></FormField>
    <FormField label="Último número utilizado"><input className="form-control" inputMode="numeric" maxLength={9} required value={ultimo} onChange={e=>setUltimo(e.target.value.replace(/\D/g,""))} disabled={readOnly}/></FormField>
    <div className="nfce-actions"><button className="secondary-button" type="submit" disabled={readOnly||!caixaId||!serie||Number(serie)>889||!ultimo}><Save size={16}/> Cadastrar série</button></div>
    <small className="fiscal-wide">Se o caixa nunca emitiu nessa série de homologação, mantenha o último número em 0. Não reutilize série ou numeração já usada.</small>
   </form>
  </section>
  <section className="panel nfce-section">
   <div className="nfce-section-title"><span className="settings-section__icon"><Server size={20}/></span><div><h2>Teste de conexão</h2><p>Consulta o serviço de homologação da SEFAZ-BA com o A1 cadastrado. Não emite nota nem movimenta o caixa.</p></div></div>
   {sefazStatus&&<InlineNotice tone={sefazStatus.disponivel?"success":"warning"}>{sefazStatus.mensagem} Código {sefazStatus.cStat} · {formatDateTime(sefazStatus.consultadoEm)}. A autorização de uma nota e a validade do CSC ainda precisam ser testadas.</InlineNotice>}
   <div className="nfce-actions"><small>{validCert?"Informe o resultado ao suporte antes da primeira emissão.":"Cadastre um A1 de homologação válido para consultar."}</small><button className="secondary-button" type="button" disabled={busy||!data.disponivel||!validCert} onClick={testSefaz}><RefreshCw size={16}/> {busy?"Aguarde...":"Testar conexão SEFAZ"}</button></div>
  </section>
  <section className="panel nfce-section">
   <div className="nfce-section-title"><span className="settings-section__icon"><Power size={20}/></span><div><h2>Preferência de emissão</h2><p>O pagamento e o fechamento do caixa permanecem independentes da transmissão fiscal.</p></div></div>
   <div className="nfce-mode-grid">{[["MANUAL","Sob demanda","Adicionar à fila fiscal quando solicitado."],["AUTO","Automática","Enfileirar a emissão após a venda de mercadorias."]].map(([v,title,desc])=><label key={v} className={"nfce-mode "+(activeMode===v?"selected":"")}><input type="radio" name="nfce-mode" checked={activeMode===v} onChange={()=>setMode(v)} disabled={busy||data.habilitada||!data.emissaoDisponivel}/><span><strong>{title}</strong><small>{desc}</small></span></label>)}</div>
   <div className="nfce-actions"><small>{data.habilitada?"Desative antes de alterar as preferências. Documentos já em processamento podem concluir.":"A ativação requer todos os itens do checklist e a liberação do servidor."}</small><button className={data.habilitada?"secondary-button":"primary-button"} disabled={busy||(!data.habilitada&&(!data.emissaoDisponivel||!readyRegime||!validCert||!activeSeries.length||!readyInfra))} onClick={()=>changeEnabled(!data.habilitada)} type="button"><Power size={16}/>{data.habilitada?"Desativar piloto":"Habilitar homologação"}</button></div>
  </section>
 </div>;
}
function Check({label,done,details}){return <div className="nfce-check"><span className={done?"ok":"pending"}>{done?<CheckCircle2 size={20}/>:<AlertTriangle size={20}/>}</span><div><strong>{label}</strong><small>{details}</small></div></div>}
