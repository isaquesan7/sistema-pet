import NfceSettings from "./NfceSettings.jsx";
import {Download, SearchCheck, Printer} from "lucide-react";
import StyledSelect from "../components/StyledSelect.jsx";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  FileCheck2,
  PackageCheck,
  Plus,
  ReceiptText,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Building2, LayoutDashboard, ShoppingCart, FileText, Calculator, RefreshCw, Save, ClipboardCheck, KeyRound, Server, ListChecks, Package, Stethoscope,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { formatCurrency, formatDateTime } from "../lib/formatters.js";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";

import "../operations-redesign.css";
import "../administration-redesign.css";

const isNativeDoc=d=>d?.tipo==="NFCE"&&d.provedorReferencia==="POINTVET-NFCE"&&!d.simulado;
const canRequeue=d=>isNativeDoc(d)?(d.status==="ERRO"&&!d.nfceSerieId||d.status==="PENDENTE"&&!d.nfceProximaTentativaEm):["PENDENTE","ERRO","REJEITADO"].includes(d.status);
const canAbandonDoc=d=>isNativeDoc(d)&&["PENDENTE","ERRO"].includes(d.status)&&d.vendaId&&!d.nfceXmlAssinadoRef&&!d.chave&&!d.protocolo&&!d.xmlUrl&&!d.nfceXmlSha256&&d.nfceCStat==null&&!d.respostaProvedor&&!d.emitidoEm&&!d.cancelamentoProtocolo&&!d.motivoCancelamento;
const statusLabel=d=>isNativeDoc(d)&&d?.respostaProvedor?.encerramento==="NAO_TRANSMITIDA"?"Encerrada sem envio":statusLabels[d?.status]||d?.status;
const canCancelDoc=d=>isNativeDoc(d)?(d.status==="AUTORIZADO"&&!d.motivoCancelamento||canAbandonDoc(d)):["PENDENTE","ERRO","REJEITADO","AUTORIZADO"].includes(d.status);
const docLabels = { NFCE: "NFC-e", NFE: "NF-e", NFSE: "NFS-e", RECIBO: "Recibo interno" };
const statusLabels = { CONTINGENCIA: "Contingência", PENDENTE: "Pendente", PROCESSANDO: "Processando", AUTORIZADO: "Autorizado", REJEITADO: "Rejeitado", CANCELADO: "Cancelado", ERRO: "Erro" };
const statusTones = { CONTINGENCIA: "warning", PENDENTE: "warning", PROCESSANDO: "info", AUTORIZADO: "success", REJEITADO: "danger", CANCELADO: "muted", ERRO: "danger" };
const regimeLabels = { SIMPLES_NACIONAL: "Simples Nacional", LUCRO_PRESUMIDO: "Lucro Presumido", LUCRO_REAL: "Lucro Real", MEI: "MEI", OUTRO: "Outro / não definido" };

function str(value) { return value === null || value === undefined ? "" : String(value); }
function toNumberOrNull(value) { if (value === "" || value === null || value === undefined) return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function inputDate(value) { return value ? String(value).slice(0, 10) : ""; }
function FiscalShares({partition,selected}){
  if(!partition)return null;
  const shares=[["Mercadorias",partition.mercadorias,"NFCE"],["Serviços",partition.servicos,"NFSE"],...(partition.itensNaoClassificados?[["Sem classificação",partition.naoClassificados,""]]:[])];
  return <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:6}} aria-label="Separação fiscal">{shares.map(([label,value,type])=>(value>0||label==="Sem classificação")&&<span className={`badge badge--${(selected===type||(selected==="NFE"&&type==="NFCE"))?"info":"muted"}`} key={label}>{label}: {formatCurrency(value)}</span>)}</div>;
}
function MissingFiscalParts({sale}){
  const partition=sale.particaoFiscal;if(!partition||partition.itensNaoClassificados)return null;
  const active=(sale.documentosFiscais||[]).filter(d=>d.status!=="CANCELADO");
  const goodsMissing=partition.mercadorias>0&&!active.some(d=>["NFCE","NFE"].includes(d.tipo));
  const servicesMissing=partition.servicos>0&&!active.some(d=>d.tipo==="NFSE");
  return <>{goodsMissing&&<span className="badge badge--warning">{sale.nfceAutoPendente?"NFC-e aguardando fila/revisão":"Mercadorias: sem documento ativo"}</span>}{servicesMissing&&<span className="badge badge--warning">Serviços: sem documento ativo</span>}</>;
}
const fiscalPaymentLabels={DINHEIRO:"Dinheiro",PIX:"Pix",CARTAO_DEBITO:"Cartão de débito",CARTAO_CREDITO:"Cartão de crédito",TRANSFERENCIA:"Transferência",CREDITO_CLIENTE:"Crédito do cliente",OUTRO:"Outro","01":"Dinheiro","17":"Pix","04":"Cartão de débito","03":"Cartão de crédito"};
function availableTypes(sale) {
  const active = (sale?.documentosFiscais || []).filter((doc) => doc.status !== "CANCELADO" || isNativeDoc(doc));
  const used = new Set(active.map((doc) => doc.tipo));
  const merchandiseDocumentExists = active.some((doc) => ["NFE", "NFCE"].includes(doc.tipo));
  return (sale?.tiposPossiveis || ["RECIBO"]).filter((type) => {
    if (["NFE", "NFCE"].includes(type) && merchandiseDocumentExists) return false;
    return !used.has(type);
  });
}

const emptyRtc=()=>({modo:"",competencia:"",referencia:"",aliquotaIbs:"",aliquotaCbs:""});
const blankConfig = {
  nfceRtcConfig: emptyRtc(),
  regime: "OUTRO", ambiente: "HOMOLOGACAO", provedorFiscal: "", provedorContaReferencia: "",
  serieNfe: "1", serieNfce: "1", serieNfse: "", tipoDocumentoPadrao: "", emissaoAutomaticaVenda: false,
  naturezaOperacaoPadrao: "", codigoMunicipioIbge: "", certificadoReferencia: "", certificadoValidoAte: "",
};

function configFromApi(data) {
  if (!data) return blankConfig;
  return {
    nfceRtcConfig: {...emptyRtc(),...data.nfceRtcConfig},
    regime: data.regime || "OUTRO",
    ambiente: data.ambiente || "HOMOLOGACAO",
    provedorFiscal: data.provedorFiscal || "",
    provedorContaReferencia: data.provedorContaReferencia || "",
    serieNfe: data.serieNfe || "",
    serieNfce: data.serieNfce || "",
    serieNfse: data.serieNfse || "",
    tipoDocumentoPadrao: data.tipoDocumentoPadrao || "",
    emissaoAutomaticaVenda: Boolean(data.emissaoAutomaticaVenda),
    naturezaOperacaoPadrao: data.naturezaOperacaoPadrao || "",
    codigoMunicipioIbge: data.codigoMunicipioIbge || "",
    certificadoReferencia: data.certificadoReferencia || "",
    certificadoValidoAte: inputDate(data.certificadoValidoAte),
  };
}

const emptySt=()=>({referencia:"",baseUnit:"",aliquota:"",substitutoUnit:"",retidoUnit:"",fcp:null});
const emptyFcp=()=>({baseUnit:"",aliquota:"",retidoUnit:""});
function fiscalForm(item) {
  const f = item?.fiscalConfig || {};
  return {
    ncm: f.ncm || "", cest: f.cest || "", cfop: f.cfop || "", origemMercadoria: f.origemMercadoria || "",
    cstCsosn: f.cstCsosn || "", codigoServicoMunicipal: f.codigoServicoMunicipal || "",
    aliquotaIcms: str(f.aliquotaIcms), aliquotaIss: str(f.aliquotaIss),
    rtcEnabled: Boolean(f.nfceRtcItem&&f.nfceRtcItem.ncm===f.ncm&&f.nfceRtcItem.cfop===f.cfop&&f.nfceRtcItem.csosn===f.cstCsosn&&f.nfceRtcItem.cest===(f.cest||null)&&f.nfceRtcItem.origem===f.origemMercadoria), rtcReference: f.nfceRtcItem?.referencia || "",
    nfceIcmsSt: f.nfceIcmsSt || emptySt(), stEnabled: Boolean(f.nfceIcmsSt),
    stFcpChoice: f.nfceIcmsSt ? (f.nfceIcmsSt.fcp ? "sim" : "nao") : "",
  };
}

