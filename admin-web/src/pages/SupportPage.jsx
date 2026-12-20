import { useEffect, useMemo, useRef, useState } from "react";
import { useIsFetching, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Building2, CheckCircle2, ChevronRight, CircleHelp, Clock3,
  Headset, Inbox, ListFilter, MessageCircle, MessageSquare, Plus, RefreshCw,
  Search, Send, X,
} from "lucide-react";
import StyledSelect from "../components/StyledSelect.jsx";
import Modal from "../components/Modal.jsx";
import {SupportAttachmentPicker,SupportMessageAttachments,encodeSupportFiles} from "../components/SupportAttachments.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api, { getApiErrorMessage } from "../lib/api.js";
import "../operations-redesign.css";
import "../support-redesign.css";

const STATUSES = {
  ABERTO: { label: "Aberto", title: "Abertos", tone: "blue", icon: Inbox },
  EM_ANALISE: { label: "Em análise", title: "Em análise", tone: "purple", icon: Clock3 },
  AGUARDANDO_CLIENTE: { label: "Aguardando cliente", title: "Aguardando cliente", tone: "amber", icon: MessageSquare },
  RESOLVIDO: { label: "Resolvido", title: "Resolvidos", tone: "green", icon: CheckCircle2 },
};
const CATEGORIES = {
  GERAL: "Geral", ACESSO: "Acesso", FINANCEIRO: "Financeiro",
  ERRO: "Problema técnico", SUGESTAO: "Sugestão",
};
const normalize = (value) => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").trim();
const statusLabel = (value) => STATUSES[value]?.label ?? String(value || "Não informado").replaceAll("_", " ");
const categoryLabel = (value) => CATEGORIES[value] ?? value ?? "Geral";
const dateLabel = (value) => value ? new Date(value).toLocaleDateString("pt-BR") : "—";
const timeLabel = (value) => value ? new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
const dateTime = (value) => value ? dateLabel(value) + " às " + timeLabel(value) : "—";
const initials = (name) => (name || "Cliente").trim().split(/\s+/).slice(0, 2).map(x => x[0]).join("").toUpperCase();

function StatusBadge({ value }) {
  const status = STATUSES[value];
  return <span className={"pv-support-status pv-support-tone-" + (status?.tone || "neutral")}>
    <span className="pv-support-dot" aria-hidden="true" />{statusLabel(value)}
  </span>;
}

function EmptyState({ icon: Icon = MessageCircle, title, text, children }) {
  return <div className="pv-support-empty">
    <span className="pv-support-empty-icon"><Icon size={27} aria-hidden="true" /></span>
    <strong>{title}</strong>{text && <p>{text}</p>}{children}
  </div>;
}

// Distinct query keys AND workspace state across organizations, users and roles.
// The API continues to enforce tenant membership and platform authorization.
export default function SupportPage({ platform = false }) {
  const { user, selectedCompany } = useAuth();
  const identity = user?.id || user?.email || "session";
  const scope = platform ? "platform" : selectedCompany?.organizacaoId || selectedCompany?.id;
  if (!user || !scope) return null;
  return <SupportWorkspace key={JSON.stringify([identity, scope, platform])} platform={platform} identity={identity} scope={scope} />;
}

