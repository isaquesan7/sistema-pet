import StyledSelect from "../components/StyledSelect.jsx";
import ClinicalIdentitySettings from "../components/ClinicalIdentitySettings.jsx";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Edit3, Palette, Plus, Puzzle, Tags, Settings2, PawPrint, Dog, Search, RefreshCw, AlertCircle, Eye, ImagePlus, Upload, X, Contact, Globe2, Save, ShoppingCart, Warehouse, Stethoscope, Scissors, Wallet, UserRound, Clock, ReceiptText, BarChart3, LockKeyhole, CheckCircle2 } from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import { TIMEZONE_OPTIONS, CURRENCY_OPTIONS, PREFERENCE_KEYS, phoneInputDigits, phoneMask, initialPreferences, preferenceFieldError, preparePreferences } from "../lib/organizationPreferences.js";
import UnifiedRoleAcceptancePanel from "../components/UnifiedRoleAcceptancePanel.jsx";
import {POINTVET_IS_STAGING} from "../lib/stagingEnvironment.js";

import "../operations-redesign.css";
import "../administration-redesign.css";

const tabs = [
  ["marca", "Marca", Palette],
  ["especies", "Espécies", PawPrint],
  ["racas", "Raças", Dog],
  ["categorias", "Categorias", Tags],
  ["modulos", "Módulos", Puzzle],
];

const moduleLabels = {
  PDV: "PDV",
  ESTOQUE: "Estoque",
  CONSULTORIO: "Consultório",
  BANHO_TOSA: "Banho e Tosa",
  FINANCEIRO: "Financeiro",
  PORTAL_CLIENTE: "Portal do cliente",
  PONTO: "Ponto eletrônico",
  FISCAL: "Fiscal",
  RELATORIOS: "Relatórios",
};

export default function SettingsPage(){
 const {selectedOrganization}=useAuth();return <SettingsWorkspace key={selectedOrganization?.id}/>;
}
function SettingsWorkspace() {
  const queryClient = useQueryClient();
  const { selectedCompany, selectedOrganization, hasPermission, updateOrganizationConfig, updateOrganizationModules } = useAuth();
  const [activeTab, setActiveTab] = useState(()=>new URLSearchParams(window.location.search).get("aba")==="clinica"?"clinica":"marca");
  const canManageOrg = hasPermission("organizacao.gerenciar");
  const canManageClinicalIdentity=canManageOrg&&selectedCompany?.tipo!=="BANHO_TOSA"&&Boolean(selectedCompany?.id);
  const canManageAux = hasPermission("cadastros.gerenciar");
  const canManageCatalog = hasPermission("catalogo.gerenciar");

  const organizationQuery = useQuery({
    queryKey: ["organization", selectedOrganization?.id],
    queryFn: async () => (await api.get("/organizacao/atual")).data.organizacao,
  });

  return (
    <div className="page-stack pv-operation-page pv-administration pv-settings" key={selectedOrganization?.id}>
      <section className="page-heading pv-operation-hero">
        <div className="pv-care-title"><span className="pv-care-title-icon"><Settings2 size={27}/></span><div><h1>Configurações</h1><p>Personalize a organização e gerencie seus cadastros e módulos.</p></div></div>
        <div className="admin-context"><Building2 size={21}/><div><strong>{organizationQuery.data?.configuracao?.nomeExibicao||selectedOrganization?.nome||selectedCompany?.nomeFantasia}</strong><span>Configurações da organização</span>{selectedOrganization?.id&&<small title={selectedOrganization.id}>ID de suporte: {selectedOrganization.id}</small>}</div></div>
      </section>
      <nav className="panel grooming-tabs admin-tabs" aria-label="Seções das configurações">
        {[...tabs,...(canManageClinicalIdentity?[["clinica","Identificação clínica",Stethoscope]]:[])].map(([id,label,Icon])=><button key={id} type="button" aria-pressed={activeTab===id} onClick={()=>setActiveTab(id)}><Icon size={17}/>{label}</button>)}
      </nav>
      {activeTab === "clinica" && (canManageClinicalIdentity?<ClinicalIdentitySettings key={selectedCompany.id} companyId={selectedCompany.id} organizationId={selectedOrganization?.id}/>:<InlineNotice tone="warning">A identificação clínica só está disponível aos gestores de um CNPJ com consultório.</InlineNotice>)}
      {activeTab === "marca" && <BrandSettings key={selectedOrganization?.id} organization={organizationQuery.data} loading={organizationQuery.isLoading} canManage={canManageOrg} onUpdated={(config) => {
        updateOrganizationConfig(selectedOrganization.id, config);
        queryClient.invalidateQueries({ queryKey: ["organization"] });
      }} />}
      {activeTab === "especies" && <SpeciesSettings canManage={canManageAux} />}
      {activeTab === "racas" && <BreedsSettings canManage={canManageAux} />}
      {activeTab === "categorias" && <CategoriesSettings canManage={canManageCatalog} />}
      {activeTab === "modulos" && <><ModulesSettings canManage={canManageOrg} organizationId={selectedOrganization?.id} onModulesChanged={updateOrganizationModules} /><UnifiedPdvPreference canManage={canManageOrg} organization={organizationQuery.data} onUpdated={(config)=>{
        updateOrganizationConfig(selectedOrganization.id,config);
        queryClient.invalidateQueries({queryKey:["organization"]});
        queryClient.invalidateQueries({queryKey:["unified-pdv-status"]});
        queryClient.invalidateQueries({queryKey:["unified-eligibility"]});
      }}/>{POINTVET_IS_STAGING&&hasPermission("pdv.acessar")&&<PdvRoleAcceptanceSettings organizationId={selectedOrganization?.id} companyId={selectedCompany?.id}/>}</>}
    </div>
  );
}