export default function FiscalPage(){
 const {selectedCompany}=useAuth(); return <FiscalWorkspace key={selectedCompany?.id}/>;
}
function FiscalWorkspace() {
  const { selectedCompany, hasPermission } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission("fiscal.gerenciar");
  const canIssue = hasPermission("fiscal.emitir");
  const canCancel = hasPermission("fiscal.cancelar");
  const [linkedSaleId,setLinkedSaleId]=useState(()=>new URLSearchParams(window.location.search).get("venda"));
  const [tab, setTab] = useState(linkedSaleId?"VENDAS":"RESUMO");
  const [search, setSearch] = useState("");
  const [itemPendingOnly, setItemPendingOnly] = useState(false);
  const [itemModal, setItemModal] = useState(null);
  const [itemForm, setItemForm] = useState(fiscalForm());
  const [issueSale, setIssueSale] = useState(null);
  const [issueType, setIssueType] = useState("RECIBO");
  const [processNow, setProcessNow] = useState(false);
  const [contingencia,setContingencia]=useState(false);
  const [motivoContingencia,setMotivoContingencia]=useState("");
  const [alterarContingencia,setAlterarContingencia]=useState(false);
  const [detailId, setDetailId] = useState(null);
  const [downloadBusy,setDownloadBusy]=useState(false);
  const [cancelDoc, setCancelDoc] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [configForm, setConfigForm] = useState(blankConfig);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const summaryQuery = useQuery({ queryKey: ["fiscal-summary", selectedCompany?.id], queryFn: async () => (await api.get("/fiscal/resumo",{expectedCompanyId:selectedCompany?.id})).data.resumo });
  const configQuery = useQuery({ queryKey: ["fiscal-config", selectedCompany?.id], queryFn: async () => (await api.get("/fiscal/configuracao",{expectedCompanyId:selectedCompany?.id})).data.configuracao });
  const itemsQuery = useQuery({ queryKey: ["fiscal-items", selectedCompany?.id, search, itemPendingOnly], enabled: tab === "ITENS", queryFn: async () => (await api.get("/fiscal/itens", { expectedCompanyId:selectedCompany?.id,params: { busca: search || undefined, pendente: itemPendingOnly || undefined } })).data.dados || [] });
  const salesQuery = useQuery({ queryKey: ["fiscal-sales", selectedCompany?.id, search, linkedSaleId], enabled: tab === "VENDAS", queryFn: async () => (await api.get("/fiscal/vendas", { expectedCompanyId:selectedCompany?.id,params: { busca: search || undefined, vendaId: linkedSaleId || undefined } })).data.dados || [] });
  const docsQuery = useQuery({ queryKey: ["fiscal-documents", selectedCompany?.id, search], enabled: tab === "DOCUMENTOS", refetchInterval: query=>query.state.data?.some(d=>isNativeDoc(d)&&["PENDENTE","PROCESSANDO","CONTINGENCIA"].includes(d.status))?5000:false, queryFn: async () => (await api.get("/fiscal/documentos", { expectedCompanyId:selectedCompany?.id,params: { busca: search || undefined } })).data.dados || [] });
  const detailQuery = useQuery({ queryKey: ["fiscal-document",selectedCompany?.id, detailId], enabled: Boolean(detailId), refetchInterval: query=>isNativeDoc(query.state.data)&&["PENDENTE","PROCESSANDO","CONTINGENCIA"].includes(query.state.data?.status)?5000:false, queryFn: async () => (await api.get(`/fiscal/documentos/${detailId}`,{expectedCompanyId:selectedCompany?.id})).data.documento });
  const validationQuery = useQuery({ queryKey: ["fiscal-validation", selectedCompany?.id,issueSale?.id, issueType], enabled: Boolean(issueSale?.id && issueType), queryFn: async () => (await api.get(`/fiscal/vendas/${issueSale.id}/validacao`, { expectedCompanyId:selectedCompany?.id,params: { tipo: issueType } })).data.validacao });

  useEffect(() => {
    if (configQuery.isSuccess) setConfigForm(configFromApi(configQuery.data));
  }, [configQuery.data,configQuery.isSuccess]);

  function invalidate() {
    ["fiscal-summary", "fiscal-config", "fiscal-items", "fiscal-sales", "fiscal-documents", "pdv-sales"].forEach((key) => qc.invalidateQueries({ queryKey: [key] }));
  }

  const configMutation = useMutation({
    mutationFn: async () => (await api.put("/fiscal/configuracao", { ...configForm, nfceRtcConfig: configForm.regime!=="SIMPLES_NACIONAL"||!configForm.nfceRtcConfig.modo?null:configForm.nfceRtcConfig.modo==="REGULAR"?{modo:"REGULAR",referencia:configForm.nfceRtcConfig.referencia}:configForm.nfceRtcConfig, tipoDocumentoPadrao: configForm.tipoDocumentoPadrao || null, codigoMunicipioIbge: configForm.codigoMunicipioIbge || null, certificadoValidoAte: configForm.certificadoValidoAte || null },{expectedCompanyId:selectedCompany?.id})).data,
    onSuccess: () => { setError(""); setSuccess("Configuração fiscal salva."); invalidate(); },
    onError: (e) => { setSuccess(""); setError(getApiErrorMessage(e)); },
  });

  const itemMutation = useMutation({
    mutationFn: async () => (await api.put(`/fiscal/itens/${itemModal.id}`, { ...itemForm, nfceRtcItem: itemModal.tipo==="PRODUTO"&&itemForm.rtcEnabled?{cAtivSN:"01",cst:"000",cClassTrib:"000001",referencia:itemForm.rtcReference,ncm:itemForm.ncm,cfop:itemForm.cfop,csosn:itemForm.cstCsosn,cest:itemForm.cest||null,origem:itemForm.origemMercadoria}:null, nfceIcmsSt: itemModal.tipo==="PRODUTO"&&itemForm.cstCsosn==="500"&&itemForm.stEnabled ? itemForm.nfceIcmsSt : null, aliquotaIcms: toNumberOrNull(itemForm.aliquotaIcms), aliquotaIss: toNumberOrNull(itemForm.aliquotaIss) },{expectedCompanyId:selectedCompany?.id})).data,
    onSuccess: () => { setItemModal(null); setError(""); setSuccess("Tributação do item atualizada."); invalidate(); },
    onError: (e) => { setSuccess(""); setError(getApiErrorMessage(e)); },
  });

  const issueMutation = useMutation({
    mutationFn: async () => {
      const created = (await api.post("/fiscal/documentos", { vendaId: issueSale.id, tipo: issueType, processarAgora: false, ...(issueType==="NFCE"&&contingencia?{motivoContingencia:motivoContingencia.trim()}: {}) },{expectedCompanyId:selectedCompany?.id})).data;
      if (!processNow || isNativeDoc(created.documento)) return created;
      try {
        return (await api.post(`/fiscal/documentos/${created.documento.id}/processar`,{},{expectedCompanyId:selectedCompany?.id})).data;
      } catch (error) {
        error.petriseDocumentId = created.documento.id;
        throw error;
      }
    },
    onSuccess: (data) => { setIssueSale(null); setError(""); setSuccess(isNativeDoc(data?.documento)?"NFC-e adicionada à fila de homologação. Aguarde o retorno da SEFAZ.":processNow ? "Documento processado." : "Documento adicionado à fila fiscal."); invalidate(); if (data?.documento?.id) setDetailId(data.documento.id); },
    onError: (e) => { setSuccess(""); setError(getApiErrorMessage(e)); invalidate(); if (e.petriseDocumentId) { setIssueSale(null); setDetailId(e.petriseDocumentId); } },
  });

  const processMutation = useMutation({
    mutationFn: async (id) => (await api.post(`/fiscal/documentos/${id}/processar`,{},{expectedCompanyId:selectedCompany?.id})).data,
    onSuccess: (data) => { setError(""); setSuccess(isNativeDoc(data?.documento)?"NFC-e encaminhada à fila. Aguarde a confirmação.":"Processamento concluído."); invalidate(); if (detailId) qc.invalidateQueries({ queryKey: ["fiscal-document",selectedCompany?.id, detailId] }); },
    onError: (e) => { setSuccess(""); setError(getApiErrorMessage(e)); },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => (await api.post(`/fiscal/documentos/${cancelDoc.id}/cancelar`, { motivo: cancelReason },{expectedCompanyId:selectedCompany?.id,timeout:65000})).data,
    onSuccess: (data) => { setCancelDoc(null); setCancelReason(""); setError(""); setSuccess(data?.documento?.respostaProvedor?.encerramento==="NAO_TRANSMITIDA"?"Documento encerrado sem transmissão. A numeração permanece preservada.":data?.documento?.status==="CANCELADO"?"Documento cancelado.":"Cancelamento não confirmado. Consulte o retorno no histórico."); invalidate(); if (detailId) qc.invalidateQueries({ queryKey: ["fiscal-document",selectedCompany?.id, detailId] }); },
    onError: (e) => { setSuccess(""); setError(getApiErrorMessage(e)); },
  });

  const consultMutation=useMutation({
    mutationFn:async(id)=>(await api.post(`/fiscal/nfce/documentos/${id}/consultar`,{}, {expectedCompanyId:selectedCompany?.id,timeout:65000})).data.consulta,
    onSuccess:data=>{setError("");setSuccess(data.message||"Consulta concluída.");invalidate();qc.invalidateQueries({queryKey:["fiscal-document",selectedCompany?.id,detailId]});},
    onError:e=>{setSuccess("");setError(getApiErrorMessage(e));},
  });
  const contingencyMutation=useMutation({
    mutationFn:async()=> (await api.post(`/fiscal/nfce/documentos/${detailId}/contingencia`,{motivo:motivoContingencia.trim()},{expectedCompanyId:selectedCompany?.id})).data,
    onSuccess:()=>{setAlterarContingencia(false);setMotivoContingencia("");setError("");setSuccess("Contingência solicitada. Aguarde a preparação do XML.");invalidate();qc.invalidateQueries({queryKey:["fiscal-document",selectedCompany?.id,detailId]});},
    onError:e=>setError(getApiErrorMessage(e))
  });
  async function download(doc,format){
    setDownloadBusy(true);setError("");
    try{
      const response=await api.get(`/fiscal/nfce/documentos/${doc.id}/${format}`,{expectedCompanyId:selectedCompany?.id,responseType:"blob",timeout:65000});
      const url=URL.createObjectURL(response.data),a=document.createElement("a");
      a.href=url;a.download="nfce-homologacao-"+(doc.numero||doc.id)+"."+(format==="pdf-contingencia"?"pdf":format);a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
    }catch{setError("Não foi possível baixar o documento fiscal. Confira seu status e tente novamente.");}
    finally{setDownloadBusy(false);}
  }
  const summary = summaryQuery.data || {};
  const config = configQuery.data || {};
  const docs = docsQuery.data || [];
  const items = itemsQuery.data || [];
  const sales = salesQuery.data || [];
  const validation = validationQuery.data;
  const detail = detailQuery.data;

  const readiness = useMemo(() => {
    const points = [];
    if (!summary.configurado) points.push("Configuração fiscal do CNPJ ainda não foi salva.");
    if (summary.itens?.pendentes) points.push(`${summary.itens.pendentes} item(ns) ainda precisam de tributação.`);
    if(summary.intencoesNfcePendentes)points.push(summary.intencoesNfcePendentes+" venda(s) com intenção automática aguardando fila ou revisão.");
    if (!summary.provedor && !config.nfceHabilitada) points.push("Provedor fiscal não configurado para documentos oficiais.");
    return points;
  }, [summary,config.nfceHabilitada]);

  function openItem(item) { setItemModal(item); setItemForm(fiscalForm(item)); setError(""); setSuccess(""); }
  function openIssue(sale) { const options = availableTypes(sale); const first = options.find((t) => t !== "RECIBO") || options[0] || "RECIBO"; setIssueSale(sale); setIssueType(first); setProcessNow(false); setContingencia(false); setMotivoContingencia(""); setError(""); setSuccess(""); }

  return (
    <div className="page-stack fiscal-page pv-operation-page pv-administration pv-fiscal">
      <section className="page-heading pv-operation-hero">
        <div className="pv-care-title"><span className="pv-care-title-icon"><ReceiptText size={27}/></span><div><h1>Documentos fiscais</h1><p>Prepare a tributação, acompanhe documentos e gerencie a emissão por CNPJ.</p></div></div>
        <div className="admin-context"><Building2 size={21}/><div><strong>{selectedCompany?.nomeFantasia || "CNPJ atual"}</strong><span>{selectedCompany?.cnpj||"CNPJ selecionado"}</span></div><span className={"admin-status "+(summary.ambiente==="PRODUCAO"?"danger":"warning")}>{summaryQuery.isSuccess?(summary.ambiente==="PRODUCAO"?"Produção":"Homologação"):"Ambiente —"}</span></div>
      </section>

      <div className="admin-fiscal-notice"><ShieldCheck size={21}/><div><strong>Emissão fiscal e homologação</strong><p>Os documentos fiscais dependem de autorização do órgão fiscal competente. NFC-e nativa está restrita à homologação. O provedor <b>development</b> é exclusivamente para simulação.</p></div></div>
      {error && <InlineNotice tone="error">{error}</InlineNotice>}
      {success && <InlineNotice tone="success">{success}</InlineNotice>}
      <nav className="panel grooming-tabs admin-tabs" aria-label="Seções fiscais">
        {[["RESUMO","Visão geral",LayoutDashboard],["VENDAS","Vendas",ShoppingCart],["ITENS","Tributação",Calculator],["DOCUMENTOS","Documentos",FileText],["CONFIG","Configuração",Settings2],...(canManage?[["NFCE","NFC-e nativa",ReceiptText]]:[])].map(([id,label,Icon])=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>{setTab(id);setSearch("");setError("");setSuccess("");}}><Icon size={17}/>{label}</button>)}
      </nav>

      {tab === "RESUMO" && summaryQuery.isLoading && <div className="panel admin-empty"><RefreshCw size={24}/>Carregando indicadores fiscais...</div>}
      {tab === "RESUMO" && summaryQuery.isError && <InlineNotice tone="error">{getApiErrorMessage(summaryQuery.error)}</InlineNotice>}
      {tab === "RESUMO" && summaryQuery.isSuccess && <>
        <section className="fiscal-summary-grid">
          <article className="panel fiscal-stat fiscal-stat--green"><span><FileCheck2 size={18}/></span><div><small>Autorizados</small><strong>{summary.documentos?.autorizados || 0}</strong><em>documentos</em></div></article>
          <article className="panel fiscal-stat fiscal-stat--blue"><span><ReceiptText size={18}/></span><div><small>Na fila</small><strong>{summary.documentos?.pendentes || 0}</strong><em>{summary.documentos?.contingencia?summary.documentos.contingencia+" em contingência":"pendentes"}</em></div></article>
          <article className={`panel fiscal-stat ${(summary.documentos?.erros||0)>0?'has-warning':''}`}><span><AlertTriangle size={18}/></span><div><small>Erros / rejeições</small><strong>{summary.documentos?.erros || 0}</strong><em>revisar</em></div></article>
          <article className={`panel fiscal-stat ${(summary.itens?.pendentes||0)>0?'has-warning':''}`}><span><PackageCheck size={18}/></span><div><small>Itens fiscais</small><strong>{summary.itens?.configurados || 0}/{summary.itens?.total || 0}</strong><em>{summary.itens?.pendentes || 0} pendente(s)</em></div></article>
        </section>
        <section className="fiscal-overview-grid">
          <div className="panel">
            <FiscalTitle icon={ShieldCheck} title="Checklist do CNPJ" description="Pendências para preparar a emissão."/>
            <div className="fiscal-checklist">
              {readiness.length === 0 ? <div className="fiscal-check fiscal-check--ok"><CheckCircle2 size={17}/><div><strong>Base fiscal pronta</strong><span>Revise cada venda antes da transmissão em produção.</span></div></div> : readiness.map((text) => <div className="fiscal-check" key={text}><AlertTriangle size={17}/><div><strong>Pendente</strong><span>{text}</span></div></div>)}
            </div>
          </div>
          <div className="panel">
            <FiscalTitle icon={Settings2} title="Configuração atual" description="Parâmetros do CNPJ selecionado."/>
            <div className="fiscal-config-summary">
              <div><span>Regime</span><strong>{regimeLabels[config.regime] || config.regime || "Não definido"}</strong></div>
              <div><span>Provedor</span><strong>{config.nfceHabilitada?"PointVet · NFC-e nativa":config.provedorFiscal || "Não configurado"}</strong></div>
              <div><span>Documento padrão</span><strong>{docLabels[config.tipoDocumentoPadrao] || "Manual"}</strong></div>
              <div><span>Emissão automática</span><strong>{config.emissaoAutomaticaVenda ? "Fila automática" : "Desativada"}</strong></div>
            </div>
            <div className="admin-overview-action"><button className="secondary-button" onClick={()=>setTab("CONFIG")}><Settings2 size={16}/>Ver configuração</button></div>
          </div>
        </section>
      </>}

      {tab === "VENDAS" && <section className="panel fiscal-list-panel">
        <FiscalTitle icon={ShoppingCart} title="Vendas finalizadas" description="Acompanhe a parcela de mercadorias e a parcela de serviços de cada venda deste CNPJ."/>{linkedSaleId&&<div className="nfce-doc-actions"><span className="badge badge--info">Venda selecionada pelo PDV</span><button className="secondary-button" onClick={()=>setLinkedSaleId(null)}>Mostrar todas as vendas</button></div>}<FiscalToolbar query={salesQuery} search={search} onSearch={setSearch} placeholder="Buscar cliente ou item..."/>
        <div className="table-scroll"><table className="data-table fiscal-table"><thead><tr><th>Venda</th><th>Data</th><th>Cliente</th><th>Total</th><th>Documentos</th><th></th></tr></thead><tbody>
          {sales.map((sale)=><tr key={sale.id}><td><b>#{sale.numero}</b></td><td>{formatDateTime(sale.finalizadaEm)}</td><td>{sale.cliente?.nome || "Consumidor não identificado"}</td><td><b>{formatCurrency(sale.valorTotal)}</b><FiscalShares partition={sale.particaoFiscal}/>{sale.particaoErro&&<small className="muted-text">{sale.particaoErro}</small>}</td><td><div className="fiscal-doc-chips">{sale.documentosFiscais?.length ? sale.documentosFiscais.map((doc)=><span key={doc.id} className={`badge badge--${statusTones[doc.status]||'muted'}`}>{docLabels[doc.tipo]||doc.tipo}: {statusLabel(doc)}{doc.valorTotal!=null?` · ${formatCurrency(doc.valorTotal)}`:""}</span>) : !sale.particaoFiscal?<span className={sale.nfceAutoPendente?"badge badge--warning":"muted-text"}>{sale.nfceAutoPendente?"NFC-e aguardando fila/revisão":"Sem documento"}</span>:null}<MissingFiscalParts sale={sale}/></div></td><td>{canIssue && <button className="primary-button fiscal-mini" disabled={!availableTypes(sale).length} onClick={()=>openIssue(sale)}><Plus size={13}/> Documento</button>}</td></tr>)}
          {!sales.length && <FiscalEmpty query={salesQuery} cols={6} icon={ShoppingCart} text="Nenhuma venda encontrada."/>}
        </tbody></table></div>
      </section>}

      {tab === "ITENS" && <section className="panel fiscal-list-panel">
        <FiscalTitle icon={Calculator} title="Tributação do catálogo" description="Dados fiscais de produtos e serviços."/><FiscalToolbar query={itemsQuery} search={search} onSearch={setSearch} placeholder="Buscar item..."><label className="fiscal-check-inline"><input type="checkbox" checked={itemPendingOnly} onChange={e=>setItemPendingOnly(e.target.checked)}/> Só pendentes</label></FiscalToolbar>
        <div className="table-scroll"><table className="data-table fiscal-table"><thead><tr><th>Item</th><th>Tipo</th><th>Dados fiscais</th><th>Status</th><th></th></tr></thead><tbody>
          {items.map((item)=><tr key={item.id}><td><b>{item.nome}</b><small className="table-subline">{item.codigoInterno || item.codigoBarras || "Sem código"}</small></td><td><span className={"admin-item-type "+(item.tipo==="PRODUTO"?"product":"service")}>{item.tipo==="PRODUTO"?<Package size={15}/>:<Stethoscope size={15}/>} {item.tipo==="PRODUTO"?"Produto":"Serviço"}</span></td><td>{item.tipo === "PRODUTO" ? `NCM ${item.fiscalConfig?.ncm || '—'} · CFOP ${item.fiscalConfig?.cfop || '—'} · ${item.fiscalConfig?.cstCsosn || 'CST/CSOSN —'}` : `Serviço ${item.fiscalConfig?.codigoServicoMunicipal || '—'} · ISS ${item.fiscalConfig?.aliquotaIss ?? '—'}%`}</td><td><span className={`badge badge--${item.fiscalPronto?'success':'warning'}`}>{item.fiscalPronto?'Pronto':'Pendente'}</span></td><td>{canManage && <button className="icon-button table-action" title="Editar tributação" aria-label={"Editar tributação de "+item.nome} onClick={()=>openItem(item)}><Settings2 size={15}/></button>}</td></tr>)}
        {!items.length && <FiscalEmpty query={itemsQuery} cols={5} icon={PackageCheck} text="Nenhum item encontrado."/>}</tbody></table></div>
      </section>}

      {tab === "DOCUMENTOS" && <section className="panel fiscal-list-panel">
        <FiscalTitle icon={FileText} title="Fila e histórico" description="Rastreabilidade por documento, venda e CNPJ."/><FiscalToolbar query={docsQuery} search={search} onSearch={setSearch} placeholder="Buscar número, chave ou cliente..."/>
        <div className="table-scroll"><table className="data-table fiscal-table"><thead><tr><th>Documento</th><th>Venda</th><th>Cliente</th><th>Valor</th><th>Ambiente</th><th>Status</th><th></th></tr></thead><tbody>
          {docs.map((doc)=><tr key={doc.id}><td><b>{docLabels[doc.tipo] || doc.tipo}</b><small className="table-subline">{doc.numero || "Aguardando número"}{doc.simulado ? " · SIMULADO" : ""}</small></td><td>#{doc.venda?.numero || "—"}</td><td>{doc.venda?.cliente?.nome || "Consumidor"}</td><td>{formatCurrency(doc.valorTotal)}</td><td>{doc.ambiente === "PRODUCAO" ? "Produção" : "Homologação"}</td><td><span className={`badge badge--${statusTones[doc.status]||'muted'}`}>{statusLabel(doc)}</span></td><td><div className="table-actions"><button className="icon-button table-action" onClick={()=>setDetailId(doc.id)} title="Detalhes" aria-label="Detalhes do documento"><Eye size={15}/></button>{canIssue && canRequeue(doc) && <button className="icon-button table-action" onClick={()=>processMutation.mutate(doc.id)} title="Processar" aria-label="Processar documento" disabled={processMutation.isPending}><Send size={15}/></button>}{canCancel && canCancelDoc(doc) && <button className="icon-button table-action fiscal-cancel" onClick={()=>{setCancelDoc(doc);setCancelReason("");}} title={canAbandonDoc(doc)?"Encerrar sem transmissão":"Cancelar"} aria-label={canAbandonDoc(doc)?"Encerrar sem transmissão":"Cancelar documento"}><Ban size={15}/></button>}</div></td></tr>)}
          {!docs.length && <FiscalEmpty query={docsQuery} cols={7} icon={FileText} text="Nenhum documento encontrado."/>}
        </tbody></table></div>
      </section>}

      {tab === "NFCE" && canManage && <NfceSettings key={selectedCompany?.id} companyId={selectedCompany?.id} onGeneralSettings={()=>setTab("CONFIG")}/>}
      {tab === "CONFIG" && <section className="panel fiscal-config-panel">
        <FiscalTitle icon={Building2} title={config.empresa?.nomeFantasia||selectedCompany?.nomeFantasia||"Configuração do CNPJ"} description={(config.empresa?.razaoSocial||"")+" · "+(config.empresa?.cnpj||selectedCompany?.cnpj||"CNPJ não informado")}/>
        {configQuery.isLoading&&<div className="admin-empty"><RefreshCw size={22}/>Carregando configuração...</div>}
        {configQuery.isError&&<InlineNotice tone="error">{getApiErrorMessage(configQuery.error)}</InlineNotice>}
        {configQuery.isSuccess&&<div className="fiscal-config-form">
          <FiscalGroup icon={Server} title="Regime e provedor" description="Ambiente de operação e identificação da conta fiscal."/>
          <FormField label="Regime tributário"><StyledSelect className="form-control" value={configForm.regime} onChange={(e)=>setConfigForm({...configForm,regime:e.target.value})} disabled={!canManage||config.nfceHabilitada}>{Object.entries(regimeLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</StyledSelect></FormField>
          <FormField label="Ambiente"><StyledSelect className="form-control" value={configForm.ambiente} onChange={(e)=>setConfigForm({...configForm,ambiente:e.target.value})} disabled={!canManage||config.nfceHabilitada}><option value="HOMOLOGACAO">Homologação</option><option value="PRODUCAO">Produção</option></StyledSelect></FormField>
          <FormField label="Provedor fiscal"><input className="form-control" placeholder="Ex.: development" value={configForm.provedorFiscal} onChange={(e)=>setConfigForm({...configForm,provedorFiscal:e.target.value})} disabled={!canManage}/></FormField>
          <FormField label="Referência da conta no provedor"><input className="form-control" value={configForm.provedorContaReferencia} onChange={(e)=>setConfigForm({...configForm,provedorContaReferencia:e.target.value})} disabled={!canManage}/></FormField>
          <FiscalGroup icon={FileCheck2} title="Documentos e município"/>
          <FormField label="Série NF-e"><input className="form-control" value={configForm.serieNfe} onChange={(e)=>setConfigForm({...configForm,serieNfe:e.target.value})} disabled={!canManage}/></FormField>
          <FormField label="Série NFC-e"><input className="form-control" value={configForm.serieNfce} onChange={(e)=>setConfigForm({...configForm,serieNfce:e.target.value})} disabled={!canManage}/></FormField>
          <FormField label="Série NFS-e"><input className="form-control" value={configForm.serieNfse} onChange={(e)=>setConfigForm({...configForm,serieNfse:e.target.value})} disabled={!canManage}/></FormField>
          <FormField label="Código IBGE do município"><input className="form-control" maxLength="7" value={configForm.codigoMunicipioIbge} onChange={(e)=>setConfigForm({...configForm,codigoMunicipioIbge:e.target.value.replace(/\D/g,'')})} disabled={!canManage||config.nfceHabilitada}/></FormField>
          <FormField label="Natureza da operação" className="fiscal-wide"><input className="form-control" placeholder="Ex.: Venda de mercadorias" value={configForm.naturezaOperacaoPadrao} onChange={(e)=>setConfigForm({...configForm,naturezaOperacaoPadrao:e.target.value})} disabled={!canManage}/></FormField>
          <FiscalGroup icon={KeyRound} title="Certificado digital"/>
          <FormField label="Referência do certificado"><input className="form-control" placeholder="Alias / ID no provedor" value={configForm.certificadoReferencia} onChange={(e)=>setConfigForm({...configForm,certificadoReferencia:e.target.value})} disabled={!canManage}/></FormField>
          <FormField label="Validade do certificado"><input className="form-control" type="date" value={configForm.certificadoValidoAte} onChange={(e)=>setConfigForm({...configForm,certificadoValidoAte:e.target.value})} disabled={!canManage}/></FormField>
          <FiscalGroup icon={ListChecks} title="Preferências de emissão"/>
          <FormField label="Documento padrão"><StyledSelect className="form-control" value={configForm.tipoDocumentoPadrao} onChange={(e)=>setConfigForm({...configForm,tipoDocumentoPadrao:e.target.value})} disabled={!canManage||config.nfceHabilitada}><option value="">Manual</option>{Object.entries(docLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</StyledSelect></FormField>
          <label className="fiscal-auto"><input type="checkbox" checked={configForm.emissaoAutomaticaVenda} onChange={(e)=>setConfigForm({...configForm,emissaoAutomaticaVenda:e.target.checked})} disabled={!canManage||config.nfceHabilitada}/><span><strong>Adicionar documento automaticamente à fila após a venda</strong><small>O PointVet prepara o rascunho. A transmissão oficial continua dependendo do provedor.</small></span></label>
        </div>}
        {configForm.regime==="SIMPLES_NACIONAL"&&<section className="panel form-stack" style={{padding:16,marginTop:16}}>
          <FiscalTitle icon={Calculator} title="IBS e CBS — Simples Nacional" description="Perfil fiscal para as emissões de 2027."/>
          <InlineNotice tone="info">Os percentuais efetivos devem ser confirmados pela contabilidade para a competência. O piloto aceita somente comércio varejista dentro do DAS; a emissão de 2027 depende de liberação específica em homologação.</InlineNotice>
          <div className="fiscal-item-grid">
            <FormField label="Regime de IBS/CBS"><StyledSelect className="form-control" value={configForm.nfceRtcConfig.modo} disabled={!canManage||config.nfceHabilitada} onChange={e=>setConfigForm({...configForm,nfceRtcConfig:{...emptyRtc(),modo:e.target.value}})}><option value="">Não configurado</option><option value="DAS">Dentro do DAS (Simples Nacional)</option><option value="REGULAR">Regime regular de IBS/CBS (futuro)</option></StyledSelect></FormField>
            {configForm.nfceRtcConfig.modo==="DAS"&&<FormField label="Competência IBS/CBS"><input className="form-control" type="month" min="2027-01" max="2027-12" value={configForm.nfceRtcConfig.competencia} disabled={!canManage||config.nfceHabilitada} onChange={e=>setConfigForm({...configForm,nfceRtcConfig:{...configForm.nfceRtcConfig,competencia:e.target.value}})}/></FormField>}
            {configForm.nfceRtcConfig.modo==="DAS"&&[["aliquotaIbs","Alíquota efetiva IBS (%)"],["aliquotaCbs","Alíquota efetiva CBS (%)"]].map(([key,label])=><FormField key={key} label={label}><input className="form-control" type="number" min="0.0001" max="100" step="0.0001" value={configForm.nfceRtcConfig[key]} disabled={!canManage||config.nfceHabilitada} onChange={e=>setConfigForm({...configForm,nfceRtcConfig:{...configForm.nfceRtcConfig,[key]:e.target.value}})}/></FormField>)}
            {configForm.nfceRtcConfig.modo&&<FormField label="Referência contábil IBS/CBS" className="fiscal-wide"><input className="form-control" maxLength={180} placeholder="Ex.: orientação contábil / PGDAS-D da competência" value={configForm.nfceRtcConfig.referencia} disabled={!canManage||config.nfceHabilitada} onChange={e=>setConfigForm({...configForm,nfceRtcConfig:{...configForm.nfceRtcConfig,referencia:e.target.value}})}/></FormField>}
          </div>
          {configForm.nfceRtcConfig.modo==="REGULAR"&&<InlineNotice tone="warning">Preferência registrada, mas este regime ainda não permite emissão nativa.</InlineNotice>}
          {config.nfceHabilitada&&<InlineNotice tone="warning">Desative o piloto NFC-e antes de alterar o perfil tributário.</InlineNotice>}
        </section>}
        {configForm.ambiente === "PRODUCAO" && <InlineNotice tone="warning">Antes de usar Produção, conecte e homologue o provedor fiscal escolhido. O simulador <b>development</b> é bloqueado em Produção.</InlineNotice>}
        {canManage && <div className="fiscal-config-actions"><button className="primary-button" onClick={()=>configMutation.mutate()} disabled={configMutation.isPending||!configQuery.isSuccess}><Save size={17}/>{configMutation.isPending?"Salvando...":"Salvar configuração"}</button></div>}
      </section>}

      <Modal icon={Calculator} size="lg" open={Boolean(itemModal)} onClose={()=>setItemModal(null)} title={itemModal ? `Tributação — ${itemModal.nome}` : "Tributação"} subtitle={itemModal?.tipo === "PRODUTO" ? "Dados usados para NF-e/NFC-e." : "Dados usados para NFS-e."} footer={<><button className="secondary-button" onClick={()=>setItemModal(null)}>Cancelar</button><button className="primary-button" onClick={()=>itemMutation.mutate()} disabled={itemMutation.isPending || (itemForm.rtcEnabled&&itemForm.rtcReference.trim().length<3) || (itemModal?.tipo==="PRODUTO"&&itemForm.cstCsosn==="500"&&itemForm.stEnabled&&(!itemForm.stFcpChoice||![itemForm.nfceIcmsSt.referencia,itemForm.nfceIcmsSt.baseUnit,itemForm.nfceIcmsSt.aliquota,itemForm.nfceIcmsSt.substitutoUnit,itemForm.nfceIcmsSt.retidoUnit,...(itemForm.nfceIcmsSt.fcp?Object.values(itemForm.nfceIcmsSt.fcp):[])].every(v=>String(v).trim())))}><Save size={16}/>{itemMutation.isPending?"Salvando...":"Salvar"}</button></>}>
        <div className="modal-body form-stack admin-fiscal-modal"><InlineNotice tone="error">{error}</InlineNotice>
          {itemModal?.tipo === "PRODUTO" ? <div className="fiscal-item-grid"><FormField label="NCM"><input className="form-control" maxLength="8" value={itemForm.ncm} onChange={(e)=>setItemForm({...itemForm,rtcEnabled:false,ncm:e.target.value.replace(/\D/g,'')})}/></FormField><FormField label="CEST"><input className="form-control" maxLength="7" value={itemForm.cest} onChange={(e)=>setItemForm({...itemForm,rtcEnabled:false,cest:e.target.value.replace(/\D/g,'')})}/></FormField><FormField label="CFOP"><input className="form-control" maxLength="4" value={itemForm.cfop} onChange={(e)=>setItemForm({...itemForm,rtcEnabled:false,cfop:e.target.value.replace(/\D/g,'')})}/></FormField><FormField label="Origem"><input className="form-control" maxLength="1" value={itemForm.origemMercadoria} onChange={(e)=>setItemForm({...itemForm,rtcEnabled:false,origemMercadoria:e.target.value.replace(/\D/g,'')})}/></FormField><FormField label="CST / CSOSN"><input className="form-control" maxLength="4" value={itemForm.cstCsosn} onChange={(e)=>setItemForm({...itemForm,rtcEnabled:false,cstCsosn:e.target.value.replace(/\D/g,'')})}/></FormField><FormField label="Alíquota ICMS (%)"><input className="form-control" type="number" min="0" max="100" step="0.01" value={itemForm.aliquotaIcms} onChange={(e)=>setItemForm({...itemForm,aliquotaIcms:e.target.value})}/></FormField></div> : <div className="fiscal-item-grid"><FormField label="Código do serviço municipal"><input className="form-control" value={itemForm.codigoServicoMunicipal} onChange={(e)=>setItemForm({...itemForm,codigoServicoMunicipal:e.target.value})}/></FormField><FormField label="Alíquota ISS (%)"><input className="form-control" type="number" min="0" max="100" step="0.01" value={itemForm.aliquotaIss} onChange={(e)=>setItemForm({...itemForm,aliquotaIss:e.target.value})}/></FormField></div>}
          {itemModal?.tipo==="PRODUTO"&&<section className="panel form-stack" style={{padding:16}}>
            <strong>IBS/CBS — classificação do produto</strong>
            <InlineNotice tone="info">Confirme com a contabilidade se este produto se enquadra em comércio varejista integralmente tributado dentro do DAS. Não marque por padrão.</InlineNotice>
            <label className="fiscal-auto"><input type="checkbox" checked={itemForm.rtcEnabled} onChange={e=>setItemForm({...itemForm,rtcEnabled:e.target.checked})}/><span><strong>Confirmar perfil de varejo no DAS</strong><small>Atividade 01 · CST 000 · Classificação tributária 000001.</small></span></label>
            {itemForm.rtcEnabled&&<FormField label="Referência da classificação IBS/CBS"><input className="form-control" maxLength={180} value={itemForm.rtcReference} onChange={e=>setItemForm({...itemForm,rtcReference:e.target.value})}/></FormField>}
          </section>}
          {itemModal?.tipo==="PRODUTO"&&itemForm.cstCsosn==="500"&&<section className="panel form-stack" style={{padding:16}}>
            <strong>ICMS-ST retido — NFC-e nativa</strong>
            <InlineNotice tone="info">Para o Simples Nacional, CFOP 5405. Informe os valores por unidade do catálogo e a referência conferida pela contabilidade. Não calcule a retenção com base no preço de venda.</InlineNotice>
            <label className="fiscal-auto"><input type="checkbox" checked={itemForm.stEnabled} onChange={e=>setItemForm({...itemForm,stEnabled:e.target.checked})}/><span><strong>Informar dados de retenção</strong><small>Sem esses dados, o piloto nativo não emitirá este item.</small></span></label>
            {itemForm.stEnabled&&<><FormField label="Referência fiscal / documento de origem"><input className="form-control" maxLength={180} value={itemForm.nfceIcmsSt.referencia} onChange={e=>setItemForm({...itemForm,nfceIcmsSt:{...itemForm.nfceIcmsSt,referencia:e.target.value}})}/></FormField>
              <div className="fiscal-item-grid">{[["baseUnit","Base ST por unidade (R$)"],["aliquota","Alíquota ST (%)"],["substitutoUnit","ICMS do substituto por unidade (R$)"],["retidoUnit","ICMS-ST retido por unidade (R$)"]].map(([field,label])=><FormField key={field} label={label}><input className="form-control" type="number" step="0.0001" min="0" max={field==="aliquota"?100:999999999} value={itemForm.nfceIcmsSt[field]} onChange={e=>setItemForm({...itemForm,nfceIcmsSt:{...itemForm.nfceIcmsSt,[field]:e.target.value}})}/></FormField>)}</div>
              <FormField label="FCP-ST retido"><StyledSelect className="form-control" value={itemForm.stFcpChoice} onChange={e=>setItemForm({...itemForm,stFcpChoice:e.target.value,nfceIcmsSt:{...itemForm.nfceIcmsSt,fcp:e.target.value==="sim"?(itemForm.nfceIcmsSt.fcp||emptyFcp()):null}})}><option value="">Selecione conforme orientação fiscal</option><option value="nao">Não se aplica</option><option value="sim">Informar retenção</option></StyledSelect></FormField>
              {itemForm.nfceIcmsSt.fcp&&<div className="fiscal-item-grid">{[["baseUnit","Base FCP por unidade (R$)"],["aliquota","Alíquota FCP (%)"],["retidoUnit","FCP retido por unidade (R$)"]].map(([field,label])=><FormField key={field} label={label}><input className="form-control" type="number" min="0" step="0.0001" max={field==="aliquota"?100:999999999} value={itemForm.nfceIcmsSt.fcp[field]} onChange={e=>setItemForm({...itemForm,nfceIcmsSt:{...itemForm.nfceIcmsSt,fcp:{...itemForm.nfceIcmsSt.fcp,[field]:e.target.value}}})}/></FormField>)}</div>}
            </>}
          </section>}
        </div>
      </Modal>

      <Modal icon={FileText} open={Boolean(issueSale)} onClose={()=>setIssueSale(null)} title={issueSale ? `Venda #${issueSale.numero}` : "Novo documento"} subtitle="Selecione o documento e revise a validação antes de enviar." footer={<><button className="secondary-button" onClick={()=>setIssueSale(null)}>Cancelar</button><button className="primary-button" onClick={()=>issueMutation.mutate()} disabled={issueMutation.isPending || !validationQuery.isSuccess || validationQuery.isFetching || !validation?.ok || (contingencia&&(!validation?.contingenciaDisponivel||motivoContingencia.trim().length<15))}>{processNow ? "Criar e processar" : "Adicionar à fila"}</button></>}>
        <div className="modal-body form-stack admin-fiscal-modal"><InlineNotice tone="error">{error}</InlineNotice>
          <FormField label="Tipo de documento"><StyledSelect className="form-control" value={issueType} onChange={(e)=>{setIssueType(e.target.value);setProcessNow(false);setContingencia(false);setMotivoContingencia("");}}>{availableTypes(issueSale).map((type)=><option key={type} value={type}>{docLabels[type]}</option>)}</StyledSelect></FormField>
          {validationQuery.isLoading ? <InlineNotice tone="info">Validando venda...</InlineNotice> : validationQuery.isError ? <InlineNotice tone="error">{getApiErrorMessage(validationQuery.error)}</InlineNotice> : validation ? <><InlineNotice tone={validation.ok ? "success" : "error"}>{validation.ok ? `Venda pronta para ${docLabels[issueType]}. Valor deste documento: ${formatCurrency(validation.valorDocumento)}.` : "Há pendências antes de processar este documento."}</InlineNotice>{validation.issues?.map((x)=><div className="fiscal-validation fiscal-validation--error" key={x}><AlertTriangle size={14}/>{x}</div>)}{validation.warnings?.map((x)=><div className="fiscal-validation" key={x}><AlertTriangle size={14}/>{x}</div>)}</> : null}
          {validation?.particaoFiscal&&<section className="panel form-stack" style={{padding:14}}><strong>Separação fiscal desta venda</strong><div>Venda integral: <b>{formatCurrency(validation.particaoFiscal.totalVenda)}</b></div><FiscalShares partition={validation.particaoFiscal} selected={issueType}/>{validation.valorDocumento!=null&&<div>Valor deste documento: <b>{formatCurrency(validation.valorDocumento)}</b></div>}<small className="muted-text">{issueType==="RECIBO"?"O recibo representa a venda inteira e não é uma nota fiscal.":"Os valores são rateados a partir dos pagamentos já registrados. Nenhuma nova cobrança será realizada."}</small></section>}
          {issueType==="NFCE"&&validation?.contingenciaDisponivel&&<section className="form-stack"><label className="fiscal-auto"><input type="checkbox" checked={contingencia} onChange={e=>setContingencia(e.target.checked)}/><span><strong>Preparar em contingência</strong><small>Use somente se a SEFAZ estiver indisponível e a nota ainda não tiver número. Homologação, sem valor fiscal.</small></span></label>{contingencia&&<FormField label="Motivo técnico da contingência"><textarea className="form-control" rows={3} maxLength={255} value={motivoContingencia} onChange={e=>setMotivoContingencia(e.target.value)} placeholder="Descreva a indisponibilidade (mínimo 15 caracteres)."/></FormField>}</section>}
          {issueType==="NFCE"&&config.nfceHabilitada?<InlineNotice tone="info">A NFC-e será enviada pela fila, sem bloquear o caixa. Aguarde o retorno da SEFAZ.</InlineNotice>:<label className="fiscal-auto"><input type="checkbox" checked={processNow} onChange={(e)=>setProcessNow(e.target.checked)}/><span><strong>Processar agora</strong><small>Em homologação com provedor development, gera apenas uma autorização simulada sem validade fiscal.</small></span></label>}
        </div>
      </Modal>

      <Modal icon={ReceiptText} size="lg" open={Boolean(detailId)} onClose={()=>{setDetailId(null);setAlterarContingencia(false);setMotivoContingencia("");}} title={detail ? `${docLabels[detail.tipo] || detail.tipo} ${detail.numero || ''}` : "Documento fiscal"} subtitle={detail ? `Venda #${detail.venda?.numero || '—'} · ${statusLabel(detail)}` : "Carregando..."} footer={<><button className="secondary-button" onClick={()=>setDetailId(null)}>Fechar</button>{detail && canIssue && canRequeue(detail) && <button className="primary-button" onClick={()=>processMutation.mutate(detail.id)} disabled={processMutation.isPending}><Send size={14}/> {isNativeDoc(detail)?"Enfileirar":"Processar"}</button>}</>}>
        <div className="modal-body fiscal-detail admin-fiscal-modal"><InlineNotice tone="error">{error}</InlineNotice>{detailQuery.isError&&<InlineNotice tone="error">{getApiErrorMessage(detailQuery.error)}</InlineNotice>}
          {detail && <><div className="fiscal-detail-grid"><div><span>Status</span><strong>{statusLabel(detail)}</strong></div><div><span>Ambiente</span><strong>{detail.ambiente}</strong></div><div><span>Valor</span><strong>{formatCurrency(detail.valorTotal)}</strong></div><div><span>Emissão</span><strong>{detail.emitidoEm ? formatDateTime(detail.emitidoEm) : "—"}</strong></div><div><span>Protocolo</span><strong>{detail.protocolo || "—"}</strong></div><div><span>Chave</span><strong className="fiscal-break">{detail.chave || (detail.simulado ? "Simulação sem chave oficial" : "—")}</strong></div></div>{isNativeDoc(detail)&&<><InlineNotice tone="warning">NFC-e nativa de homologação, sem valor fiscal. {detail.respostaProvedor?.encerramento==="NAO_TRANSMITIDA"?"Encerrada localmente antes da transmissão; número reservado não reutilizável.":detail.nfceCStat?"SEFAZ: "+detail.nfceCStat:"Aguardando retorno da SEFAZ."}</InlineNotice>{detail.nfceContingenciaMotivo&&<InlineNotice tone="warning"><strong>Contingência de homologação</strong> · {detail.nfceContingenciaMotivo}{detail.nfceContingenciaPreparadaEm&&<> · Preparada em {formatDateTime(detail.nfceContingenciaPreparadaEm)}</>}{detail.status==="CONTINGENCIA"&&<> · {Date.now()-new Date(detail.nfceContingenciaPreparadaEm).getTime()>86400000?"Atenção: mais de 24h sem autorização. Confira imediatamente com a SEFAZ.":"Pendente de autorização; acompanhe a fila até a confirmação."}</>}</InlineNotice>}{canIssue&&detail.contingenciaDisponivel&&canAbandonDoc(detail)&&!detail.nfceSerieId&&!detail.nfceContingenciaMotivo&&<section className="form-stack">{!alterarContingencia?<button className="secondary-button" onClick={()=>{setAlterarContingencia(true);setMotivoContingencia("");}}><AlertTriangle size={16}/>Solicitar contingência</button>:<><FormField label="Motivo técnico (15–255 caracteres)"><textarea className="form-control" maxLength={255} rows={3} value={motivoContingencia} onChange={e=>setMotivoContingencia(e.target.value)}/></FormField><button className="primary-button" disabled={contingencyMutation.isPending||motivoContingencia.trim().length<15} onClick={()=>contingencyMutation.mutate()}>Confirmar contingência de homologação</button><button className="secondary-button" onClick={()=>setAlterarContingencia(false)}>Voltar</button></>}</section>}<div className="nfce-doc-actions">{detail.status==="CONTINGENCIA"&&detail.nfceContingenciaPreparadaEm&&<button className="primary-button" disabled={downloadBusy} onClick={()=>download(detail,"pdf-contingencia")}><Printer size={16}/>DANFE em contingência (duas vias)</button>}{canIssue&&detail.chave&&detail.status!=="PROCESSANDO"&&<button className="secondary-button" disabled={consultMutation.isPending} onClick={()=>consultMutation.mutate(detail.id)}><SearchCheck size={16}/>Consultar SEFAZ</button>}{["AUTORIZADO","CANCELADO"].includes(detail.status)&&detail.nfceXmlSha256&&<button className="secondary-button" disabled={downloadBusy} onClick={()=>download(detail,"xml")}><Download size={16}/>Baixar XML</button>}{detail.status==="AUTORIZADO"&&detail.nfceXmlSha256&&<button className="primary-button" disabled={downloadBusy} onClick={()=>download(detail,"pdf")}><Printer size={16}/>DANFE 80 mm (PDF)</button>}{canCancel&&canCancelDoc(detail)&&<button className="secondary-button" onClick={()=>{setDetailId(null);setCancelDoc(detail);setCancelReason("");}}><Ban size={16}/>Cancelar NFC-e</button>}</div></>}{detail.simulado && <InlineNotice tone="warning">Documento simulado em homologação. Não possui validade fiscal.</InlineNotice>}{detail.tipo === "RECIBO" && <InlineNotice tone="info">Recibo interno do PointVet. Não substitui NF-e, NFC-e ou NFS-e quando a legislação exigir documento fiscal.</InlineNotice>}{detail.mensagemErro && <InlineNotice tone="error">{detail.mensagemErro}</InlineNotice>}<section><h3>Itens</h3><div className="fiscal-detail-items">{Array.isArray(detail.itensSnapshot) ? detail.itensSnapshot.map((item,index)=><div key={item.vendaItemId||index}><span>{item.descricao||item.name} × {item.quantidade??item.q}</span><strong>{formatCurrency(item.valorTotal??(item.gross-item.discount)/100)}</strong></div>) : <span className="muted-text">Snapshot não disponível.</span>}</div></section>{Array.isArray(detail.pagamentosSnapshot)&&detail.pagamentosSnapshot.length>0&&<section><h3>Pagamentos vinculados ao documento</h3><div className="fiscal-detail-items">{detail.pagamentosSnapshot.map((p,index)=><div key={p.id||index}><span>{fiscalPaymentLabels[p.forma||p.code]||p.forma||p.code||"Pagamento"}{p.status==="PENDENTE"?" · A receber":""}</span><strong>{formatCurrency(p.valor??p.value/100)}</strong></div>)}</div><small className="muted-text">{detail.pagamentosSnapshot.every(p=>p.valorOriginal!=null||p.originalValue!=null)?"Valores atribuídos a partir dos recebimentos originais; não representam novos pagamentos.":"Registro histórico anterior ao rateio fiscal; valores registrados na época, preservados sem recálculo."}</small></section>}{detail.canceladoEm && <section><h3>Cancelamento</h3><p>{detail.motivoCancelamento || "Sem motivo informado."} · {formatDateTime(detail.canceladoEm)}</p></section>}</>}
        </div>
      </Modal>

      <Modal icon={Ban} open={Boolean(cancelDoc)} onClose={()=>setCancelDoc(null)} title={canAbandonDoc(cancelDoc)?"Encerrar sem transmissão":"Cancelar documento"} subtitle={cancelDoc ? `${docLabels[cancelDoc.tipo]} · Venda #${cancelDoc.venda?.numero || '—'}` : ""} footer={<><button className="secondary-button" onClick={()=>setCancelDoc(null)}>Voltar</button><button className="primary-button fiscal-danger" onClick={()=>cancelMutation.mutate()} disabled={cancelMutation.isPending || cancelReason.trim().length < (isNativeDoc(cancelDoc)?15:5) || (isNativeDoc(cancelDoc)&&cancelReason.trim().length>255)}><Ban size={14}/> {canAbandonDoc(cancelDoc)?"Confirmar encerramento":"Confirmar cancelamento"}</button></>}>
        <div className="modal-body form-stack admin-fiscal-modal"><InlineNotice tone="error">{error}</InlineNotice><InlineNotice tone="warning">{canAbandonDoc(cancelDoc)?"Este documento nunca foi transmitido. Informe uma justificativa de 15 a 255 caracteres. Se já houver número reservado, ele não será reutilizado. A venda e o estoque permanecem inalterados.":isNativeDoc(cancelDoc)?"Envie uma justificativa de 15 a 255 caracteres. O cancelamento depende da confirmação da SEFAZ e não estorna o pagamento nem restaura o estoque.":"Documentos oficiais só podem ser cancelados após confirmação do órgão fiscal. Recibos e simulações podem ser cancelados localmente."}</InlineNotice><FormField label="Motivo"><textarea className="form-control form-control--textarea" rows="4" value={cancelReason} onChange={(e)=>setCancelReason(e.target.value)} placeholder="Informe o motivo do cancelamento..."/></FormField></div>
      </Modal>
    </div>
  );
}



function FiscalTitle({icon:Icon,title,description}){
 return <div className="panel__heading admin-fiscal-heading"><span className="settings-section__icon"><Icon size={21}/></span><div><h2>{title}</h2>{description&&<p>{description}</p>}</div></div>;
}
function FiscalGroup({icon:Icon,title,description}){
 return <div className="admin-fiscal-group"><Icon size={19}/><div><h3>{title}</h3>{description&&<p>{description}</p>}</div></div>;
}
function FiscalToolbar({query,search,onSearch,placeholder,children}){
 return <div className="admin-list-toolbar"><label className="admin-search"><Search size={18}/><input aria-label={placeholder} placeholder={placeholder} value={search} onChange={e=>onSearch(e.target.value)}/></label>{children}<span className="admin-result-count">{query.isSuccess?(query.data?.length||0)+" registro(s)":""}</span><button className="secondary-button" onClick={()=>query.refetch()} disabled={query.isFetching}><RefreshCw size={16}/>{query.isFetching?"Atualizando...":"Atualizar"}</button></div>;
}
function FiscalEmpty({query,cols,icon:Icon,text}){
 return <tr><td colSpan={cols} className="empty-cell"><div className="admin-empty"><Icon size={28}/><strong>{query.isError?getApiErrorMessage(query.error):query.isLoading?"Carregando...":text}</strong></div></td></tr>;
}