function SupportWorkspace({ platform, identity, scope }) {
  const base = platform ? "/saas/plataforma/suporte" : "/saas/suporte";
  const queryKey = useMemo(() => ["support", base, identity, scope], [base, identity, scope]);
  const qc = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [newTicket, setNewTicket] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [fileDrafts, setFileDrafts] = useState({});
  const context = {identity,scope,platform};
  const list = useQuery({
    queryKey, queryFn: async ({ signal }) => (await api.get(base, { signal })).data.dados,
    refetchInterval: 60000,
  });
  const tickets = list.data ?? [];
  const counts = useMemo(() => Object.fromEntries(Object.keys(STATUSES).map(state => [state, tickets.filter(t => t.status === state).length])), [tickets]);
  const shown = tickets.filter(t =>
    (!statusFilter || t.status === statusFilter) &&
    (!categoryFilter || t.category === categoryFilter) &&
    (!search.trim() || normalize([t.subject, categoryLabel(t.category), statusLabel(t.status), platform ? t.organizationName : ""].join(" ")).includes(normalize(search)))
  );
  const activeTicket = tickets.find(t => t.id === selected);
  const refresh = () => qc.invalidateQueries({ queryKey });
  const fetching = useIsFetching({ queryKey }) > 0;
  function select(id) { setSelected(id); }
  function opened(id) {
    setNewTicket(false); setSearch(""); setStatusFilter(""); setCategoryFilter(""); setSelected(id); refresh();
  }
  function setDraft(id, value) { setDrafts(current => ({ ...current, [id]: value })); }
  function setFiles(id,value){setFileDrafts(current=>({...current,[id]:value}));}
  return <div className="page-stack pv-operation-page pv-support-page">
    <section className="page-heading pv-operation-hero">
      <div className="pv-care-title"><span className="pv-care-title-icon"><Headset size={27} aria-hidden="true" /></span>
        <div><h1>Central de Suporte</h1><p>{platform ? "Gerencie os chamados das organizações e acompanhe cada conversa." : "Estamos aqui para ajudar. Abra chamados e acompanhe as respostas da equipe PointVet."}</p></div>
      </div>
      <div className="pv-support-hero-actions">
        <button type="button" className="secondary-button" onClick={refresh} disabled={fetching}><RefreshCw size={17} className={fetching ? "pv-support-spinning" : ""} />Atualizar</button>
        {!platform && <button type="button" className="primary-button" onClick={() => setNewTicket(true)}><Plus size={18} />Novo chamado</button>}
      </div>
    </section>

    {!platform && <div className="pv-support-note"><Headset size={17} aria-hidden="true" /><span>Suporte por chamados, sem atendimento ao vivo. Somente gestores da organização têm acesso.</span></div>}

    <section className="pv-support-metrics" aria-label="Situação dos chamados">
      {Object.entries(STATUSES).map(([value, entry]) => {
        const Icon = entry.icon;
        return <button type="button" key={value} aria-pressed={statusFilter === value}
          onClick={() => setStatusFilter(statusFilter === value ? "" : value)} className="pv-support-metric">
          <span className={"pv-support-metric-icon pv-support-tone-" + entry.tone}><Icon size={20} aria-hidden="true" /></span>
          <span className="pv-support-metric-copy"><span>{entry.title}</span><strong>{list.data ? counts[value] : "—"}</strong></span>
        </button>;
      })}
    </section>

    <section className={"pv-support-workspace" + (selected ? " has-thread" : "")}>
      <aside className="panel pv-support-inbox" aria-label={platform ? "Fila de chamados" : "Meus chamados"}>
        <header className="pv-support-inbox-head">
          <div className="pv-support-inbox-title"><div><h2>{platform ? "Fila de chamados" : "Meus chamados"}</h2><p>{list.data ? shown.length + " de " + tickets.length + " chamados recentes" : "Chamados recentes"}</p></div><Inbox size={21} aria-hidden="true" /></div>
          <label className="pv-support-search"><Search size={18} aria-hidden="true" /><input aria-label="Buscar chamados" placeholder={platform ? "Buscar assunto ou organização..." : "Buscar assunto..."} value={search} onChange={e => setSearch(e.target.value)} />
            {search && <button type="button" className="pv-support-clear" onClick={() => setSearch("")} aria-label="Limpar busca"><X size={16} /></button>}
          </label>
          <div className="pv-support-filters">
            <StyledSelect aria-label="Filtrar situação" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">Todos os status</option>{Object.entries(STATUSES).map(([v, entry]) => <option key={v} value={v}>{entry.label}</option>)}
            </StyledSelect>
            <StyledSelect aria-label="Filtrar categoria" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
              <option value="">Categorias</option>{Object.entries(CATEGORIES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </StyledSelect>
          </div>
        </header>
        <div className="pv-support-ticket-list" aria-label="Lista de chamados">
          {list.isError && <div className="pv-support-list-error alert alert--error" role="alert">{getApiErrorMessage(list.error)} <button type="button" className="ghost-button" onClick={() => list.refetch()}>Tentar novamente</button></div>}
          {list.isPending && <p className="pv-support-loading" role="status">Carregando chamados...</p>}
          {!list.isPending && !list.isError && !shown.length && <EmptyState icon={search || statusFilter || categoryFilter ? ListFilter : Inbox}
            title={tickets.length ? "Nenhum chamado encontrado" : "Nenhum chamado ainda"}
            text={tickets.length ? "Ajuste a busca ou os filtros." : platform ? "Novas solicitações aparecerão nesta fila." : "Quando precisar, abra um chamado para nossa equipe."}>
            {tickets.length ? <button type="button" className="ghost-button" onClick={() => { setSearch(""); setStatusFilter(""); setCategoryFilter(""); }}>Limpar filtros</button> : !platform && <button type="button" className="primary-button" onClick={() => setNewTicket(true)}><Plus size={16} /> Novo chamado</button>}
          </EmptyState>}
          {shown.map(ticket => <button type="button" className={"pv-support-ticket" + (selected === ticket.id ? " is-selected" : "")} key={ticket.id}
            aria-pressed={selected === ticket.id} onClick={() => select(ticket.id)}>
            <span className="pv-support-ticket-top"><strong>{ticket.subject}</strong><ChevronRight size={17} aria-hidden="true" /></span>
            {platform && <span className="pv-support-org"><Building2 size={14} aria-hidden="true" />{ticket.organizationName || "Organização"}</span>}
            <span className="pv-support-ticket-info"><span>{categoryLabel(ticket.category)}</span><time dateTime={ticket.updatedAt} title={dateTime(ticket.updatedAt)}>{dateLabel(ticket.updatedAt)} · {timeLabel(ticket.updatedAt)}</time></span>
            <StatusBadge value={ticket.status} />
          </button>)}
        </div>
      </aside>
      {selected ? <SupportThread key={selected} id={selected} ticket={activeTicket} queryKey={queryKey} base={base} platform={platform}
        reply={drafts[selected] || ""} setReply={value => setDraft(selected, value)} files={fileDrafts[selected] || []} setFiles={value=>setFiles(selected,value)} context={context} onBack={() => setSelected(null)} /> :
        <section className="panel pv-support-conversation pv-support-conversation--empty"><EmptyState icon={MessageCircle} title="Selecione um chamado"
          text={platform ? "Abra uma conversa da fila para responder e acompanhar a solicitação." : "Escolha um chamado na lista para ver a conversa e responder à equipe PointVet."} /></section>}
    </section>
    {newTicket && !platform && <NewTicketModal base={base} context={context} onClose={() => setNewTicket(false)} onOpened={opened} />}
  </div>;
}

function NewTicketModal({ base, context, onClose, onOpened }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("GERAL");
  const [message, setMessage] = useState("");
  const [files,setFiles]=useState([]);
  const open = useMutation({
    mutationFn: async () => {const attachments=await encodeSupportFiles(files,context);return api.post(base, { subject: subject.trim(), category, body: message.trim(), attachments },{timeout:90000});},
    onSuccess: response => onOpened(response.data.id),
  });
  const canSend = subject.trim().length >= 4 && Boolean(message.trim()) && !open.isPending;
  const formId = "pv-support-new-ticket";
  return <Modal open title="Novo chamado" subtitle="Conte como podemos ajudar." icon={Headset} size="md"
    onClose={() => { if (!open.isPending) onClose(); }}
    footer={<div className="pv-support-modal-footer">
      <button type="button" className="secondary-button" disabled={open.isPending} onClick={onClose}>Cancelar</button>
      <button type="submit" form={formId} className="primary-button" disabled={!canSend}><Send size={16} />{open.isPending ? "Enviando..." : "Abrir chamado"}</button>
    </div>}>
    <form className="pv-support-new-form" id={formId} onSubmit={e => { e.preventDefault(); if (canSend) open.mutate(); }}>
      {open.isError && <div className="alert alert--error" role="alert">{getApiErrorMessage(open.error)}</div>}
      <label className="field"><span>Assunto *</span><input required minLength={4} maxLength={160} value={subject} disabled={open.isPending} onChange={e => setSubject(e.target.value)} placeholder="Ex.: Dificuldade para registrar uma venda" /></label>
      <label className="field"><span>Categoria</span><StyledSelect aria-label="Categoria do chamado" value={category} disabled={open.isPending} onChange={e => setCategory(e.target.value)}>
        {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </StyledSelect></label>
      <label className="field"><span>Descrição *</span><textarea required rows={6} maxLength={4000} value={message} disabled={open.isPending} onChange={e => setMessage(e.target.value)} placeholder="Descreva o ocorrido, o que você tentou fazer e a mensagem de erro, se houver." /></label>
      <SupportAttachmentPicker files={files} onChange={setFiles} disabled={open.isPending}/>
      <div className="pv-support-form-hint"><span>Não inclua senhas ou dados de pagamento.</span><span>{message.length}/4000</span></div>
    </form>
  </Modal>;
}

function SupportThread({ id, ticket, queryKey, base, platform, reply, setReply, files, setFiles, context, onBack }) {
  const qc = useQueryClient();
  const threadKey = [...queryKey, id];
  const thread = useQuery({
    queryKey: threadKey, queryFn: async ({ signal }) => (await api.get(base + "/" + id, { signal })).data.dados,
    refetchInterval: 60000,
  });
  const [statusDraft, setStatusDraft] = useState(null);
  const logRef = useRef(null);
  const followBottom = useRef(true);
  const messages = thread.data?.messages ?? [];
  const actualStatus = thread.data?.status || ticket?.status;
  const currentStatus = statusDraft ?? actualStatus ?? "ABERTO";
  const respond = useMutation({
    mutationFn: async body => {const attachments=await encodeSupportFiles(files,context);return api.post(base + "/" + id + "/respostas", { body,attachments },{timeout:90000});},
    onSuccess: () => {
      followBottom.current = true;
      setReply("");
      setFiles([]);
      setStatusDraft(null);
      qc.invalidateQueries({ queryKey });
    },
  });
  const change = useMutation({
    mutationFn: async status => api.patch(base + "/" + id + "/status", { status }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey });
      setStatusDraft(null);
    },
  });
  useEffect(() => {
    if (followBottom.current && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages.length, messages.at(-1)?.id]);
  const canSend = thread.isSuccess && Boolean(reply.trim()||files.length) && !respond.isPending && !change.isPending;
  return <section className="panel pv-support-conversation" aria-label="Conversa do chamado">
    <header className="pv-support-thread-head">
      <div className="pv-support-thread-main">
        <button type="button" className="pv-support-back icon-button" onClick={onBack} aria-label="Voltar aos chamados"><ArrowLeft size={19} /></button>
        <span className="pv-support-thread-icon"><Headset size={24} aria-hidden="true" /></span>
        <div className="pv-support-thread-title"><h2>{thread.data?.subject || ticket?.subject || "Chamado"}</h2>
          <p>{platform && ticket?.organizationName ? ticket.organizationName + " · " : ""}{ticket ? categoryLabel(ticket.category) + " · Aberto em " + dateLabel(ticket.createdAt) : "Conversa do chamado"}</p>
        </div>
      </div>
      <div className="pv-support-thread-actions">{actualStatus && <StatusBadge value={actualStatus} />}
        <button type="button" className="pv-support-close icon-button" aria-label="Fechar conversa" onClick={onBack}><X size={18} /></button>
      </div>
    </header>
    {platform && thread.isSuccess && <div className="pv-support-status-editor">
      <label><span>Situação do chamado</span><StyledSelect aria-label="Situação do chamado" value={currentStatus} disabled={change.isPending || respond.isPending} onChange={e => setStatusDraft(e.target.value)}>
        {Object.entries(STATUSES).map(([value, entry]) => <option key={value} value={value}>{entry.label}</option>)}
      </StyledSelect></label>
      <button type="button" className="secondary-button" disabled={currentStatus === actualStatus || change.isPending || respond.isPending} onClick={() => change.mutate(currentStatus)}>{change.isPending ? "Salvando..." : "Salvar status"}</button>
    </div>}
    {change.isError && <div className="pv-support-thread-error alert alert--error" role="alert">{getApiErrorMessage(change.error)}</div>}
    <div className="pv-support-chat-scroll" ref={logRef} role="log" aria-label="Mensagens do chamado" aria-live="polite"
      onScroll={e => { const el = e.currentTarget; followBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 75; }}>
      {thread.isPending && <p className="pv-support-loading" role="status">Carregando conversa...</p>}
      {thread.isError && <div className="alert alert--error" role="alert">{getApiErrorMessage(thread.error)} <button type="button" className="ghost-button" onClick={() => thread.refetch()}>Tentar novamente</button></div>}
      {thread.isSuccess && messages.length === 0 && <EmptyState title="Nenhuma mensagem" text="As mensagens deste chamado aparecerão aqui." />}
      {messages.map((message, index) => {
        const ownSide = platform ? message.isStaff : !message.isStaff;
        const author = message.authorName || (message.isStaff ? "Equipe PointVet" : "Cliente");
        return <div key={message.id} className="pv-support-message-group">
          {(!index || dateLabel(messages[index - 1].createdAt) !== dateLabel(message.createdAt)) && <div className="pv-support-day"><time dateTime={message.createdAt}>{dateLabel(message.createdAt)}</time></div>}
          <article className={"pv-support-message " + (ownSide ? "is-own" : "is-other")} data-author-role={message.isStaff ? "staff" : "client"}>
            <span className={"pv-support-avatar" + (message.isStaff ? " is-staff" : "")} aria-hidden="true">{message.isStaff ? <Headset size={18} /> : initials(author)}</span>
            <div className="pv-support-message-content">
              <div className="pv-support-message-author">{author}{message.isStaff && <span>Equipe PointVet</span>}</div>
              <div className="pv-support-bubble">{message.body&&<p>{message.body}</p>}<SupportMessageAttachments attachments={message.attachments} base={base} ticketId={id} context={context}/><time dateTime={message.createdAt} title={dateTime(message.createdAt)}>{timeLabel(message.createdAt)}</time></div>
            </div>
          </article>
        </div>;
      })}
    </div>
    <form className="pv-support-composer" onSubmit={e => { e.preventDefault(); if (canSend) respond.mutate(reply.trim()); }}>
      {respond.isError && <div className="alert alert--error" role="alert">{getApiErrorMessage(respond.error)}</div>}
      {actualStatus === "RESOLVIDO" && <div className="pv-support-reopen"><CircleHelp size={16} aria-hidden="true" />Uma nova resposta reabre o chamado.</div>}
      <label htmlFor="pv-support-reply">Nova resposta</label>
      <textarea id="pv-support-reply" rows={3} maxLength={4000} value={reply} disabled={!thread.isSuccess || respond.isPending || change.isPending} onChange={e => setReply(e.target.value)} placeholder="Escreva sua mensagem ou anexe um arquivo..." />
      <SupportAttachmentPicker compact files={files} onChange={setFiles} disabled={!thread.isSuccess||respond.isPending||change.isPending}/>
      <div className="pv-support-composer-foot"><span>{reply.length}/4000 · Atendimento por chamados</span><button type="submit" className="primary-button" disabled={!canSend}><Send size={17} />{respond.isPending ? "Enviando..." : "Enviar resposta"}</button></div>
    </form>
  </section>;
}