/** Somente homologação: diagnóstico de autorização fora da frente de caixa.
 * O servidor continua sendo a única fonte de RBAC; nenhuma mutação financeira.
 */
function PdvRoleAcceptanceSettings({organizationId,companyId}){
 const [visible,setVisible]=useState(false);
 const query=useQuery({
  queryKey:["pdv-role-acceptance-settings",organizationId,companyId],
  enabled:visible&&Boolean(organizationId&&companyId),
  queryFn:async()=>(await api.get("/pdv-unificado/disponibilidade")).data.dados,
  retry:false,
 });
 return <section className="panel settings-section">
  <div className="panel__heading"><div><span>Homologação · somente staging</span>
   <h2>Perfis e permissões do PDV</h2>
   <p>Área administrativa para conferir, sem conceder, acesso por CNPJ com contas independentes de atendente e supervisor.</p>
  </div></div>
  <button type="button" className="ghost-button" aria-expanded={visible}
   onClick={()=>setVisible(v=>!v)}>{visible?"Ocultar diagnóstico":"Conferir permissões por CNPJ"}</button>
  {visible&&<UnifiedRoleAcceptancePanel availability={!query.isFetching&&!query.isError?query.data:null}
   refreshing={query.isFetching} errorMessage={query.isError?getApiErrorMessage(query.error):null}
   onRefresh={()=>query.refetch()}/>}
 </section>;
}

function BrandSettings({ organization, loading, canManage, onUpdated }) {
  const config = organization?.configuracao || {};
  const [form, setForm] = useState({
    nomeExibicao: "", logoUrl: "", corPrimaria: "#5b5bd6", corSecundaria: "#14b8a6",
    ...initialPreferences(), site: "", locale: "pt-BR",
  });
  const [file, setFile] = useState(null);
  const [touched,setTouched]=useState({});
  const [attempted,setAttempted]=useState(false);
  const baseline=initialPreferences(config);
  const {patch:preferencesPatch,errors:preferencesErrors}=preparePreferences(form,baseline);
  const fieldError=key=>(attempted||touched[key])?preferencesErrors[key]:undefined;
  const legacyHint=key=>form[key]===baseline[key]&&preferenceFieldError(key,baseline[key])?"Valor cadastrado fora do padrão atual. Corrija para atualizá-lo.":undefined;
  const [previewError,setPreviewError]=useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const inputRef=useRef(null);
  const selection=useRef(0);
  const [reading,setReading]=useState(false);
  const previewUrl=file?.preview || form.logoUrl;
  const update=(key,value)=>{setSuccess("");setForm(f=>({...f,[key]:value}));};
  useEffect(()=>{setPreviewError(false);},[previewUrl]);
  useEffect(() => {
    if (!organization) return;
    setForm({
      nomeExibicao: config.nomeExibicao || organization.nome || "",
      logoUrl: config.logoUrl || "",
      corPrimaria: config.corPrimaria || "#5b5bd6",
      corSecundaria: config.corSecundaria || "#14b8a6",
      ...initialPreferences(config),
      site: config.site || "",
      locale: config.locale || "pt-BR",
    });
  }, [organization]);
  useEffect(()=>()=>{selection.current++;},[]);
  const mutation = useMutation({
    mutationFn: async (payload) => (await api.patch("/organizacao/configuracao", payload)).data.configuracao,
    onSuccess: (next) => { setError(""); setSuccess("Identidade salva com sucesso."); setFile(null);setTouched({});setAttempted(false);setForm(f=>({...f,...initialPreferences(next),logoUrl:next.logoUrl||""}));onUpdated(next); },
    onError: (e) => { setSuccess(""); setError(getApiErrorMessage(e)); },
  });
  const disabled=!canManage||mutation.isPending;
  function saveIdentity(){
    setAttempted(true);setSuccess("");
    if(Object.keys(preferencesErrors).length){
      setError("Revise os campos destacados antes de salvar.");
      requestAnimationFrame(()=>document.querySelector(".admin-settings-brand [aria-invalid=true]")?.focus());
      return;
    }
    setError("");
    const payload={...form};
    for(const key of PREFERENCE_KEYS)delete payload[key];
    mutation.mutate({...payload,...preferencesPatch,...(file?{logoArquivo:{mimeType:file.mimeType,base64:file.preview.split(",")[1]}}:{})});
  }
  async function chooseImage(event){
    const chosen=event.target.files?.[0];event.target.value="";
    if(!chosen||disabled)return;
    const current=++selection.current;setReading(false);setError("");setSuccess("");
    if(!["image/jpeg","image/png","image/webp"].includes(chosen.type)||chosen.size<1||chosen.size>2*1024*1024){
      setError("Selecione uma imagem JPG, PNG ou WEBP de até 2 MB.");return;
    }
    setReading(true);
    try{
      const preview=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(chosen);});
      await new Promise((resolve,reject)=>{const image=new Image();image.onload=resolve;image.onerror=reject;image.src=preview;});
      if(current===selection.current)setFile({name:chosen.name,mimeType:chosen.type,preview});
    }catch{if(current===selection.current)setError("Não foi possível abrir a imagem selecionada.");}
    finally{if(current===selection.current)setReading(false);}
  }
  function clearFile(){selection.current++;setReading(false);setFile(null);}
  if (loading) return <div className="panel admin-empty"><RefreshCw size={22}/>Carregando configurações...</div>;
  if (!organization) return <div className="panel admin-empty"><AlertCircle size={24}/>Não foi possível carregar a organização.</div>;
  return (
    <section className="panel settings-section admin-settings-brand">
      <SectionTitle icon={Palette} title="Identidade visual" description="Personalize a marca compartilhada por todas as empresas da organização."/>
      <InlineNotice tone="error">{error}</InlineNotice><InlineNotice tone="success">{success}</InlineNotice>
      <div className="admin-brand-layout">
        <div className="admin-brand-preview">
          <span className="admin-preview-label"><Eye size={16}/> Prévia da marca</span>
          <div className="brand-preview" style={{"--preview-primary":/^#[0-9a-f]{6}$/i.test(form.corPrimaria)?form.corPrimaria:"#5b5bd6","--preview-secondary":/^#[0-9a-f]{6}$/i.test(form.corSecundaria)?form.corSecundaria:"#14b8a6"}}>
            <div className={"brand-preview__logo"+(previewUrl&&!previewError?" has-image":"")}>{previewUrl&&!previewError ? <img src={previewUrl} alt="Logomarca da organização" onError={()=>setPreviewError(true)} /> : (form.nomeExibicao || "O").slice(0,1).toUpperCase()}</div>
            <div><strong>{form.nomeExibicao || "Sua organização"}</strong><span>PointVet</span></div>
          </div>
          {previewError&&<p className="admin-warning-text">Não foi possível exibir a imagem. Confira o arquivo ou a URL.</p>}
          <div className="admin-color-preview"><span><i style={{background:form.corPrimaria}}/> Cor principal</span><span><i style={{background:form.corSecundaria}}/> Cor secundária</span></div>
        </div>
        <div className="admin-brand-fields">
          <FormField label="Nome de exibição"><input className="form-control" value={form.nomeExibicao} onChange={e=>update("nomeExibicao",e.target.value)} disabled={disabled}/></FormField>
          <FormField label="URL da logomarca"><input className="form-control" placeholder="https://..." value={form.logoUrl} onChange={e=>{clearFile();update("logoUrl",e.target.value);}} disabled={disabled}/></FormField>
          <div className="admin-logo-upload">
            <span className="admin-logo-icon"><ImagePlus size={23}/></span><div><strong>{file?file.name:"Enviar logomarca"}</strong><small>{file?"Imagem selecionada. Salve a identidade para publicar.":"JPG, PNG ou WEBP · máximo 2 MB"}</small></div>
            <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={chooseImage} aria-label="Arquivo da logomarca" disabled={disabled}/>
            <button type="button" className="secondary-button" disabled={disabled||reading} onClick={()=>inputRef.current?.click()}><Upload size={16}/>{reading?"Carregando...":file?"Trocar imagem":"Selecionar arquivo"}</button>
            {(file||form.logoUrl)&&<button type="button" className="icon-button admin-remove" title={file?"Descartar arquivo selecionado":"Remover logomarca"} aria-label={file?"Descartar arquivo selecionado":"Remover logomarca"} disabled={disabled} onClick={()=>{if(file)clearFile();else update("logoUrl","");}}><X size={18}/></button>}
          </div>
          <p className="admin-field-hint">A imagem ficará disponível para exibição da marca, inclusive em documentos. A URL continua disponível como alternativa.</p>
          <div className="form-grid form-grid--2">{[["corPrimaria","Cor principal"],["corSecundaria","Cor secundária"]].map(([key,label])=><FormField key={key} label={label}><div className="color-field"><input type="color" aria-label={label+" (seletor)"} value={/^#[0-9a-f]{6}$/i.test(form[key])?form[key]:"#5b5bd6"} onChange={e=>update(key,e.target.value)} disabled={disabled}/><input className="form-control" value={form[key]} onChange={e=>update(key,e.target.value)} disabled={disabled}/></div></FormField>)}</div>
        </div>
      </div>
      <div className="admin-form-section"><SectionTitle icon={Contact} title="Contato" description="Informações de contato da organização."/>
        <div className="form-grid form-grid--2">
          {[["whatsapp","WhatsApp"],["telefone","Telefone"]].map(([key,label])=><FormField key={key} label={label} error={fieldError(key)} hint={legacyHint(key)}>
            <input type="tel" inputMode="numeric" autoComplete="tel" className="form-control" placeholder="(00) 90000-0000" aria-invalid={!!fieldError(key)} value={phoneMask(form[key])} onChange={e=>update(key,phoneInputDigits(e.target.value))} onBlur={()=>setTouched(t=>({...t,[key]:true}))} disabled={disabled}/>
          </FormField>)}
          <FormField label="E-mail" error={fieldError("email")} hint={legacyHint("email")}>
            <input type="email" autoComplete="email" className="form-control" placeholder="nome@exemplo.com" aria-invalid={!!fieldError("email")} value={form.email} onChange={e=>update("email",e.target.value)} onBlur={()=>setTouched(t=>({...t,email:true}))} disabled={disabled}/>
          </FormField>
          <FormField label="Site"><input className="form-control" value={form.site} onChange={e=>update("site",e.target.value)} disabled={disabled}/></FormField>
        </div>
      </div>
      <div className="admin-form-section"><SectionTitle icon={Globe2} title="Preferências regionais"/>
        <div className="form-grid form-grid--2">
          {[["timezone","Fuso horário",TIMEZONE_OPTIONS],["moeda","Moeda",CURRENCY_OPTIONS]].map(([key,label,options])=><FormField key={key} label={label} error={fieldError(key)} hint={legacyHint(key)||(key==="moeda"?"Moeda disponível nas operações do PointVet.":undefined)}>
            <StyledSelect className="form-control" aria-label={label} aria-invalid={!!fieldError(key)} value={form[key]} onChange={e=>update(key,e.target.value)} disabled={disabled}>
              {!options.some(([id])=>id===form[key])&&<option value={form[key]} disabled>{form[key]} (cadastro anterior)</option>}
              {options.map(([id,name])=><option key={id} value={id}>{name}</option>)}
            </StyledSelect>
          </FormField>)}
        </div>
      </div>
      <div className="form-actions admin-form-actions"><button className="primary-button" type="button" onClick={saveIdentity} disabled={disabled||reading}><Save size={17}/>{mutation.isPending?"Salvando...":"Salvar identidade"}</button></div>
    </section>
  );
}

function SpeciesSettings({ canManage }) {
  const {selectedOrganization}=useAuth(); const scope=selectedOrganization?.id;
  const qc = useQueryClient();
  const [modal, setModal] = useState(null);
  const [search,setSearch]=useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({ queryKey: ["species",scope], queryFn: async () => (await api.get("/pets/catalogos/especies")).data.dados || [] });
  const mutation = useMutation({
    mutationFn: async () => modal?.id ? api.patch(`/pets/catalogos/especies/${modal.id}`, { nome: name }) : api.post("/pets/catalogos/especies", { nome: name }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["species"] }); setModal(null); setName(""); setError(""); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  return <SettingsList search={search} onSearch={setSearch} query={query} count={filterRows(query.data,search).length} title="Espécies" description="Cadastre as espécies utilizadas por esta organização." icon={PawPrint} actionLabel="Nova espécie" canManage={canManage} onAdd={() => { setModal({}); setName(""); setError(""); }}>
    {filterRows(query.data,search).map((item) => <SettingsRow key={item.id} title={item.nome} meta="Espécie ativa" onEdit={canManage ? () => { setModal(item); setName(item.nome); setError(""); } : null} />)}
    {query.isSuccess && filterRows(query.data,search).length === 0 ? <MiniEmpty text={search?"Nenhuma espécie encontrada.":"Nenhuma espécie cadastrada."} /> : null}
    <Modal open={Boolean(modal)} icon={PawPrint} title={modal?.id ? "Editar espécie" : "Nova espécie"} subtitle="Cadastro de espécie da organização" onClose={() => setModal(null)} footer={<><button className="secondary-button" onClick={() => setModal(null)}>Cancelar</button><button className="primary-button" onClick={() => mutation.mutate()} disabled={!name.trim() || mutation.isPending}><Save size={16}/>{mutation.isPending ? "Salvando..." : "Salvar"}</button></>}>
      <InlineNotice tone="error">{error}</InlineNotice><FormField label="Nome"><input className="form-control" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></FormField>
    </Modal>
  </SettingsList>;
}

function BreedsSettings({ canManage }) {
  const {selectedOrganization}=useAuth(); const scope=selectedOrganization?.id;
  const qc = useQueryClient();
  const [search,setSearch]=useState("");
  const [speciesFilter, setSpeciesFilter] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ especieId: "", nome: "" });
  const [error, setError] = useState("");
  const speciesQuery = useQuery({ queryKey: ["species",scope], queryFn: async () => (await api.get("/pets/catalogos/especies")).data.dados || [] });
  const breedsQuery = useQuery({ queryKey: ["breeds",scope,speciesFilter], queryFn: async () => (await api.get("/pets/catalogos/racas", { params: { especieId: speciesFilter || undefined } })).data.dados || [] });
  const mutation = useMutation({
    mutationFn: async () => modal?.id ? api.patch(`/pets/catalogos/racas/${modal.id}`, { nome: form.nome }) : api.post("/pets/catalogos/racas", form),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["breeds"] }); setModal(null); setError(""); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  return <SettingsList search={search} onSearch={setSearch} query={breedsQuery} count={filterRows(breedsQuery.data,search).length} title="Raças" description="As raças são vinculadas a uma espécie e podem ser adicionadas aos poucos." icon={Dog} actionLabel="Nova raça" canManage={canManage && (speciesQuery.data || []).length > 0} onAdd={() => { setModal({}); setForm({ especieId: speciesFilter || speciesQuery.data?.[0]?.id || "", nome: "" }); setError(""); }} extra={<StyledSelect className="compact-select" aria-label="Filtrar espécie" value={speciesFilter} onChange={(e) => setSpeciesFilter(e.target.value)}><option value="">Todas as espécies</option>{(speciesQuery.data || []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</StyledSelect>}>
    {filterRows(breedsQuery.data,search).map((item) => <SettingsRow key={item.id} title={item.nome} meta={item.especie?.nome || "Espécie"} onEdit={canManage ? () => { setModal(item); setForm({ especieId: item.especieId || item.especie?.id || "", nome: item.nome }); setError(""); } : null} />)}
    {breedsQuery.isSuccess && filterRows(breedsQuery.data,search).length === 0 ? <MiniEmpty text="Nenhuma raça cadastrada para este filtro." /> : null}
    <Modal open={Boolean(modal)} icon={Dog} title={modal?.id ? "Editar raça" : "Nova raça"} subtitle="Vincule a raça à espécie correspondente" onClose={() => setModal(null)} footer={<><button className="secondary-button" onClick={() => setModal(null)}>Cancelar</button><button className="primary-button" onClick={() => mutation.mutate()} disabled={!form.nome.trim() || !form.especieId || mutation.isPending}><Save size={16}/>{mutation.isPending ? "Salvando..." : "Salvar"}</button></>}>
      <InlineNotice tone="error">{error}</InlineNotice><div className="form-grid form-grid--2"><FormField label="Espécie"><StyledSelect className="form-control" value={form.especieId} disabled={Boolean(modal?.id)} onChange={(e) => setForm({ ...form, especieId: e.target.value })}>{(speciesQuery.data || []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</StyledSelect></FormField><FormField label="Nome da raça"><input className="form-control" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></FormField></div>
    </Modal>
  </SettingsList>;
}

function CategoriesSettings({ canManage }) {
  const {selectedOrganization}=useAuth(); const scope=selectedOrganization?.id;
  const qc = useQueryClient();
  const [search,setSearch]=useState("");
  const [type, setType] = useState("PRODUTO");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ tipo: "PRODUTO", nome: "", descricao: "", parentId: "", ordem: 0 });
  const [error, setError] = useState("");
  const query = useQuery({ queryKey: ["categories",scope,type], queryFn: async () => (await api.get("/catalogo/categorias", { params: { tipo: type } })).data.dados || [] });
  const categories = query.data || [];
  const mutation = useMutation({
    mutationFn: async () => modal?.id ? api.patch(`/catalogo/categorias/${modal.id}`, { nome: form.nome, descricao: form.descricao || null, parentId: form.parentId || null, ordem: Number(form.ordem) || 0 }) : api.post("/catalogo/categorias", { ...form, tipo: type, parentId: form.parentId || null, ordem: Number(form.ordem) || 0 }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["categories"] }); setModal(null); setError(""); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  return <SettingsList search={search} onSearch={setSearch} query={query} count={filterRows(categories,search).length} title="Categorias do catálogo" description="Separe produtos e serviços por categorias criadas pela própria organização." icon={Tags} actionLabel="Nova categoria" canManage={canManage} onAdd={() => { setModal({}); setForm({ tipo: type, nome: "", descricao: "", parentId: "", ordem: 0 }); setError(""); }} extra={<div className="segmented"><button aria-pressed={type==="PRODUTO"} className={type === "PRODUTO" ? "is-active" : ""} onClick={() => setType("PRODUTO")}>Produtos</button><button aria-pressed={type==="SERVICO"} className={type === "SERVICO" ? "is-active" : ""} onClick={() => setType("SERVICO")}>Serviços</button></div>}>
    {filterRows(categories,search).map((item) => <SettingsRow key={item.id} title={item.nome} meta={`${item.pai ? `Subcategoria de ${item.pai.nome}` : type === "PRODUTO" ? "Produto" : "Serviço"} · ${item._count?.itens ?? 0} item(ns)`} onEdit={canManage ? () => { setModal(item); setForm({ tipo: item.tipo, nome: item.nome, descricao: item.descricao || "", parentId: item.parentId || item.pai?.id || "", ordem: item.ordem || 0 }); setError(""); } : null} />)}
    {query.isSuccess && filterRows(categories,search).length === 0 ? <MiniEmpty text={search?"Nenhuma categoria encontrada.":`Nenhuma categoria de ${type === "PRODUTO" ? "produto" : "serviço"} cadastrada.`} /> : null}
    <Modal open={Boolean(modal)} icon={Tags} title={modal?.id ? "Editar categoria" : "Nova categoria"} subtitle="Organize os produtos e serviços do catálogo" onClose={() => setModal(null)} footer={<><button className="secondary-button" onClick={() => setModal(null)}>Cancelar</button><button className="primary-button" onClick={() => mutation.mutate()} disabled={!form.nome.trim() || mutation.isPending}><Save size={16}/>{mutation.isPending ? "Salvando..." : "Salvar"}</button></>}>
      <InlineNotice tone="error">{error}</InlineNotice><div className="form-stack"><div className="form-grid form-grid--2"><FormField label="Tipo"><StyledSelect className="form-control" value={type} disabled><option value="PRODUTO">Produto</option><option value="SERVICO">Serviço</option></StyledSelect></FormField><FormField label="Ordem"><input className="form-control" type="number" min="0" value={form.ordem} onChange={(e) => setForm({ ...form, ordem: e.target.value })} /></FormField><FormField label="Nome" className="form-field--wide"><input className="form-control" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></FormField><FormField label="Categoria pai" className="form-field--wide"><StyledSelect className="form-control" value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}><option value="">Sem categoria pai</option>{categories.filter((c) => c.id !== modal?.id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect></FormField></div><FormField label="Descrição"><textarea className="form-control form-control--textarea" rows={3} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></FormField></div>
    </Modal>
  </SettingsList>;
}

function ModulesSettings({ canManage, organizationId, onModulesChanged }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["organization-modules",organizationId], queryFn: async () => (await api.get("/organizacao/modulos")).data.dados || [] });
  const mutation = useMutation({
    mutationFn: async ({ modulo, habilitado }) => api.patch(`/organizacao/modulos/${modulo}`, { habilitado }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["organization-modules"] });
      const fresh = (await api.get("/organizacao/modulos")).data.dados || [];
      onModulesChanged?.(organizationId, fresh.filter((item) => item.habilitado && item.contratado).map((item) => item.modulo));
    },
  });
  const icons={PDV:ShoppingCart,ESTOQUE:Warehouse,CONSULTORIO:Stethoscope,BANHO_TOSA:Scissors,FINANCEIRO:Wallet,PORTAL_CLIENTE:UserRound,PONTO:Clock,FISCAL:ReceiptText,RELATORIOS:BarChart3};
  const rows=query.data||[];
  return <section className="panel settings-section"><div className="settings-section__top"><SectionTitle icon={Puzzle} title="Módulos da organização" description="Ative ou desative os módulos disponíveis no seu plano."/><span className="admin-status success"><CheckCircle2 size={16}/>{rows.filter(x=>x.habilitado&&x.contratado).length} ativos</span></div>
  {query.isError&&<InlineNotice tone="error">{getApiErrorMessage(query.error)}</InlineNotice>}{mutation.isError&&<InlineNotice tone="error">{getApiErrorMessage(mutation.error)}</InlineNotice>}
  {query.isLoading&&<MiniEmpty text="Carregando módulos..."/>}
  <div className="module-grid">{rows.map(item=>{const Icon=icons[item.modulo]||Puzzle;const enabled=Boolean(item.habilitado&&item.contratado);return <label className={"module-toggle"+(!item.contratado?" module-toggle--locked":"")} key={item.modulo}><span className="admin-module-icon"><Icon size={22}/></span><div><strong>{moduleLabels[item.modulo]||item.modulo}</strong><span>{!item.contratado?"Não incluído no plano":enabled?"Ativo":"Desativado"}</span></div>{!item.contratado&&<LockKeyhole size={17}/>}<input type="checkbox" role="switch" aria-label={moduleLabels[item.modulo]||item.modulo} checked={enabled} disabled={!canManage||mutation.isPending||!item.contratado} onChange={e=>mutation.mutate({modulo:item.modulo,habilitado:e.target.checked})}/></label>;})}</div></section>;

}

function SectionTitle({icon:Icon,title,description}){
  return <div className="settings-section__title"><span className="settings-section__icon"><Icon size={21}/></span><div><h2>{title}</h2>{description&&<p>{description}</p>}</div></div>;
}
function filterRows(rows,search){
 const normalize=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 return (rows||[]).filter(item=>normalize([item.nome,item.especie?.nome,item.pai?.nome].join(" ")).includes(normalize(search.trim())));
}
function SettingsList({title,description,icon,actionLabel,canManage,onAdd,extra,children,query,count,search,onSearch}) {
 return <section className="panel settings-section"><div className="settings-section__top"><SectionTitle icon={icon} title={title} description={description}/><div className="settings-section__actions">{onAdd&&<button className="primary-button" type="button" onClick={onAdd} disabled={!canManage}><Plus size={17}/>{actionLabel}</button>}</div></div>
 <div className="admin-list-toolbar"><label className="admin-search"><Search size={18}/><input aria-label={"Buscar em "+title} placeholder="Buscar por nome..." value={search} onChange={e=>onSearch(e.target.value)}/></label>{extra}<span className="admin-result-count">{query.isSuccess?count+" registro(s)":""}</span></div>
 {query.isLoading&&<MiniEmpty text="Carregando cadastros..."/>}{query.isError&&<InlineNotice tone="error">{getApiErrorMessage(query.error)}</InlineNotice>}
 <div className="settings-list">{children}</div></section>;
}
function SettingsRow({title,meta,onEdit}){
 return <div className="settings-row"><div className="admin-row-title"><span className="admin-row-icon"><Tags size={17}/></span><div><strong>{title}</strong><span>{meta}</span></div></div>{onEdit&&<button className="icon-button" type="button" onClick={onEdit} title="Editar" aria-label={"Editar "+title}><Edit3 size={17}/></button>}</div>;
}
function MiniEmpty({text}){return <div className="admin-empty"><Search size={25}/><span>{text}</span></div>;}

/** A mesma tela /pdv alterna entre catálogo individual e inteligente, sem mudar gates financeiros. */
function UnifiedPdvPreference({canManage,organization,onUpdated}){
 const qc=useQueryClient();
 const [error,setError]=useState("");
 const mutation=useMutation({
  mutationFn:async enabled=>(await api.patch("/organizacao/configuracao",{pdvUnificadoHabilitado:enabled})).data.configuracao,
  onSuccess:config=>{setError("");onUpdated?.(config);qc.invalidateQueries({queryKey:["organization"]});},
  onError:e=>setError(getApiErrorMessage(e))
 });
 const preferred=Boolean(organization?.configuracao?.pdvUnificadoHabilitado);
 return <section className="panel settings-section"><SectionTitle icon={ShoppingCart} title="Modo de operação do PDV" description="Escolha quais empresas podem aparecer no catálogo; permissões, caixa e faturamento continuam separados."/>
 {error&&<div className="alert alert--error" role="alert">{error}</div>}
 <label className="module-toggle admin-pdv-toggle"><span className="admin-module-icon"><ShoppingCart size={22}/></span><div><strong>PDV Unificado Inteligente</strong><span>Reúne produtos e serviços dos CNPJs autorizados em uma comanda, com totais por empresa e fechamento protegido.</span></div><input type="checkbox" role="switch" checked={preferred} disabled={!canManage||mutation.isPending||!organization} onChange={e=>mutation.mutate(e.target.checked)} aria-label="PDV Unificado Inteligente"/></label>
 <p style={{fontSize:14,lineHeight:1.6,marginTop:12}}><strong>{preferred?"Selecionado: PDV Inteligente":"Selecionado: PDV por empresa"}.</strong> O catálogo muda na mesma página <strong>PDV</strong>. Esta preferência não libera pagamentos: o fechamento multiempresa depende de autorização independente na API, de caixas válidos e dos controles de segurança. Sem autorização, vendas individuais continuam disponíveis temporariamente.</p>
 </section>;
}



