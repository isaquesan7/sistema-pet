import StyledSelect from "../components/StyledSelect.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownCircle,
  ArrowLeft,
  CalendarClock,
  UserRound,
  PawPrint,
  Stethoscope,
  Scissors,
  Package,
  CreditCard as DocumentIcon,
  ArrowUpCircle,
  Banknote,
  Boxes,
  CircleDollarSign,
  ClipboardList,
  ListChecks,
  ShieldCheck,
  CreditCard,
  Eye,
  Minus,
  PackageOpen,
  Plus,
  ReceiptText,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  WalletCards,
  UserPlus,
  LockKeyhole,
  History,
  XCircle,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { formatCurrency, formatDateTime } from "../lib/formatters.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import UnifiedPdvPreviewPage from "./UnifiedPdvPreviewPage.jsx";
import UnifiedCommandCheckoutModal from "../components/UnifiedCommandCheckoutModal.jsx";
import PdvUnifiedClosedSaleModal,{PdvClosedSaleModal} from "../components/PdvClosedSaleModal.jsx";
import {commandReviewMatches} from "../lib/unifiedModalCheckout.js";
import {pdvItemIconKind} from "../lib/pdvServiceIcon.js";
import {buildPdvHistoryRows} from "../lib/pdvHistoryRows.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import PdvSaleLayout,{PdvProductCard,PdvEmptyCart,PdvCustomerPicker,PdvTotals,PdvPaymentSection,PdvCheckoutButton} from "../components/PdvSaleLayout.jsx";
import "../pdv.css";
import PdvOrdersHome from "../components/PdvOrdersHome.jsx";
import PdvQuickRegistration from "../components/PdvQuickRegistration.jsx";
import {sanitizePdvQuantity,stepPdvQuantity,serviceNeedsTutorAndPet} from "../lib/pdvQuantity.js";

const isClinicalApplicationItem=item=>Boolean(item?.servico?.insumos?.some(i=>i.aplicacaoClinica));

function CommandItemIcon({item,company,size=18}){
 const kind=pdvItemIconKind(item,company);
 const Icon=kind==="GROOMING"?Scissors:kind==="CLINICAL"?Stethoscope:kind==="PRODUCT"?Package:ClipboardList;
 return <span className={`pdv-command-line__type ${kind==="PRODUCT"?"":kind==="GROOMING"?"is-service is-grooming":"is-service"}`} aria-hidden="true"><Icon size={size}/></span>;
}

const paymentLabels = {
  DINHEIRO: "Dinheiro",
  PIX: "PIX",
  CARTAO_DEBITO: "Cartão de débito",
  CARTAO_CREDITO: "Cartão de crédito",
  TRANSFERENCIA: "Transferência",
  CREDITO_CLIENTE: "Fiado / conta do cliente",
  OUTRO: "Outro",
};

function money(value) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round(value) {
  return Math.round((money(value) + Number.EPSILON) * 100) / 100;
}


function datePlusDays(days = 30) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function saleStatusLabel(status) {
  return {
    ABERTA: "Aberta",
    FINALIZADA: "Finalizada",
    CANCELADA: "Cancelada",
    ESTORNADA: "Estornada",
  }[status] || status;
}

function commandStatusLabel(status) {
  return {
    ABERTA: "Aberta",
    PARCIALMENTE_FECHADA: "Parcialmente fechada",
    FECHADA: "Fechada",
    CANCELADA: "Cancelada",
  }[status] || status;
}

function CartLine({ line, client, onUpdate, onRemove, canDiscount }) {
  const needsPet = serviceNeedsTutorAndPet(line.item);
  const pets = client?.pets || [];
  return (
    <div className="pdv-cart-line">
      <div className="pdv-cart-line__main">
        <strong>{line.item.nome}</strong>
        <span>{line.item.tipo === "PRODUTO" ? "Produto" : "Serviço"} · {formatCurrency(line.item.precoVenda)}</span>
        {needsPet ? (
          <StyledSelect
            className="form-control pdv-line-pet"
            value={line.petId || ""}
            onChange={(event) => onUpdate({ petId: event.target.value || null })}
          >
            <option value="">Selecione o pet...</option>
            {pets.map((pet) => <option value={pet.id} key={pet.id}>{pet.nome}</option>)}
          </StyledSelect>
        ) : null}
        {line.item.servico?._count?.insumos>0&&<label className="pdv-modal-confirm"><input type="checkbox" checked={line.execucaoConfirmada===true} onChange={e=>onUpdate({execucaoConfirmada:e.target.checked})}/> Serviço executado; confirmar baixa de insumos</label>}
      </div>
      <div className="pdv-quantity">
        <button type="button" onClick={() => onUpdate({ quantidade: stepPdvQuantity(line.item,line.quantidade,-1) })}><Minus size={13} /></button>
        <input
          type="number"
          min={needsPet?"1":"0.001"}
          step={needsPet?"1":"0.001"}
          value={line.quantidade}
          onChange={(event) => onUpdate({ quantidade: sanitizePdvQuantity(line.item,event.target.value,line.quantidade) })}
        />
        <button type="button" onClick={() => onUpdate({ quantidade: stepPdvQuantity(line.item,line.quantidade,1) })}><Plus size={13} /></button>
      </div>
      {canDiscount ? (
        <label className="pdv-line-discount">
          <span>Desconto</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={line.desconto}
            onChange={(event) => onUpdate({ desconto: Math.max(0, Number(event.target.value) || 0) })}
          />
        </label>
      ) : null}
      <strong className="pdv-line-total">
        {formatCurrency(Math.max(0, money(line.item.precoVenda) * money(line.quantidade) - money(line.desconto)))}
      </strong>
      <button className="icon-button table-action pdv-delete-action" type="button" onClick={onRemove} title="Remover"><Trash2 size={15} /></button>
    </div>
  );
}

function PaymentEditor({ payments, total, onChange }) {
  const paid = round(payments.reduce((sum, item) => sum + money(item.valor), 0));
  const remaining = round(total - paid);

  function update(index, patch) {
    onChange(payments.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function remove(index) {
    onChange(payments.filter((_, i) => i !== index));
  }

  function add() {
    onChange([...payments, { forma: "PIX", valor: Math.max(0, remaining), parcelas: 1 }]);
  }

  return (
    <PdvPaymentSection action={<button className="ghost-button" type="button" onClick={add}><Plus size={14} /> Adicionar</button>}>
      <div className="pdv-payment-labels" aria-hidden="true"><span>Forma de pagamento</span><span>Valor (R$)</span><span>Parcelas / vencimento</span><span></span></div>
      <div className="pdv-payment-list">
        {payments.map((payment, index) => (
          <div className="pdv-payment-row" key={`${payment.forma}-${index}`}>
            <StyledSelect className="form-control" aria-label={`Forma de pagamento ${index+1}`} value={payment.forma} onChange={(event) => {
              const forma = event.target.value;
              update(index, { forma, ...(forma === "CREDITO_CLIENTE" && !payment.vencimentoEm ? { vencimentoEm: datePlusDays(30) } : {}) });
            }}>
              {Object.entries(paymentLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </StyledSelect>
            <input
              className="form-control"
              type="number"
              aria-label={`Valor do pagamento ${index+1} em reais`}
              min="0.01"
              step="0.01"
              value={payment.valor}
              onChange={(event) => update(index, { valor: Math.max(0, Number(event.target.value) || 0) })}
            />
            {payment.forma === "CARTAO_CREDITO" ? (
              <input
                className="form-control"
                type="number"
                min="1"
                aria-label={`Parcelas do pagamento ${index+1}`}
                max="36"
                value={payment.parcelas || 1}
                onChange={(event) => update(index, { parcelas: Math.max(1, Number(event.target.value) || 1) })}
                title="Parcelas"
              />
            ) : payment.forma === "CREDITO_CLIENTE" ? (
              <input
                className="form-control"
                type="date"
                aria-label={`Vencimento do crédito do cliente no pagamento ${index+1}`}
                value={payment.vencimentoEm || datePlusDays(30)}
                onChange={(event) => update(index, { vencimentoEm: event.target.value })}
                title="Vencimento do fiado"
              />
            ) : <span className="pdv-payment-spacer" />}
            <button type="button" className="icon-button table-action pdv-delete-action" aria-label={`Remover forma de pagamento ${index+1}`} onClick={() => remove(index)} disabled={payments.length === 1}><XCircle size={15} /></button>
          </div>
        ))}
      </div>
      <div className={`pdv-payment-balance ${Math.abs(remaining) < 0.01 ? "pdv-payment-balance--ok" : ""}`}>
        <span>Informado {formatCurrency(paid)}</span>
        <strong>{Math.abs(remaining) < 0.01 ? "Pagamento completo" : `Falta ${formatCurrency(remaining)}`}</strong>
      </div>
    </PdvPaymentSection>
  );
}

export default function PdvPage() {
  const { selectedCompany, selectedOrganization, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const navigate=useNavigate();
  const previousOrganizationIdRef=useRef(null);
  // A API define o modo efetivo da organização; nunca confiar somente no cache do login.
  const unifiedStatus=useQuery({
    queryKey:["unified-pdv-status",selectedOrganization?.id,selectedCompany?.id],
    enabled:Boolean(selectedOrganization?.id&&selectedCompany?.id),
    queryFn:async()=>(await api.get("/pdv-unificado/disponibilidade")).data.dados,
    retry:false,
  });
  const intelligentPreference=unifiedStatus.data?.preferenciaUnificado===true;
  const intelligentCheckoutEnabled=unifiedStatus.data?.checkoutUnificadoDisponivel===true;
  const [individualFallback,setIndividualFallback]=useState(false);
  const showIntelligentSale=intelligentPreference&&!(individualFallback&&!intelligentCheckoutEnabled);
  const [tab, setTab] = useState("COMANDAS");
  // Diagnóstico de S1 fica acessível da central, sem abrir venda/rascunho.
  const [pilotReadinessOpen,setPilotReadinessOpen]=useState(false);
  const [pilotScopeCopyStatus,setPilotScopeCopyStatus]=useState("");
  const pilotReadinessQuery=useQuery({
    queryKey:["pdv-pilot-readiness",selectedOrganization?.id,selectedCompany?.id],
    enabled:pilotReadinessOpen&&Boolean(selectedOrganization?.id&&selectedCompany?.id),
    queryFn:async()=>(await api.get("/pdv-unificado/prontidao-piloto")).data.dados,
    retry:false,
  });

  const [itemSearch, setItemSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [clientId, setClientId] = useState("");
  const [clientSearch,setClientSearch]=useState("");
  const [saleDiscount, setSaleDiscount] = useState(0);
  const [saleAddition, setSaleAddition] = useState(0);
  const [payments, setPayments] = useState([{ forma: "PIX", valor: 0, parcelas: 1 }]);
  const [saleError, setSaleError] = useState("");

  const [cashModal, setCashModal] = useState(null);
  const [cashForm, setCashForm] = useState({ caixaId: "", valor: "0", descricao: "" });
  const [cashError, setCashError] = useState("");

  const [commandAttachClientId,setCommandAttachClientId]=useState("");
  const [quickRegistration,setQuickRegistration]=useState(null);
  const [quickClients,setQuickClients]=useState([]);
  const [quickPets,setQuickPets]=useState([]);
  const [commandError, setCommandError] = useState("");
  const [commandDetailId, setCommandDetailId] = useState(null);
  const [commandItemId, setCommandItemId] = useState("");
  const [commandCatalogSearch,setCommandCatalogSearch]=useState("");
  const [catalogPickerOpen,setCatalogPickerOpen]=useState(false);
  const [reviewedCommand,setReviewedCommand]=useState(null);
  const [modalCheckout,setModalCheckout]=useState(null);
  const [resumeOrder,setResumeOrder]=useState(null);
  const [cancelUnpaid,setCancelUnpaid]=useState(false);
  const [cancelOrdinary,setCancelOrdinary]=useState(null);
  const [cancelOrdinaryReason,setCancelOrdinaryReason]=useState("Desistência do cliente");
  const [cancelOrdinaryConfirmed,setCancelOrdinaryConfirmed]=useState(false);
  const cancelOrdinaryLock=useRef(false);
  const [cancelUnpaidReason,setCancelUnpaidReason]=useState("Desistência do cliente");
  const [cancelUnpaidConfirmed,setCancelUnpaidConfirmed]=useState(false);
  const cancelUnpaidLock=useRef(false);
  const resumeLock=useRef(false);
  const [checkoutNotice,setCheckoutNotice]=useState("");
  const reviewLock=useRef(false);
  const [pickedCatalogItem,setPickedCatalogItem]=useState(null);
  const [commandQuantity,setCommandQuantity]=useState(1);
  const [unifiedDraftToOpen,setUnifiedDraftToOpen]=useState(null);
  const [unifiedInitialClient,setUnifiedInitialClient]=useState(null);
  const [unifiedInitialPet,setUnifiedInitialPet]=useState(null);
  const [commandPetId, setCommandPetId] = useState("");
  const [commandPayments, setCommandPayments] = useState([{ forma: "PIX", valor: 0, parcelas: 1 }]);
  const [commandCloseError, setCommandCloseError] = useState("");
  const [executionConfirm,setExecutionConfirm]=useState(null);

  const [packageReceive, setPackageReceive] = useState(null);
  const [packagePayments, setPackagePayments] = useState([{ forma: "PIX", valor: 0, parcelas: 1 }]);
  const [packageError, setPackageError] = useState("");

  const [saleDetailId, setSaleDetailId] = useState(null);
  const [closedUnifiedOrder,setClosedUnifiedOrder]=useState(null);
  const [closedCommandId,setClosedCommandId]=useState(null);
  const [cancelSale, setCancelSale] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  // Trocar CNPJ da MESMA organizacao pode manter a comanda; valores e itens
  // selecionados de uma empresa jamais migram para o caixa de outra.
  useEffect(()=>{
    const nextOrganizationId=selectedOrganization?.id||null;
    const keepOrder=Boolean(nextOrganizationId)&&previousOrganizationIdRef.current===nextOrganizationId
      &&Boolean(selectedCompany?.id)&&hasPermission("pdv.acessar");
    previousOrganizationIdRef.current=nextOrganizationId;
    setReviewedCommand(null);setModalCheckout(null);setResumeOrder(null);setCancelUnpaid(false);setCancelUnpaidConfirmed(false);setCancelOrdinary(null);setCancelOrdinaryConfirmed(false);setCheckoutNotice("");reviewLock.current=false;
    setCart([]);setClientId("");setClientSearch("");setSaleDiscount(0);setSaleAddition(0);
    setPayments([{forma:"PIX",valor:0,parcelas:1}]);setSaleError("");setIndividualFallback(false);
    setCommandItemId("");setPickedCatalogItem(null);setCatalogPickerOpen(false);setCommandCatalogSearch("");setCommandQuantity(1);setCommandPayments([{forma:"PIX",valor:0,parcelas:1}]);
    if(!keepOrder){setCommandDetailId(null);setUnifiedDraftToOpen(null);setUnifiedInitialClient(null);setUnifiedInitialPet(null);}
    setSaleDetailId(null);setClosedUnifiedOrder(null);setClosedCommandId(null);setCancelSale(null);setCommandAttachClientId("");setCommandPetId("");
    setCashModal(null);setPackageReceive(null);setQuickRegistration(null);setQuickClients([]);setQuickPets([]);
  },[selectedOrganization?.id,selectedCompany?.id]);

  useEffect(()=>{setCatalogPickerOpen(false);setCommandCatalogSearch("");setPickedCatalogItem(null);setCommandItemId("");setCommandQuantity(1);},[commandDetailId]);

  const canDiscount = hasPermission("pdv.aplicar_desconto");
  const canCancel = hasPermission("pdv.cancelar_venda");
  const canManageCash = hasPermission("financeiro.gerenciar");

  const summaryQuery = useQuery({
    queryKey: ["pdv-summary", selectedCompany?.id],
    queryFn: async () => (await api.get("/pdv/resumo")).data.resumo,
  });
  const cashQuery = useQuery({
    queryKey: ["pdv-cash", selectedCompany?.id],
    queryFn: async () => (await api.get("/pdv/caixas")).data.dados || [],
  });
  const sessionQuery = useQuery({
    queryKey: ["pdv-open-session", selectedCompany?.id],
    queryFn: async () => (await api.get("/pdv/caixa/aberta")).data.sessao,
  });
  const itemsQuery = useQuery({
    queryKey: ["pdv-items", selectedCompany?.id, itemSearch],
    queryFn: async () => (await api.get("/pdv/itens", { params: { busca: itemSearch || undefined } })).data.dados || [],
  });
  // Catalogo conjunto apenas quando a configuracao da organizacao autoriza.
  // O servidor retorna somente CNPJs com vinculo e pdv.acessar vigentes.
  const centralCatalogQuery=useQuery({
    queryKey:["pdv-central-catalog",selectedOrganization?.id,selectedCompany?.id,""],
    enabled:Boolean(commandDetailId&&intelligentPreference&&selectedOrganization?.id&&selectedCompany?.id),
    queryFn:async()=>(await api.get("/pdv/comandas/central/catalogo",{params:{}})).data.dados||[],
    retry:false,
  });
  const commandPickerQuery=useQuery({
    queryKey:["pdv-command-picker",selectedOrganization?.id,selectedCompany?.id,intelligentPreference,commandCatalogSearch.trim()],
    enabled:Boolean(catalogPickerOpen&&commandDetailId&&selectedOrganization?.id&&selectedCompany?.id&&commandCatalogSearch.trim()),
    queryFn:async()=>(await api.get(intelligentPreference?"/pdv/comandas/central/catalogo":"/pdv/itens",{params:{busca:commandCatalogSearch.trim()}})).data.dados||[],
    retry:false,
  });
  const clientsQuery = useQuery({
    queryKey: ["pdv-clients", selectedOrganization?.id],
    queryFn: async () => (await api.get("/clientes", { params: { limite: 100 } })).data.dados || [],
  });
  const salesQuery = useQuery({
    queryKey: ["pdv-sales", selectedCompany?.id],
    queryFn: async () => (await api.get("/pdv/vendas", { params: { limite: 60 } })).data.dados || [],
  });
  const commandsQuery = useQuery({
    // Central unica: endpoint verifica permissoes por CNPJ. Caixa/venda continuam no atual.
    queryKey: ["pdv-commands", selectedOrganization?.id, selectedCompany?.id],
    enabled: Boolean(selectedOrganization?.id && selectedCompany?.id && hasPermission("pdv.acessar")),
    queryFn: async () => (await api.get("/pdv/comandas/central")).data.dados || [],
  });
  const quotesQuery=useQuery({
    queryKey:["pdv-quotes",selectedOrganization?.id,selectedCompany?.id],
    enabled:Boolean(selectedCompany?.id&&hasPermission("financeiro.visualizar")),
    queryFn:async()=>(await api.get("/pdv/orcamentos")).data.dados||[],retry:false
  });
  const unifiedDraftListQuery=useQuery({
    queryKey:["pdv-unified-order-list",selectedOrganization?.id,selectedCompany?.id],
    enabled:Boolean(intelligentPreference&&selectedCompany?.id),
    queryFn:async()=>(await api.get("/pdv-unificado/rascunhos")).data.dados||[],retry:false
  });
  // Histórico unificado é da COMANDA, não uma segunda venda do CNPJ.
  // O backend só retorna comandas cuja totalidade dos CNPJs é acessível.
  const unifiedCompletedQuery=useQuery({
    queryKey:["pdv-unified-completed",selectedOrganization?.id,selectedCompany?.id],
    enabled:Boolean((tab==="HISTORICO"||saleDetailId)&&selectedCompany?.id&&
      unifiedStatus.data?.estornoUnificadoDisponivel&&canCancel),
    queryFn:async()=>(await api.get("/pdv-unificado/rascunhos-concluidos")).data.dados||[],
    retry:false,refetchOnMount:"always",
  });
  const unifiedReversalPermissions=unifiedStatus.data?.permissoesEmpresas||[];

  const pendingPackagesQuery = useQuery({
    queryKey: ["pdv-pending-packages", selectedCompany?.id],
    queryFn: async () => (await api.get("/pdv/pacotes-pendentes")).data.dados || [],
  });
  const commandDetailQuery = useQuery({
    queryKey: ["pdv-command-detail", selectedOrganization?.id, selectedCompany?.id, commandDetailId],
    enabled: Boolean(commandDetailId&&selectedCompany?.id&&hasPermission("pdv.acessar")),
    queryFn: async () => (await api.get(`/pdv/comandas/central/${commandDetailId}`)).data.comanda,
  });
  const saleDetailQuery = useQuery({
    queryKey: ["pdv-sale-detail",selectedOrganization?.id,selectedCompany?.id,saleDetailId],
    enabled: Boolean(saleDetailId&&selectedCompany?.id),
    retry:false,refetchOnMount:"always",
    queryFn: async () => (await api.get(`/pdv/vendas/${saleDetailId}`)).data.venda,
  });

  const ordinaryClosedQuery=useQuery({
    queryKey:["pdv-closed-command",selectedOrganization?.id,selectedCompany?.id,closedCommandId||saleDetailQuery.data?.comandaId],
    enabled:Boolean(selectedCompany?.id&&(closedCommandId||saleDetailQuery.data?.comandaId)),
    retry:false,refetchOnMount:"always",
    queryFn:async()=>(await api.get(`/pdv/comandas/central/${closedCommandId||saleDetailQuery.data?.comandaId}`)).data.comanda
  });
  const summary = summaryQuery.data || {};
  const cashes = cashQuery.data || [];
  const openSession = sessionQuery.data || null;
  const catalog = itemsQuery.data || [];
  const baseCommandCatalog=intelligentPreference?(centralCatalogQuery.data||[]):catalog;
  const commandCatalog=pickedCatalogItem&&!baseCommandCatalog.some(item=>item.id===pickedCatalogItem.id)?[pickedCatalogItem,...baseCommandCatalog]:baseCommandCatalog;
  const centralAllowedCompanies=new Set((unifiedStatus.data?.permissoesEmpresas||[])
    .filter(c=>c.pdvAcessar).map(c=>c.id));
  const activeCommandItems=(commandDetailQuery.data?.itens||[]).filter(item=>item.status!=="CANCELADO");
  const canCreateClient=hasPermission("clientes.criar")&&hasPermission("clientes.visualizar");
  const canCreatePet=hasPermission("pets.criar")&&hasPermission("pets.visualizar");
  function rememberClient(client){setQuickClients(current=>[...current.filter(c=>c.id!==client.id),client]);}
  function rememberPet(pet,tutorId){setQuickPets(current=>[...current.filter(p=>p.id!==pet.id),{...pet,clienteId:tutorId}]);}
  function mergeQuickPets(client){if(!client)return client;const pets=client.pets||[];return {...client,pets:[...pets,...quickPets.filter(p=>p.clienteId===client.id&&!pets.some(existing=>existing.id===p.id))]};}
  const fetchedClients=clientsQuery.data||[];
  const clients=[...fetchedClients,...quickClients.filter(c=>!fetchedClients.some(existing=>existing.id===c.id))].map(mergeQuickPets);
  const selectedClient = clients.find((client) => client.id === clientId) || null;
  const sales = salesQuery.data || [];
  const historyRows=useMemo(()=>buildPdvHistoryRows(sales,unifiedCompletedQuery.isError?[]:unifiedCompletedQuery.data||[]),[sales,unifiedCompletedQuery.data,unifiedCompletedQuery.isError]);
  const commands = commandsQuery.data || [];
  const pendingPackages = pendingPackagesQuery.data || [];
  const commandDetail = commandDetailQuery.data || null;
  const groomingOrders=commandDetail?.ordensBanhoTosa||[];
  const linkedClinicalVisits=commandDetail?.atendimentosClinicos||[];
  const groomingWaiting=groomingOrders.some(o=>["AGUARDANDO_PAGAMENTO","PENDENTE","CONFIRMADO"].includes(o.agendamento?.status));
  const unifiedOrderForSelectedSale=closedUnifiedOrder||(unifiedCompletedQuery.data||[]).find(order=>order.id===saleDetailQuery.data?.comandaId)||null;
  const ordinarySaleConfirmed=Boolean(saleDetailQuery.data&&(!saleDetailQuery.data.comandaId||(!ordinaryClosedQuery.isFetching&&!ordinaryClosedQuery.isError&&ordinaryClosedQuery.data?.id===saleDetailQuery.data.comandaId)));

  const subtotal = useMemo(() => round(cart.reduce((sum, line) => sum + Math.max(0, money(line.item.precoVenda) * money(line.quantidade) - money(line.desconto)), 0)), [cart]);
  const total = round(Math.max(0, subtotal - money(saleDiscount) + money(saleAddition)));

  const currentCompanyCommandItems = useMemo(
    () => (commandDetail?.itens || []).filter((item) => item.empresaId === selectedCompany?.id && item.status === "ATIVO"),
    [commandDetail, selectedCompany]
  );
  const currentCompanyCommandTotal = round(currentCompanyCommandItems.reduce((sum, item) => sum + money(item.valorTotal), 0));
  // A receita pertence ao CNPJ de cada item, sem exigir troca de empresa.
  // Evitar pagamento parcial acidental quando o checkout conjunto é possível.
  const jointCommandParticipants = useMemo(()=>{
    const totals=new Map();
    for(const item of (commandDetail?.itens||[]).filter(i=>i.status==="ATIVO")){
      const company=totals.get(item.empresaId)||{
        id:item.empresaId,nome:item.empresa?.nomeFantasia||"CNPJ autorizado",total:0
      };
      company.total=round(company.total+money(item.valorTotal));
      totals.set(item.empresaId,company);
    }
    return [...totals.values()];
  },[commandDetail]);
  const jointCommandEligible=Boolean(
    intelligentPreference&&intelligentCheckoutEnabled&&commandDetail?.status==="ABERTA"&&
    !(commandDetail?.vendas||[]).length&&jointCommandParticipants.length>0
  );
  const jointAlreadyBilledSales=(commandDetail?.vendas||[]).filter(v=>v.status==="FINALIZADA");
  const jointAlreadyBilledTotal=round(jointAlreadyBilledSales.reduce((v,sale)=>v+money(sale.valorTotal),0));
  const jointPendingTotal=round(jointCommandParticipants.reduce((v,c)=>v+c.total,0));
  const jointHasDifferentCompanies=jointCommandParticipants.length>1;
  const jointModeExpected=intelligentPreference||jointHasDifferentCompanies;
  const jointBlockers=[];
  if(commandDetail&&jointModeExpected&&jointCommandParticipants.length){
    if(unifiedStatus.isPending)jointBlockers.push("Consultando a autorização do servidor. Atualize antes de registrar pagamentos.");
    else if(unifiedStatus.isError)jointBlockers.push("Não foi possível verificar a autorização do fechamento conjunto.");
    else if(!intelligentPreference)jointBlockers.push("A preferência PDV Unificado Inteligente está desativada nesta organização.");
    else if(!intelligentCheckoutEnabled)jointBlockers.push("O servidor não autorizou o checkout conjunto para o CNPJ selecionado. Consulte Verificar piloto do PDV.");
    if(commandDetail.status!=="ABERTA")jointBlockers.push("Situação da comanda: "+commandStatusLabel(commandDetail.status)+". Só uma comanda aberta pode iniciar o fechamento conjunto.");
    if((commandDetail.vendas||[]).length)jointBlockers.push("Esta comanda possui "+commandDetail.vendas.length+" venda(s) registrada(s). É necessário conferir o histórico e não cobrar de novo valores já faturados.");
  }
  // Uma comanda com PDV inteligente ativo nunca pode apresentar "fechar
  // apenas este CNPJ" como se isso concluísse todo o atendimento.
  const individualCommandCheckoutAllowed=!jointModeExpected;

  // A central traz apenas itens de CNPJs autorizados ao usuario.
  // A cobranca continua SOMENTE dos itens do CNPJ atual.
  const commandCompanyVisibleTotal=round((commandDetail?.itens||[]).filter(item=>item.status!=="CANCELADO")
    .reduce((sum,item)=>sum+money(item.valorTotal),0));
  const commandPaymentsTotal=round(commandPayments.reduce((sum,payment)=>sum+money(payment.valor),0));
  const commandReadyToClose=!groomingWaiting&&currentCompanyCommandItems.length>0&&Boolean(openSession)&&
    commandPayments.length>0&&commandPayments.every(p=>Number.isFinite(Number(p.valor))&&Number(p.valor)>0)&&
    commandPaymentsTotal===currentCompanyCommandTotal;

  function invalidatePdv() {
    queryClient.invalidateQueries({ queryKey: ["pdv-summary"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-open-session"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-cash"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-sales"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-sale-detail"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-closed-command"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-unified-completed"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-commands"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-quotes"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-unified-order-list"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-command-detail"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-items"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-pending-packages"] });
    queryClient.invalidateQueries({ queryKey: ["client-packages"] });
    queryClient.invalidateQueries({ queryKey: ["client-package-detail"] });
    queryClient.invalidateQueries({ queryKey: ["grooming-credits"] });
  }

  const saleMutation = useMutation({
    mutationFn: async () => (await api.post("/pdv/vendas", {
      clienteId: clientId || null,
      sessaoCaixaId: openSession?.id,
      itens: cart.map((line) => ({
        itemCatalogoId: line.item.id,
        petId: line.petId || null,
        quantidade: line.quantidade,
        desconto: line.desconto || 0,
        ...(line.execucaoConfirmada?{execucaoConfirmada:true}:{}),
      })),
      pagamentos: payments,
      desconto: saleDiscount || 0,
      acrescimo: saleAddition || 0,
    })).data.venda,
    onSuccess: (venda) => {
      setCart([]);
      setClientId("");
      setSaleDiscount(0);
      setSaleAddition(0);
      setPayments([{ forma: "PIX", valor: 0, parcelas: 1 }]);
      setSaleError("");
      setSaleDetailId(venda.id);
      invalidatePdv();
    },
    onError: (error) => setSaleError(getApiErrorMessage(error, "Não foi possível finalizar a venda.")),
  });

  const cashMutation = useMutation({
    mutationFn: async () => {
      if (cashModal === "CREATE") return (await api.post("/pdv/caixas", { nome: cashForm.descricao || "Caixa principal" })).data;
      if (cashModal === "OPEN") return (await api.post(`/pdv/caixas/${cashForm.caixaId}/abrir`, { valorAbertura: money(cashForm.valor) })).data;
      if (cashModal === "SUPPLY" || cashModal === "WITHDRAW") return (await api.post(`/pdv/sessoes/${openSession.id}/movimentacoes`, {
        tipo: cashModal === "SUPPLY" ? "SUPRIMENTO" : "SANGRIA",
        valor: money(cashForm.valor),
        descricao: cashForm.descricao,
      })).data;
      if (cashModal === "CLOSE") return (await api.post(`/pdv/sessoes/${openSession.id}/fechar`, {
        valorFechamento: money(cashForm.valor),
        observacoes: cashForm.descricao || null,
      })).data;
      return null;
    },
    onSuccess: () => {
      setCashModal(null);
      setCashForm({ caixaId: "", valor: "0", descricao: "" });
      setCashError("");
      invalidatePdv();
    },
    onError: (error) => setCashError(getApiErrorMessage(error)),
  });

  const createCommandMutation = useMutation({
    mutationFn: async (payload) => (await api.post("/pdv/comandas", { clienteId: payload?.clienteId || null })).data.comanda,
    onSuccess: (comanda,variables) => {
      void unifiedStatus.refetch();
      if(variables?.petId)setCommandPetId(variables.petId);
      setCommandError("");
      setCommandDetailId(comanda.id);setTab("COMANDAS");
      invalidatePdv();
    },
    onError: (error) => setCommandError(getApiErrorMessage(error)),
  });

  const assignCommandClientMutation=useMutation({
    mutationFn:async()=> (await api.patch(`/pdv/comandas/${commandDetailId}/tutor`,{clienteId:commandAttachClientId})).data.comanda,
    onSuccess:()=>{setCommandAttachClientId("");setCommandPetId("");setCommandCloseError("");invalidatePdv();},
    onError:error=>setCommandCloseError(getApiErrorMessage(error))
  });
  const addCommandItemMutation = useMutation({
    mutationFn: async () => {
      const item = commandCatalog.find((entry) => entry.id === commandItemId);
      return (await api.post(`/pdv/comandas/${commandDetailId}/itens`, {
        itemCatalogoId: commandItemId,
        petId: item?.tipo === "SERVICO" ? (commandPetId || null) : null,
        quantidade: commandQuantity,
        desconto: 0,
      })).data;
    },
    onSuccess: () => {
      setCommandItemId("");setPickedCatalogItem(null);setCommandQuantity(1);
      setCommandPetId("");
      invalidatePdv();
    },
    onError: (error) => setCommandCloseError(getApiErrorMessage(error)),
  });

  const executionMutation=useMutation({retry:false,mutationFn:async()=>{
    if(!executionConfirm||getSelectedCompanyId()!==executionConfirm.companyId)throw Error("Confira o CNPJ selecionado.");
    return (await api.post(`/pdv/comandas/${executionConfirm.commandId}/itens/${executionConfirm.item.id}/executar`,{confirmado:true})).data;
  },onSuccess:()=>{setExecutionConfirm(null);invalidatePdv();void queryClient.invalidateQueries({queryKey:["pdv-resume-order"]});void queryClient.invalidateQueries({queryKey:["stock-products"]});},onError:error=>setCommandCloseError(getApiErrorMessage(error))});
  function startExecution(commandId,item){executionMutation.reset();setExecutionConfirm({commandId,item,companyId:selectedCompany?.id});}

  const removeCommandItemMutation = useMutation({
    mutationFn: async (itemId) => (await api.delete(`/pdv/comandas/${commandDetailId}/itens/${itemId}`)).data,
    onSuccess: invalidatePdv,
    onError: (error) => setCommandCloseError(getApiErrorMessage(error)),
  });

  const closeCommandMutation = useMutation({
    mutationFn: async () => (await api.post(`/pdv/comandas/${commandDetailId}/fechar`, {
      sessaoCaixaId: openSession?.id,
      pagamentos: commandPayments,
      desconto: 0,
      acrescimo: 0,
    })).data.venda,
    onSuccess: (venda) => {
      setCommandPayments([{ forma: "PIX", valor: 0, parcelas: 1 }]);
      setCommandCloseError("");
      setSaleDetailId(venda.id);
      invalidatePdv();
    },
    onError: (error) => setCommandCloseError(getApiErrorMessage(error)),
  });

  const convertCommandMutation=useMutation({
    retry:false,
    mutationFn:async()=>{
      const review=reviewedCommand,companyId=selectedCompany?.id;
      if(!review||review.id!==commandDetailId||!jointCommandEligible)throw Error("Atualize a comanda antes de continuar.");
      const assertScope=()=>{if(getSelectedCompanyId()!==companyId)throw Error("Empresa alterada. Confira a central.");};
      assertScope();
      const result=(await api.post(`/pdv/comandas/${commandDetailId}/continuar-unificado`)).data.dados;
      const base=`/pdv-unificado/rascunhos/${result.id}`,params={versao:result.versao};
      assertScope();
      const saved=(await api.get("/pdv-unificado/rascunhos")).data.dados?.find(d=>d.id===result.id);
      if(!commandReviewMatches(review,saved)||saved.versaoRascunho!==result.versao)throw Error("A comanda mudou após a revisão. Confira a central antes de continuar.");
      assertScope();
      const pre=(await api.get(`${base}/pre-fechamento`,{params})).data.dados;
      if(!Array.isArray(pre?.pendencias)||pre.pendencias.length)throw Error("A comanda possui pendências. Confira a central.");
      assertScope();
      const plan=(await api.get(`${base}/plano-fechamento`,{params})).data.dados;
      if(!plan?.operacoes?.length)throw Error("Não foi possível planejar o fechamento.");
      assertScope();
      const reservation=(await api.post(`${base}/reservar`,params)).data.dados;
      if(reservation?.status!=="RESERVADA"||!reservation.operacoes?.length||reservation.operacoes.some(op=>op.status!=="RESERVADA"||op.vendaId))throw Error("Reserva indisponível. Consulte o histórico.");
      assertScope();
      const sessions=(await api.get(`${base}/caixas-disponiveis`,{params})).data.dados||[];
      assertScope();
      return {draft:result,reservation,sessions,companyId};
    },
    onSuccess:result=>{
      setReviewedCommand(null);setCommandCloseError("");setCommandDetailId(null);
      setModalCheckout(result);setIndividualFallback(false);invalidatePdv();
      window.scrollTo({top:0,behavior:"auto"});
    },
    onError:error=>{
      setReviewedCommand(null);setCommandDetailId(null);setCheckoutNotice(getApiErrorMessage(error)+" Confira a central e os rascunhos antes de tentar novamente.");invalidatePdv();
    },
    onSettled:()=>{reviewLock.current=false;},
  });
  function continueReviewedCommand(){
    if(reviewLock.current||convertCommandMutation.isPending||!reviewedCommand)return;
    reviewLock.current=true;convertCommandMutation.mutate();
  }

  const resumeOrderQuery=useQuery({
    queryKey:["pdv-resume-order",selectedOrganization?.id,selectedCompany?.id,resumeOrder?.id],
    enabled:Boolean(resumeOrder?.id&&selectedCompany?.id&&selectedOrganization?.id),
    retry:false,refetchOnMount:"always",staleTime:0,
    queryFn:async()=>{
      const companyId=selectedCompany.id;
      const assertScope=()=>{if(getSelectedCompanyId()!==companyId)throw Error("Empresa alterada. Confira a central.");};
      assertScope();
      const saved=(await api.get("/pdv-unificado/rascunhos")).data.dados?.find(d=>d.id===resumeOrder.id);
      if(!saved||saved.status!=="ABERTA"||!Number.isSafeInteger(saved.versaoRascunho))throw Error("Comanda indisponível. Consulte o histórico.");
      const base=`/pdv-unificado/rascunhos/${saved.id}`,params={versao:saved.versaoRascunho};
      assertScope();
      const reservation=(await api.get(`${base}/reserva`,{params})).data.dados;
      assertScope();
      const diagnosis=reservation?.status==="RESERVADA"?(await api.get(`${base}/diagnostico-recuperacao`,{params})).data.dados:null;
      assertScope();
      const preparation=reservation?.status==="RESERVADA"?(await api.get(`${base}/preparacao-execucao`,{params})).data.dados:null;
      assertScope();
      return {saved,reservation,diagnosis,preparation,companyId};
    }
  });
  const resumed=resumeOrderQuery.data;
  const resumeBlocked=Boolean(resumed?.reservation&&(resumed.reservation.status!=="RESERVADA"||
    !resumed.reservation.operacoes?.length||resumed.reservation.operacoes.some(op=>op.status!=="RESERVADA"||op.vendaId)||
    resumed.diagnosis?.exigeRevisaoManual!==false||
    (resumed.preparation&&resumed.preparation.status!=="PREPARADA")));
  const resumeMutation=useMutation({
    retry:false,
    mutationFn:async()=>{
      if(!resumeOrder||!resumed||resumeBlocked||resumeOrderQuery.isFetching||!intelligentCheckoutEnabled)throw Error("Retomada indisponível. Atualize a comanda.");
      const {saved,companyId}=resumed;
      const assertScope=()=>{if(getSelectedCompanyId()!==companyId)throw Error("Empresa alterada. Confira a central.");};
      const draft={id:saved.id,numero:saved.numero,versao:saved.versaoRascunho};
      const base=`/pdv-unificado/rascunhos/${draft.id}`,params={versao:draft.versao};
      assertScope();
      const fresh=(await api.get("/pdv-unificado/rascunhos")).data.dados?.find(d=>d.id===draft.id);
      if(!commandReviewMatches(saved,fresh)||fresh.versaoRascunho!==draft.versao)throw Error("A comanda mudou. Confira os itens novamente.");
      assertScope();
      let reservation=(await api.get(`${base}/reserva`,{params})).data.dados;
      if(!reservation){
        assertScope();
        const pre=(await api.get(`${base}/pre-fechamento`,{params})).data.dados;
        if(!Array.isArray(pre?.pendencias)||pre.pendencias.length)throw Error("A comanda possui pendências.");
        assertScope();
        const plan=(await api.get(`${base}/plano-fechamento`,{params})).data.dados;
        if(!plan?.operacoes?.length)throw Error("Não foi possível planejar o fechamento.");
        assertScope();
        reservation=(await api.post(`${base}/reservar`,params)).data.dados;
      }
      if(reservation?.status!=="RESERVADA"||!reservation.operacoes?.length||reservation.operacoes.some(op=>op.status!=="RESERVADA"||op.vendaId))throw Error("Reserva indisponível. Consulte o histórico.");
      assertScope();
      const diagnosis=(await api.get(`${base}/diagnostico-recuperacao`,{params})).data.dados;
      if(diagnosis?.exigeRevisaoManual!==false||diagnosis.operacoes?.some(op=>op.vendaId))throw Error("Comanda requer revisão. Não repita o recebimento.");
      assertScope();
      const preparation=(await api.get(`${base}/preparacao-execucao`,{params})).data.dados;
      assertScope();
      const sessions=(await api.get(`${base}/caixas-disponiveis`,{params})).data.dados||[];
      assertScope();
      return {draft,reservation,sessions,companyId,preparation,reviewItems:fresh.itens};
    },
    onSuccess:result=>{if(getSelectedCompanyId()!==result.companyId)return;setResumeOrder(null);setModalCheckout(result);invalidatePdv();},
    onError:error=>{setCheckoutNotice(getApiErrorMessage(error)+" Confira a comanda antes de tentar novamente.");},
    onSettled:()=>{resumeLock.current=false;}
  });
  function continueResumedOrder(){if(resumeLock.current||cancelUnpaidLock.current||resumeMutation.isPending)return;resumeLock.current=true;resumeMutation.mutate();}

  const canCancelUnpaid=Boolean(resumed&&canCancel&&!resumeOrderQuery.isError&&!resumeOrderQuery.isFetching&&
    resumed.saved.itens.every(i=>i.status==="ATIVO"&&unifiedReversalPermissions.some(c=>c.id===i.empresaId&&c.pdvAcessar&&c.pdvCancelarVenda))&&
    (!resumed.reservation||(resumed.reservation.status==="CANCELADA"?
      resumed.reservation.operacoes?.every(o=>o.status==="CANCELADA"&&!o.vendaId):
      !resumeBlocked)));
  const cancelUnpaidMutation=useMutation({
    retry:false,
    mutationFn:async()=>{
      if(!canCancelUnpaid||!cancelUnpaidConfirmed||cancelUnpaidReason.trim().length<5||cancelUnpaidReason.trim().length>250||getSelectedCompanyId()!==resumed.companyId)throw Error("Confira a comanda antes de cancelar.");
      const result=(await api.post(`/pdv-unificado/rascunhos/${resumed.saved.id}/cancelar-comanda`,{versao:resumed.saved.versaoRascunho,motivo:cancelUnpaidReason.trim(),confirmouSemPagamento:true})).data.dados;
      if(result?.status!=="CANCELADA"||result.id!==resumed.saved.id)throw Error("Cancelamento não confirmado. Atualize a central.");
      return result;
    },
    onSuccess:()=>{setCancelUnpaid(false);setResumeOrder(null);setCheckoutNotice("");invalidatePdv();queryClient.invalidateQueries({queryKey:["pdv-resume-order"]});queryClient.invalidateQueries({queryKey:["unified-drafts"]});},
    onError:()=>{invalidatePdv();},
    onSettled:()=>{cancelUnpaidLock.current=false;}
  });
  function confirmCancelUnpaid(){if(cancelUnpaidLock.current||resumeLock.current||cancelUnpaidMutation.isError||!canCancelUnpaid||!cancelUnpaidConfirmed)return;cancelUnpaidLock.current=true;cancelUnpaidMutation.mutate();}
  const canCancelOrdinary=Boolean(!groomingOrders.length&&!linkedClinicalVisits.length&&canCancel&&commandDetail?.status==="ABERTA"&&!commandDetailQuery.isFetching&&!commandDetailQuery.isError&&!(commandDetail.vendas||[]).length&&activeCommandItems.every(i=>i.status==="ATIVO"));
  const cancelOrdinaryMutation=useMutation({retry:false,mutationFn:async()=>{
    const snapshot=cancelOrdinary;
    if(!snapshot||!cancelOrdinaryConfirmed||cancelOrdinaryReason.trim().length<5||cancelOrdinaryReason.trim().length>250||getSelectedCompanyId()!==snapshot.companyId)throw Error("Confira a comanda antes de cancelar.");
    const result=(await api.post(`/pdv/comandas/${snapshot.id}/cancelar`,{versao:snapshot.versao,atualizadaEm:snapshot.atualizadaEm,itensAtivos:snapshot.itensAtivos,motivo:cancelOrdinaryReason.trim(),confirmouSemPagamento:true})).data.dados;
    if(result?.id!==snapshot.id||result.status!=="CANCELADA")throw Error("Cancelamento não confirmado. Consulte a central.");
    return result;
  },onSuccess:()=>{setCancelOrdinary(null);setCommandDetailId(null);setCommandPetId("");setCommandCloseError("");invalidatePdv();},onError:()=>{invalidatePdv();},onSettled:()=>{cancelOrdinaryLock.current=false;}});
  function openCancelOrdinary(){
    if(!canCancelOrdinary||cancelOrdinaryLock.current)return;
    cancelOrdinaryMutation.reset();setCancelOrdinaryReason("Desistência do cliente");setCancelOrdinaryConfirmed(false);
    setCancelOrdinary({id:commandDetail.id,numero:commandDetail.numero,cliente:commandDetail.cliente?.nome,versao:commandDetail.versaoRascunho,atualizadaEm:commandDetail.updatedAt,itensAtivos:activeCommandItems.map(i=>i.id),total:commandCompanyVisibleTotal,companyId:selectedCompany?.id});
  }
  function confirmCancelOrdinary(){if(cancelOrdinaryLock.current||cancelOrdinaryMutation.isError||!cancelOrdinaryConfirmed)return;cancelOrdinaryLock.current=true;cancelOrdinaryMutation.mutate();}
  const cancelSaleMutation = useMutation({
    mutationFn: async () => (await api.post(`/pdv/vendas/${cancelSale.id}/cancelar`, { motivo: cancelReason })).data,
    onSuccess: () => {
      setCancelSale(null);
      setCancelReason("");
      setSaleDetailId(null);
      invalidatePdv();
    },
  });

  const receivePackageMutation = useMutation({
    mutationFn: async () => (await api.post(`/pdv/pacotes/${packageReceive.id}/receber`, {
      sessaoCaixaId: openSession?.id,
      pagamentos: packagePayments,
    })).data.venda,
    onSuccess: (venda) => {
      setPackageReceive(null);
      setPackagePayments([{ forma: "PIX", valor: 0, parcelas: 1 }]);
      setPackageError("");
      setSaleDetailId(venda.id);
      invalidatePdv();
    },
    onError: (error) => setPackageError(getApiErrorMessage(error, "Não foi possível receber o pacote.")),
  });

  function addToCart(item) {
    if(isClinicalApplicationItem(item))return setSaleError("Lance a aplicação em uma comanda e confirme no Consultório.");
    setCart((current) => {
      const index = current.findIndex((line) => line.item.id === item.id && !line.petId);
      if (index >= 0 && item.tipo === "PRODUTO") {
        return current.map((line, i) => i === index ? { ...line, quantidade: round(line.quantidade + 1) } : line);
      }
      return [...current, { item, quantidade: 1, desconto: 0, petId: null }];
    });
  }

  function updateCart(index, patch) {
    setCart((current) => current.map((line, i) => i === index ? { ...line, ...patch,
      ...((patch.petId!==undefined||patch.quantidade!==undefined)?{execucaoConfirmada:false}:{}),
      quantidade:patch.quantidade===undefined?line.quantidade:sanitizePdvQuantity(line.item,patch.quantidade,line.quantidade)
    } : line));
  }

  function removeCart(index) {
    setCart((current) => current.filter((_, i) => i !== index));
  }

  function changeClient(value) {
    setClientId(value);
    setCart((current) => current.map((line) => ({ ...line, petId: null, execucaoConfirmada:false })));
  }

  function useSinglePaymentTotal(nextTotal = total) {
    if (payments.length === 1) {
      setPayments([{ ...payments[0], valor: round(nextTotal) }]);
    }
  }

  function finalizeSale() {
    setSaleError("");
    if (!openSession) return setSaleError("Abra um caixa antes de finalizar a venda.");
    if (!cart.length) return setSaleError("Adicione pelo menos um produto ou serviço.");
    const hasService=cart.some(line=>serviceNeedsTutorAndPet(line.item));
    if(hasService&&!clientId)return setSaleError("Para lançar serviços, selecione o tutor e o pet.");
    const missingPet=cart.some(line=>serviceNeedsTutorAndPet(line.item)&&!line.petId);
    if(missingPet)return setSaleError("Para lançar serviços, selecione o tutor e o pet.");
    if(cart.some(line=>line.item.servico?._count?.insumos>0&&!line.execucaoConfirmada))return setSaleError("Confirme a execução dos serviços que utilizam insumos.");
    saleMutation.mutate();
  }

  const selectedCommandItem = commandCatalog.find((item) => item.id === commandItemId);
  const commandClient = mergeQuickPets(commandDetail?.cliente);
  const reviewItems=(reviewedCommand?.itens||[]).filter(i=>i.status==="ATIVO");
  const reviewPets=[...new Set(reviewItems.map(i=>i.pet?.nome).filter(Boolean))];
  const reviewCompanyTotals=reviewItems.reduce((groups,item)=>{const key=item.empresaId;const current=groups.get(key)||{nome:item.empresa?.nomeFantasia||"Empresa",total:0};groups.set(key,{...current,total:round(current.total+money(item.valorTotal))});return groups;},new Map());
  const reviewTotal=round(reviewItems.reduce((sum,item)=>sum+money(item.valorTotal),0));

  return (
    <div className="page-stack pdv-page">
      <header className={tab==="COMANDAS"?"pdv-hero pdv-hero--order-mode":"pdv-hero"} aria-label="Painel do ponto de venda">
        <div className="pdv-hero__copy">
          <span className="pdv-hero__eyebrow">POINTVET <span aria-hidden="true">/</span> ATENDIMENTO</span>
          <h1>PDV e Comandas</h1>
          <p>{intelligentPreference?"Um único atendimento para produtos e serviços das empresas autorizadas. Vendas e caixas separados por CNPJ.":"Venda, comandas e caixa da empresa selecionada. Recebimentos manuais, sem conexão bancária."}</p>
          <div className="pdv-hero__chips"><span>{selectedCompany?.nomeFantasia || "Empresa selecionada"}</span><span>{intelligentPreference?"PDV Inteligente":"PDV por empresa"}</span><span>Financeiro por CNPJ</span></div>
        </div>
        <div className={`pdv-session-badge ${openSession ? "pdv-session-badge--open" : ""}`} role="status">
          <Store size={21} />
          <div><span>CAIXA DO CNPJ</span><strong>{openSession ? openSession.caixa?.nome || "Caixa aberto" : "Caixa fechado"}</strong><small>{openSession ? "Pronto para registrar vendas" : "Abra o caixa para finalizar vendas"}</small></div>
        </div>
      </header>
      {intelligentPreference&&!intelligentCheckoutEnabled&&<section className="pdv-unified-shortcut" aria-label="Situação do fechamento inteligente">
        <div><span>LIBERAÇÃO OPERACIONAL</span><h2>Fechamento multiempresa ainda restrito</h2><p>O catálogo inteligente e a comanda integrada estão disponíveis. Enquanto o checkout por CNPJ não for autorizado na API, você pode registrar uma venda individual pelo fluxo anterior, nesta mesma tela. Salve qualquer rascunho antes de alternar o modo temporário.</p></div>
        <button className="ghost-button" type="button" onClick={()=>setIndividualFallback(value=>!value)}>{individualFallback?"Voltar à comanda inteligente":"Venda individual temporária"} <Plus size={15}/></button>
      </section>}
      {tab!=="COMANDAS"&&<section className="pdv-summary-grid">
        <div className="pdv-summary-card"><CircleDollarSign size={19} /><div><span>Faturamento hoje (CNPJ atual)</span><strong>{formatCurrency(summary.faturamentoHoje || 0)}</strong></div></div>
        <div className="pdv-summary-card"><ReceiptText size={19} /><div><span>Vendas hoje (CNPJ atual)</span><strong>{summary.vendasHoje || 0}</strong></div></div>
        <div className="pdv-summary-card"><WalletCards size={19} /><div><span>Comandas pendentes</span><strong>{summary.comandasAbertas || 0}</strong></div></div>
        <div className="pdv-summary-card"><Banknote size={19} /><div><span>Saldo inicial</span><strong>{formatCurrency(openSession?.valorAbertura || 0)}</strong></div></div>
      </section>}

      <div className="pdv-pilot-entry">
        <button type="button" className="ghost-button"
          aria-expanded={pilotReadinessOpen} aria-controls="pdv-pilot-readiness"
          onClick={()=>setPilotReadinessOpen(v=>!v)}>
          <ClipboardList size={16}/> {pilotReadinessOpen?"Ocultar diagnóstico do piloto":"Verificar piloto do PDV"}
        </button>
        <span>Consulta de caixas e permissões, sem iniciar venda</span>
      </div>

      <nav className="pdv-tabs" aria-label="Áreas do ponto de venda">
        {[ ["COMANDAS", WalletCards, "Comandas e ordens"], ["PACOTES", PackageOpen, "Receber pacotes"], ["CAIXA", Store, "Caixa"], ["HISTORICO", ReceiptText, "Histórico"] ].map(([value, Icon, label]) => (
          <button className={tab === value ? "active" : ""} aria-pressed={tab === value} type="button" onClick={() => setTab(value)} key={value}><Icon size={15} /> {label}</button>
        ))}
      </nav>

      {pilotReadinessOpen&&<section id="pdv-pilot-readiness" className="panel pdv-pilot-readiness"
        aria-label="Pré-requisitos do piloto do PDV unificado" style={{padding:20}}>
        <div className="panel__heading">
          <div><h2>Pré-requisitos do piloto — somente consulta</h2>
           <p>Veja os caixas, responsáveis e autorizações das empresas antes do fechamento conjunto.</p></div>
          <button type="button" className="ghost-button" disabled={pilotReadinessQuery.isFetching}
           onClick={()=>pilotReadinessQuery.refetch()}>Atualizar diagnóstico</button>
        </div>
        {pilotReadinessQuery.isPending&&<p role="status">Consultando os CNPJs autorizados...</p>}
        {pilotReadinessQuery.isError&&<InlineNotice tone="error">
          Não foi possível consultar o diagnóstico. Confira sua permissão de PDV e tente novamente.
        </InlineNotice>}
        {pilotReadinessQuery.data&&<>
          <p>{pilotReadinessQuery.data.condicoesTecnicasAtendidas
            ?"Requisitos técnicos atendidos. O piloto ainda requer autorização operacional."
            :"Existem condições pendentes para o fechamento conjunto."}</p>
          <ul>{pilotReadinessQuery.data.empresas.map(e=><li key={e.id}>
            <strong>{e.nomeFantasia}</strong>: {e.caixasAbertos} caixa(s) aberto(s);
            supervisor de estorno: {e.supervisorParaEstorno?"sim":"não"};
            checkout: {e.checkoutHabilitado?"autorizado":"bloqueado"}
          </li>)}</ul>
          {pilotReadinessQuery.data.pendencias.length>0&&
           <div><strong>Pendências</strong>
            <ul>{pilotReadinessQuery.data.pendencias.map(p=><li key={p}>{({
              PREFERENCIA_UNIFICADA_DESATIVADA:"Ativar o PDV Unificado Inteligente na organização.",
              MENOS_DE_DOIS_CNPJS_ATIVOS:"A organização precisa de pelo menos dois CNPJs ativos.",
              ACESSO_INCOMPLETO_AOS_CNPJS:"O operador precisa de acesso ao PDV nos dois CNPJs.",
              CAIXA_NAO_ABERTO_EM_TODOS_CNPJS:"Abrir uma sessão de caixa em cada CNPJ.",
              SUPERVISOR_ESTORNO_AUSENTE:"Falta um supervisor com permissão de estorno em algum CNPJ.",
              ALLOWLIST_EMPRESA_INCOMPLETA:"Autorização das empresas ainda incompleta no servidor.",
              CHECKOUT_MANUAL_DESATIVADO:"Fechamento conjunto ainda bloqueado no servidor.",
            })[p]||p}</li>)}</ul>
           </div>}
          {pilotReadinessQuery.data.empresasAcessiveis===2&&
           pilotReadinessQuery.data.totalEmpresasAtivas===2&&
           <div className="pdv-pilot-scope">
            <button type="button" className="ghost-button" onClick={()=>{
             const dados=pilotReadinessQuery.data;
             const texto=JSON.stringify({
              organizacaoId:dados.organizacaoId,
              empresas:dados.empresas.map(e=>({id:e.id,nome:e.nomeFantasia}))
             },null,2);
             if(!navigator.clipboard?.writeText){
              setPilotScopeCopyStatus("O navegador não permitiu a cópia. Consulte o administrador da organização.");
              return;
             }
             navigator.clipboard.writeText(texto)
              .then(()=>setPilotScopeCopyStatus("Identificadores copiados. Envie somente os IDs ao responsável pela configuração do piloto."))
              .catch(()=>setPilotScopeCopyStatus("Não foi possível copiar. Confira a permissão de área de transferência."));
            }}>Copiar IDs dos dois CNPJs para autorização</button>
            {pilotScopeCopyStatus&&<small role="status">{pilotScopeCopyStatus}</small>}
           </div>}
          <small>Esta consulta não efetua vendas ou alterações. A autorização será revalidada no fechamento.</small>
        </>}
      </section>}

      {tab === "VENDA" && <button type="button" className="ghost-button pdv-order-back" onClick={()=>{setTab("COMANDAS");setUnifiedDraftToOpen(null);setUnifiedInitialClient(null);setUnifiedInitialPet(null);invalidatePdv();}}><ArrowLeft size={16}/> Voltar às comandas</button>}
      {tab === "VENDA" ? unifiedStatus.isPending ? (
        <section className="panel loading-state">Conferindo o modo de PDV da organização...</section>
      ) : unifiedStatus.isError ? (
        <section className="panel"><InlineNotice tone="error">Não foi possível consultar a configuração de PDV. Por segurança, o fechamento fica indisponível até atualizar.</InlineNotice><button className="ghost-button" type="button" onClick={()=>unifiedStatus.refetch()}>Tentar novamente</button></section>
      ) : showIntelligentSale ? (
        <UnifiedPdvPreviewPage openDraftId={unifiedDraftToOpen} initialClientId={unifiedInitialClient} initialPetId={unifiedInitialPet} onReturn={()=>{setTab("COMANDAS");setUnifiedDraftToOpen(null);setUnifiedInitialClient(null);setUnifiedInitialPet(null);invalidatePdv();}} />
      ) : (
        <PdvSaleLayout
          searchControl={<label className="search-box pdv-search"><Search size={17}/><input
            aria-label="Buscar produto, SKU ou código de barras" value={itemSearch}
            onChange={(event)=>setItemSearch(event.target.value)}
            placeholder="Nome do produto ou serviço..."/></label>}
          catalogContent={<>
            {catalog.map(item=><PdvProductCard key={item.id}
              item={{...item,valorFormatado:formatCurrency(item.precoVenda)}}
              onAdd={addToCart} disabled={isClinicalApplicationItem(item)}
              extra={isClinicalApplicationItem(item)?"Lançar pela comanda · confirmação no Consultório":item.tipo==="PRODUTO"&&item.produto?.controlaEstoque?`Estoque: ${money(item.produto?.estoque?.quantidade)}`:null}/>)}
            {itemsQuery.isLoading&&<div className="mini-empty pdv-grid-empty">Buscando produtos...</div>}
            {!itemsQuery.isLoading&&!catalog.length&&<div className="mini-empty pdv-grid-empty">Nenhum item encontrado. Experimente outro termo de busca.</div>}
          </>}
          cartCount={cart.length}
          customerControl={<PdvCustomerPicker
            clients={clients.filter(client=>!clientSearch||client.nome?.toLowerCase().includes(clientSearch.toLowerCase())||client.id===clientId)}
            value={clientId} onChange={changeClient}
            search={clientSearch} onSearch={setClientSearch}
          />}
          cartContent={cart.length?cart.map((line,index)=><CartLine
            key={`${line.item.id}-${index}`} line={line} client={selectedClient}
            canDiscount={canDiscount} onUpdate={patch=>updateCart(index,patch)}
            onRemove={()=>removeCart(index)}/>):<PdvEmptyCart/>}
          totalsContent={<PdvTotals subtotal={subtotal} total={total} formatMoney={formatCurrency}
            discount={saleDiscount} addition={saleAddition} canDiscount={canDiscount}
            onDiscountChange={canDiscount?value=>{setSaleDiscount(value);setTimeout(()=>useSinglePaymentTotal(round(subtotal-value+saleAddition)),0);}:undefined}
            onAdditionChange={value=>{setSaleAddition(value);setTimeout(()=>useSinglePaymentTotal(round(subtotal-saleDiscount+value)),0);}}
          />}
          paymentsContent={<>
            <PaymentEditor payments={payments} total={total} onChange={setPayments}/>
            {payments.length===1&&money(payments[0].valor)!==total&&<button className="ghost-button pdv-fill-payment" type="button"
              onClick={()=>setPayments([{...payments[0],valor:total}])}>Preencher pagamento com {formatCurrency(total)}</button>}
          </>}
          noticesContent={<>
            <InlineNotice tone="error">{saleError}</InlineNotice>
            {!openSession&&<InlineNotice>O caixa está fechado. Abra uma sessão na aba Caixa para vender.</InlineNotice>}
          </>}
          actionsContent={<PdvCheckoutButton total={total} formatMoney={formatCurrency}
            onClick={finalizeSale} pending={saleMutation.isPending} disabled={!openSession}/>}
        />
      ) : null}

      {checkoutNotice&&<InlineNotice tone="error">{checkoutNotice}</InlineNotice>}
      {tab === "COMANDAS" && !commandDetailId ? <PdvOrdersHome key={`${selectedOrganization?.id}:${selectedCompany?.id}`} canCreateClient={canCreateClient} canCreatePet={canCreatePet} onClientCreated={rememberClient} onPetCreated={rememberPet}
        commands={commands} drafts={intelligentPreference?(unifiedDraftListQuery.data||[]):[]}
        sales={sales} quotes={quotesQuery.data||[]} clients={clients} intelligent={showIntelligentSale}
        openSession={openSession} companyName={selectedCompany?.nomeFantasia}
        isLoading={commandsQuery.isLoading||salesQuery.isLoading||(intelligentPreference&&unifiedDraftListQuery.isLoading)}
        creating={createCommandMutation.isPending} error={commandError}
        quotesError={!hasPermission("financeiro.visualizar")?"O acesso aos orçamentos exige permissão financeiro.visualizar.":quotesQuery.isError?getApiErrorMessage(quotesQuery.error):""}
        onOpenCommand={order=>{void unifiedStatus.refetch();if(["FECHADA","CANCELADA"].includes(order.status)){setClosedCommandId(order.id);return;}setCommandDetailId(order.id);setCommandAttachClientId("");setCommandPetId("");setCommandCloseError("");}}
        onOpenDraft={draft=>{setCheckoutNotice("");resumeMutation.reset();setResumeOrder(draft);setCancelUnpaid(false);setCancelUnpaidReason("Desistência do cliente");setCancelUnpaidConfirmed(false);cancelUnpaidMutation.reset();}}
        onOpenSale={sale=>setSaleDetailId(sale.id)}
        onOpenQuote={quote=>navigate(`/clientes/${quote.cliente?.id}`)}
        onCash={()=>setTab("CAIXA")}
        onCashAction={action=>{
          if(!openSession||!["SUPPLY","WITHDRAW","CLOSE"].includes(action))return;
          setCashError("");
          setCashForm({caixaId:"",valor:"0",descricao:action==="SUPPLY"?"Suprimento de caixa":action==="WITHDRAW"?"Sangria de caixa":""});
          setCashModal(action);
        }}
        onStartQuote={customerId=>navigate(`/clientes/${customerId}`)}
        onCreate={({clienteId:customerId,petId})=>{
          // Nova comanda é persistida imediatamente mesmo no PDV Inteligente.
          // O CNPJ selecionado identifica a origem, não limita os itens que
          // outros CNPJs autorizados podem incluir no atendimento conjunto.
          // O checkout do(s) CNPJ(s) participante(s) só ocorre ao finalizar.
          setCommandError("");
          setCommandPetId(petId||"");
          createCommandMutation.mutate({clienteId:customerId||null,petId:petId||null});
        }}
      /> : null}

      {tab === "PACOTES" ? (
        <section className="panel table-panel">
          <div className="toolbar">
            <div><strong className="table-main-text">Pacotes aguardando recebimento</strong><div className="table-subtext">Pacotes contratados neste CNPJ que ainda não possuem venda vinculada.</div></div>
            <span className="toolbar__count">{pendingPackages.length} pendentes</span>
          </div>
          {pendingPackages.length ? <div className="table-scroll"><table><thead><tr><th>Pacote</th><th>Cliente</th><th>Pet</th><th>Valor</th><th>Contratado em</th><th>Ação</th></tr></thead><tbody>{pendingPackages.map((pack) => <tr key={pack.id}><td><strong className="table-main-text">{pack.nome}</strong></td><td>{pack.cliente?.nome}</td><td>{pack.pet?.nome || "Todos do tutor"}</td><td><strong>{formatCurrency(pack.valorPacote)}</strong></td><td>{formatDateTime(pack.createdAt)}</td><td><button className="primary-button pdv-receive-package" type="button" disabled={!openSession} onClick={() => { setPackageReceive(pack); setPackagePayments([{ forma: "PIX", valor: money(pack.valorPacote), parcelas: 1 }]); setPackageError(""); }}>Receber</button></td></tr>)}</tbody></table></div> : <div className="empty-state"><PackageOpen size={30} /><strong>Nenhum pacote aguardando recebimento</strong><p>Pacotes já pagos deixam esta fila automaticamente.</p></div>}
          {!openSession && pendingPackages.length ? <div className="pdv-package-warning"><InlineNotice>Abra um caixa para receber os pacotes pendentes.</InlineNotice></div> : null}
        </section>
      ) : null}

      {tab === "CAIXA" ? (
        <section className="pdv-cash-layout">
          <div className="panel pdv-cash-status pdv-cash-polish">
            <div className="pdv-cash-hero"><span className="pdv-review-icon"><WalletCards size={26}/></span><div><small>FINANCEIRO / CAIXA ATUAL</small><h2>{openSession ? openSession.caixa?.nome : "Nenhum caixa aberto"}</h2><p>{selectedCompany?.nomeFantasia||"CNPJ selecionado"}</p></div><span className={`pdv-history-status ${openSession?"is-completed":""}`}>{openSession?"Aberto":"Fechado"}</span></div>
            {openSession ? (
              <>
                <div className="pdv-cash-metrics"><div><CalendarClock size={19}/><span>Aberto em</span><strong>{formatDateTime(openSession.dataAbertura)}</strong></div><div><Banknote size={19}/><span>Valor inicial</span><strong>{formatCurrency(openSession.valorAbertura)}</strong></div><div><UserRound size={19}/><span>Operador</span><strong>{openSession.usuarioAbertura?.nome || "—"}</strong></div></div>
                <div className="pdv-cash-actions"><button className="ghost-button pdv-cash-supply" type="button" onClick={() => { setCashForm({ caixaId: "", valor: "0", descricao: "Suprimento de caixa" }); setCashModal("SUPPLY"); }}><ArrowDownCircle size={16} /> Suprimento</button><button className="ghost-button pdv-cash-withdraw" type="button" onClick={() => { setCashForm({ caixaId: "", valor: "0", descricao: "Sangria de caixa" }); setCashModal("WITHDRAW"); }}><ArrowUpCircle size={16} /> Sangria</button><button className="primary-button pdv-cash-close" type="button" onClick={() => { setCashForm({ caixaId: "", valor: "0", descricao: "" }); setCashModal("CLOSE"); }}><LockKeyhole size={17}/> Fechar caixa</button></div>
              </>
            ) : (
              <div className="empty-state pdv-cash-empty"><Store size={30} /><strong>Caixa fechado</strong><p>Selecione um caixa cadastrado para iniciar as vendas.</p>{cashes.length ? <button className="primary-button" type="button" onClick={() => { setCashForm({ caixaId: cashes[0].id, valor: "0", descricao: "" }); setCashModal("OPEN"); }}>Abrir caixa</button> : canManageCash ? <button className="primary-button" type="button" onClick={() => { setCashForm({ caixaId: "", valor: "0", descricao: "Caixa principal" }); setCashModal("CREATE"); }}>Criar primeiro caixa</button> : null}</div>
            )}
          </div>
          <div className="panel">
            <div className="panel__heading pdv-cash-list-heading"><span className="pdv-review-icon"><Store size={22}/></span><div><span>CADASTROS</span><h2>Caixas deste CNPJ</h2></div>{canManageCash ? <button className="ghost-button" type="button" onClick={() => { setCashForm({ caixaId: "", valor: "0", descricao: "" }); setCashModal("CREATE"); }}><Plus size={14} /> Novo caixa</button> : null}</div>
            <div className="pdv-cash-list">{cashes.map((cash) => <div className="pdv-cash-row" key={cash.id}><span className="pdv-history-icon"><WalletCards size={19}/></span><div><strong>{cash.nome}</strong><span>{cash.descricao || "Sem descrição"}</span></div><span className={`badge ${cash.sessoes?.length ? "badge--success" : "badge--muted"}`}>{cash.sessoes?.length ? "Aberto" : "Fechado"}</span></div>)}</div>
          </div>
        </section>
      ) : null}

      {tab === "HISTORICO" ? (
        <section className="panel table-panel pdv-history-polish" aria-label="Histórico de vendas">
          <div className="pdv-history-heading"><span className="pdv-review-icon"><History size={24}/></span><div><span>OPERAÇÃO / HISTÓRICO</span><h2>Histórico de vendas</h2><p>Consulte vendas e comandas concluídas. Abra os detalhes para conferir os recebimentos e as ações disponíveis.</p></div><span className="pdv-history-count">{historyRows.length} registros</span></div>
          <div className="pdv-history-scope"><Store size={16}/><span>{selectedCompany?.nomeFantasia||"CNPJ selecionado"} · Vendas recentes e comandas conjuntas autorizadas</span></div>
          {salesQuery.isError&&<InlineNotice tone="error">{getApiErrorMessage(salesQuery.error)}</InlineNotice>}
          {unifiedCompletedQuery.isError&&<InlineNotice tone="error">Não foi possível consultar as comandas conjuntas. As vendas do CNPJ continuam disponíveis; estornos individuais de origem não confirmada permanecem bloqueados.</InlineNotice>}
          {salesQuery.isLoading||unifiedCompletedQuery.isLoading?<div className="loading-state">Consultando histórico...</div>:!historyRows.length?<div className="pdv-orders-empty"><ReceiptText size={28}/><strong>Nenhuma venda encontrada</strong><p>As operações registradas aparecerão aqui.</p></div>:
          <div className="table-scroll"><table className="pdv-history-table"><thead><tr><th>Operação</th><th>Data</th><th>Cliente</th><th>Itens</th><th>Pagamento / empresa</th><th>Total</th><th>Status</th><th>Ação</th></tr></thead><tbody>
           {historyRows.map(row=><tr key={row.key}>
            <td><div className="pdv-history-identity"><span className="pdv-history-icon">{row.kind==="UNIFICADA"?<ClipboardList size={18}/>:<ReceiptText size={18}/>}</span><div><strong>{row.kind==="UNIFICADA"?"Comanda":"Venda"} #{row.number}</strong><small>{row.kind==="UNIFICADA"?"Operação conjunta":"Venda do CNPJ"}</small></div></div></td>
            <td><div className="pdv-history-meta"><CalendarClock size={14}/><span>{formatDateTime(row.date)}<small>{row.dateKind==="Abertura"?"Abertura da comanda":"Registro da venda"}</small></span></div></td>
            <td><div className="pdv-history-meta"><UserRound size={15}/><span>{row.client}</span></div></td><td>{row.items}</td>
            <td>{row.kind==="UNIFICADA"?<div className="pdv-history-meta"><Store size={15}/><span>{row.companies.join(" + ")||"Empresas participantes"}<small>Recebimentos nos detalhes</small></span></div>:<div className="pdv-history-meta"><CreditCard size={15}/><span>{row.sale.pagamentos?.map(p=>paymentLabels[p.forma]||p.forma).join(" + ")||"—"}</span></div>}</td>
            <td><strong className="pdv-history-value">{formatCurrency(row.total)}</strong></td>
            <td><span className={`pdv-history-status ${["FINALIZADA","FECHADA"].includes(row.status)?"is-completed":["CANCELADA","ESTORNADA"].includes(row.status)?"is-reversed":""}`}>{row.status==="FECHADA"?"Concluída":saleStatusLabel(row.status)}</span></td>
            <td><button className="ghost-button pdv-history-open" type="button" aria-label={`Ver ${row.kind==="UNIFICADA"?"comanda":"venda"} #${row.number}`} onClick={()=>{if(row.kind==="UNIFICADA"){setSaleDetailId(null);setClosedUnifiedOrder(row.order);}else{setClosedUnifiedOrder(null);setSaleDetailId(row.sale.id);}}}><Eye size={16}/> Ver</button></td>
           </tr>)}
          </tbody></table></div>}
        </section>
      ) : null}

      <Modal open={Boolean(cashModal)} title={{ CREATE: "Novo caixa", OPEN: "Abrir caixa", SUPPLY: "Suprimento", WITHDRAW: "Sangria", CLOSE: "Fechar caixa" }[cashModal]} onClose={() => setCashModal(null)} footer={<><button className="ghost-button" type="button" onClick={() => setCashModal(null)}>Cancelar</button><button className="primary-button" type="button" onClick={() => cashMutation.mutate()} disabled={cashMutation.isPending}>Confirmar</button></>}>
        <InlineNotice tone="error">{cashError}</InlineNotice>
        {cashModal === "CREATE" ? <FormField label="Nome do caixa"><input className="form-control" value={cashForm.descricao} onChange={(event) => setCashForm((current) => ({ ...current, descricao: event.target.value }))} placeholder="Caixa principal" /></FormField> : null}
        {cashModal === "OPEN" ? <><FormField label="Caixa"><StyledSelect className="form-control" value={cashForm.caixaId} onChange={(event) => setCashForm((current) => ({ ...current, caixaId: event.target.value }))}>{cashes.map((cash) => <option value={cash.id} key={cash.id}>{cash.nome}</option>)}</StyledSelect></FormField><FormField label="Valor de abertura"><input className="form-control" type="number" min="0" step="0.01" value={cashForm.valor} onChange={(event) => setCashForm((current) => ({ ...current, valor: event.target.value }))} /></FormField></> : null}
        {["SUPPLY", "WITHDRAW", "CLOSE"].includes(cashModal) ? <FormField label={cashModal === "CLOSE" ? "Dinheiro contado no fechamento" : "Valor"}><input className="form-control" type="number" min="0" step="0.01" value={cashForm.valor} onChange={(event) => setCashForm((current) => ({ ...current, valor: event.target.value }))} /></FormField> : null}
        {["SUPPLY", "WITHDRAW", "CLOSE"].includes(cashModal) ? <FormField label={cashModal === "CLOSE" ? "Observação" : "Descrição"}><textarea className="form-control form-control--textarea" value={cashForm.descricao} onChange={(event) => setCashForm((current) => ({ ...current, descricao: event.target.value }))} /></FormField> : null}
      </Modal>



      {tab==="COMANDAS"&&commandDetailId?<section className="pdv-order-workspace">
        <div className="pdv-order-workspace__top">
          <div className="pdv-command-heading"><small><ClipboardList size={14}/> COMANDA / ATENDIMENTO</small><div className="pdv-command-title-row"><h2>{commandDetail?`Comanda #${commandDetail.numero}`:"Carregando comanda..."}</h2>
          {commandDetail&&<span className={`pdv-order-status pdv-command-status--${commandDetail.status.toLowerCase()}`}>{commandStatusLabel(commandDetail.status)}</span>}</div>
          <p><UserRound size={14}/> {commandDetail?.cliente?.nome||"Consumidor não identificado"} <span>·</span> <Store size={14}/> {selectedCompany?.nomeFantasia||"Empresa atual"}</p></div>
          <div className="pdv-command-header-actions">{canCancelOrdinary&&<button className="ghost-button pdv-delete-action pdv-reversal-button pdv-command-cancel" type="button" onClick={openCancelOrdinary}><XCircle size={17}/> Cancelar comanda</button>}<button className="ghost-button pdv-command-back" type="button" onClick={()=>{setCommandDetailId(null);setCommandPetId("");invalidatePdv();}}><ArrowLeft size={17}/> Voltar às comandas</button></div>
        </div>
        {commandDetailQuery.isLoading?<div className="loading-state">Carregando comanda...</div>:
         commandDetailQuery.isError?<InlineNotice tone="error">Não foi possível consultar a comanda. Verifique seu acesso e tente voltar à central.</InlineNotice>:
         commandDetail?<div className="pdv-command-detail">
          <div className="pdv-command-main">
           <div className="pdv-command-entry">
            <div className="pdv-command-pane-head"><div><span>LANÇAMENTO</span><h3><Boxes size={19}/> Produtos e serviços</h3></div><span>{intelligentPreference?"Catálogo das empresas autorizadas":(selectedCompany?.nomeFantasia||"CNPJ selecionado")}</span></div>
            <div className="pdv-command-add">
             <div className="pdv-command-picker-control">
             <StyledSelect className="form-control" aria-label="Produto ou serviço para lançar na comanda" value={commandItemId}
              onChange={event=>{setCommandItemId(event.target.value);setCommandQuantity(1);}}>
              <option value="">{intelligentPreference?"Adicionar produto ou serviço de qualquer CNPJ autorizado...":"Adicionar produto/serviço deste CNPJ..."}</option>{commandCatalog.map(item=><option value={item.id} key={item.id}>{item.empresa?.nomeFantasia||selectedCompany?.nomeFantasia||"Empresa"} · {item.nome}{isClinicalApplicationItem(item)?" · Aplicação clínica":""} · {formatCurrency(item.precoVenda)}</option>)}
             </StyledSelect>
             <button className="ghost-button pdv-command-search-button" type="button" aria-label="Pesquisar produtos e serviços" title="Pesquisar produtos e serviços"
              onClick={()=>{setCommandCatalogSearch("");setCatalogPickerOpen(true);}}><Search size={20}/></button>
             </div>
             {serviceNeedsTutorAndPet(selectedCommandItem)&&<StyledSelect className="form-control" aria-label="Pet para o serviço" value={commandPetId} onChange={event=>setCommandPetId(event.target.value)}>
               <option value="">Selecione o pet...</option>{(commandClient?.pets||[]).map(pet=><option value={pet.id} key={pet.id}>{pet.nome}</option>)}
             </StyledSelect>}
             <label className="pdv-command-quantity">Qtd.
              <input className="form-control" aria-label="Quantidade a lançar na comanda" type="number"
               min={selectedCommandItem?.tipo==="SERVICO"?"1":"0.001"} step={selectedCommandItem?.tipo==="SERVICO"?"1":"0.001"}
               readOnly={isClinicalApplicationItem(selectedCommandItem)} value={commandQuantity} onChange={event=>setCommandQuantity(sanitizePdvQuantity(selectedCommandItem,event.target.value,commandQuantity))}/>
             </label>
             <button className="primary-button" type="button" onClick={()=>{setCommandCloseError("");addCommandItemMutation.mutate();}}
              disabled={!commandItemId||addCommandItemMutation.isPending||
               (serviceNeedsTutorAndPet(selectedCommandItem)&&(!commandClient?.id||!commandPetId))}>
              <Plus size={15}/> {isClinicalApplicationItem(selectedCommandItem)?"Adicionar pendente":"Adicionar"}</button>
            </div>
            {isClinicalApplicationItem(selectedCommandItem)&&<InlineNotice tone="info">A aplicação aguarda o registro do veterinário no Consultório. O recebimento ficará bloqueado até a confirmação.</InlineNotice>}
            {serviceNeedsTutorAndPet(selectedCommandItem)&&!commandClient?.id&&<small>Para adicionar este serviço, vincule o tutor na identificação da comanda.</small>}
           </div>
           <InlineNotice tone="error">{centralCatalogQuery.isError&&intelligentPreference?"Não foi possível consultar o catálogo conjunto.":commandCloseError}</InlineNotice>
           {linkedClinicalVisits.length>0&&<div className="panel" style={{padding:12,marginBottom:12}}><strong><Stethoscope size={16}/> Atendimentos clínicos vinculados</strong><p>Para cancelar um atendimento e seus lançamentos, utilize o Consultório.</p>{linkedClinicalVisits.map(v=><div className="pdv-command-summary-line" key={v.id}><span>{v.pet?.nome||"Paciente"} · {v.status==="FINALIZADO"?"Finalizado":v.status==="EM_ATENDIMENTO"?"Em atendimento":"Aguardando"}</span>{v.empresaId===selectedCompany?.id&&hasPermission("consultorio.acessar")?<button type="button" className="secondary-button" onClick={()=>navigate(`/consultorio/atendimentos/${v.id}`)}>Abrir atendimento</button>:<small>Acesse o Consultório do CNPJ responsável</small>}</div>)}</div>}
           {groomingOrders.length>0&&<div className="panel" style={{padding:12,marginBottom:12}}><strong>Ordens de banho e tosa vinculadas</strong>{groomingWaiting&&<InlineNotice>Agendamento reservado. Confirme o check-in para lançar os serviços avulsos e liberar o recebimento.</InlineNotice>}{groomingOrders.map(o=><div key={o.id} style={{marginTop:8}}><strong>OS #{o.numero} · {o.pet?.nome}</strong><small> · {o.status==="CANCELADO"?"Cancelada": ["AGUARDANDO_PAGAMENTO","PENDENTE","CONFIRMADO"].includes(o.agendamento?.status)?"Aguardando check-in":o.status==="ENTREGUE"?"Entregue":"Em atendimento"}</small>{(o.itens||[]).filter(i=>!i.comandaItemId).map(i=><div className="pdv-command-summary-line" key={i.id}><span>{i.itemCatalogo?.nome} · {Number(i.quantidade)}×</span><strong>{i.viaPacote?(o.status==="CANCELADO"?"Cancelado":i.creditoPendente?"Pacote · reservado":"Pacote · consumido"):(o.status==="CANCELADO"?"Cancelado":formatCurrency(Number(i.quantidade)*Number(i.valorUnitario))+" · previsto")}</strong></div>)}</div>)}</div>}
           <div className="pdv-command-line-list">
            {activeCommandItems.length?activeCommandItems.map(item=><div className={`pdv-command-line ${item.status!=="ATIVO"?"is-processed":""}`} key={item.id}>
             <CommandItemIcon item={item} size={17}/>
             <div className="pdv-command-line__name">
              <strong>{item.descricao}</strong><small>{item.empresa?.nomeFantasia||"Empresa"}{item.pet?.nome?` · ${item.pet.nome}`:""} · {item.status==="ATIVO"?"Pendente":item.status==="FATURADO"?"Faturado":item.status}</small>
              {item.insumos?.executado?<small style={{color:"#087f5b"}}><ShieldCheck size={13}/> Execução registrada · insumos baixados</small>:item.insumos?.configurados&&(item.insumos.aplicacaoClinica&&!item.insumos.origemOperacional?<small style={{color:"#9a6100"}}>Aguardando aplicação no Consultório</small>:item.insumos.origemOperacional?<small>Baixa pelo módulo de origem</small>:item.status==="ATIVO"&&!item.insumos.aplicacaoClinica&&(item.empresaId===selectedCompany?.id||(intelligentPreference&&centralAllowedCompanies.has(item.empresaId)))&&<button className="secondary-button" type="button" onClick={()=>startExecution(commandDetailId,item)}><ListChecks size={15}/> Confirmar execução</button>)}

             </div>
             <div className="pdv-command-line__value"><strong>{formatCurrency(item.valorTotal)}</strong><small>{money(item.quantidade)} × {formatCurrency(item.valorUnitario)}</small></div>
             {(item.empresaId===selectedCompany?.id||(intelligentPreference&&centralAllowedCompanies.has(item.empresaId)))&&item.status==="ATIVO"&&!item.insumos?.executado?
              <button type="button" className="icon-button table-action pdv-delete-action" aria-label={`Remover ${item.descricao}`} title="Cancelar item pendente"
               disabled={removeCommandItemMutation.isPending} onClick={()=>removeCommandItemMutation.mutate(item.id)}><Trash2 size={15}/></button>:
              <span className="pdv-command-line__locked" title="Item de outra empresa ou já processado">—</span>}
            </div>):<div className="pdv-orders-empty"><ClipboardList size={25}/><strong>{groomingOrders.length?"Sem cobrança avulsa lançada":"Comanda sem itens"}</strong><p>{groomingOrders.length?"Os serviços vinculados estão identificados na ordem acima.":"Selecione um produto ou serviço e adicione à lista."}</p></div>}
           </div>
           <div className="pdv-command-list-total"><span>Total da comanda · CNPJs autorizados</span><strong>{formatCurrency(commandCompanyVisibleTotal)}</strong></div>
          </div>
          <aside className="pdv-command-sidebar">
           <section className="pdv-command-identification">
            <div className="pdv-command-section-title"><ClipboardList size={17}/><strong>Identificação</strong></div>
            <div className="pdv-command-side-body">
             <div className="pdv-registration-hint"><UserRound size={19}/><div><small>Tutor</small><strong>{commandClient?.nome||"Consumidor não identificado"}</strong></div></div>
             {commandClient?.cpfCnpj&&<label><span><DocumentIcon size={14}/> CPF / CNPJ</span><strong>{commandClient.cpfCnpj}</strong></label>}
             <div className="pdv-registration-field"><label><PawPrint size={15}/> Paciente(s)</label><div className="pdv-registration-control"><strong>{[...new Set([...activeCommandItems.map(item=>item.pet?.nome),...groomingOrders.map(o=>o.pet?.nome)].filter(Boolean))].join(", ")||"Selecionar ao adicionar serviço"}</strong>{commandClient&&canCreatePet&&commandDetail.status==="ABERTA"&&<button type="button" className="ghost-button pdv-registration-add" title="Cadastrar pet" aria-label="Cadastrar pet" onClick={()=>setQuickRegistration("PET")}><PawPrint size={18}/><Plus size={12} className="pdv-registration-plus"/></button>}</div></div>
             {!commandClient&&<div className="pdv-command-attach">
              <p>Para lançar serviços, vincule o tutor. Após vincular, não será possível trocá-lo por este fluxo.</p>
              <div className="pdv-registration-control"><StyledSelect className="form-control" aria-label="Vincular tutor à comanda" value={commandAttachClientId} onChange={e=>setCommandAttachClientId(e.target.value)}><option value="">Selecione o tutor</option>{clients.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect>{canCreateClient&&<button type="button" className="ghost-button pdv-registration-add" title="Cadastrar cliente" aria-label="Cadastrar cliente" onClick={()=>setQuickRegistration("CLIENT")}><UserPlus size={20}/></button>}</div>
              <button className="primary-button pdv-registration-link" type="button" disabled={!commandAttachClientId||assignCommandClientMutation.isPending} onClick={()=>{setCommandCloseError("");assignCommandClientMutation.mutate();}}><UserRound size={16}/> Vincular tutor</button>
             </div>}
             {commandDetail.observacoes&&<label><span>Observações</span><strong>{commandDetail.observacoes}</strong></label>}
            </div>
           </section>
           <section className="pdv-command-close">
            <div className="pdv-command-section-title"><ReceiptText size={17}/><strong>Resumo</strong></div>
            <div className="pdv-command-side-body">
             <div className="pdv-command-summary-line"><span><CalendarClock size={14}/> Aberta em</span><strong>{formatDateTime(commandDetail.createdAt)}</strong></div>
             <div className="pdv-command-summary-line"><span>Situação</span><strong>{commandStatusLabel(commandDetail.status)}</strong></div>
             <div className="pdv-command-summary-line"><span><Store size={14}/> Empresa atual</span><strong>{selectedCompany?.nomeFantasia||"CNPJ selecionado"}</strong></div>
             <div className="pdv-command-summary-line pdv-command-summary-line--total"><span>Total da comanda · CNPJs autorizados</span><strong>{formatCurrency(commandCompanyVisibleTotal)}</strong></div>
             <small>Itens de CNPJs autorizados. Cada venda, caixa e estoque permanece vinculado à empresa de origem.</small>
             {jointModeExpected&&<div className="pdv-command-unified-balances">
               <div><span>Saldo pendente dos CNPJs</span><strong>{formatCurrency(jointPendingTotal)}</strong></div>
               {Boolean((commandDetail.vendas||[]).length)&&<div><span>Já faturado e registrado</span><strong>{formatCurrency(jointAlreadyBilledTotal)}</strong></div>}
             </div>}
             {activeCommandItems.some(i=>i.status==="ATIVO"&&i.insumos?.configurados&&!i.insumos.executado&&!i.insumos.origemOperacional)&&<InlineNotice tone="warning">Confirme a execução dos serviços avulsos que têm insumos antes de receber.</InlineNotice>}
             {jointCommandEligible&&<div className="pdv-command-unified-checkout" role="region"
               aria-label="Fechamento conjunto da comanda">
               <strong><WalletCards size={19}/> Fechamento conjunto</strong>
               <p>Recebimentos e registros separados por empresa.</p>
               <div className="pdv-command-unified-companies">
                {jointCommandParticipants.map(company=><div key={company.id}>
                 <span><Store size={14}/> {company.nome}</span><strong>{formatCurrency(company.total)}</strong>
                </div>)}
               </div>
               <div className="pdv-command-unified-total"><span>Total dos CNPJs</span>
                <strong>{formatCurrency(commandCompanyVisibleTotal)}</strong></div>
               <button className="primary-button pdv-command-unified-action" type="button"
                 disabled={groomingWaiting||activeCommandItems.some(i=>i.status==="ATIVO"&&i.insumos?.configurados&&!i.insumos.executado&&!i.insumos.origemOperacional)||convertCommandMutation.isPending||commandDetailQuery.isFetching||addCommandItemMutation.isPending||removeCommandItemMutation.isPending} onClick={()=>{setCheckoutNotice("");setReviewedCommand(commandDetail);}}>
                <ListChecks size={18}/> {convertCommandMutation.isPending?"Preparando...":"Revisar e finalizar"}
               </button>
               <small><ShieldCheck size={14}/> Recebimentos informados manualmente.</small>
             </div>}
             {jointModeExpected&&!jointCommandEligible&&jointCommandParticipants.length>0&&
              <div className="pdv-command-unified-blockers" role="alert">
               <strong>Fechamento conjunto não disponível para esta comanda</strong>
               {jointBlockers.length?<ul>{jointBlockers.map((issue,i)=><li key={i}>{issue}</li>)}</ul>:
                <p>Confira o estado da comanda e suas permissões antes de continuar.</p>}
               {Boolean((commandDetail.vendas||[]).length)&&<small>
                O saldo pendente é separado dos valores anteriores. Se já houve faturamento parcial, o checkout conjunto não pode repetir esse recebimento.
               </small>}
               <button type="button" className="ghost-button"
                disabled={unifiedStatus.isFetching||commandDetailQuery.isFetching}
                onClick={()=>{void unifiedStatus.refetch();void commandDetailQuery.refetch();}}>
                Atualizar situação e autorização da comanda
               </button>
              </div>}
             {individualCommandCheckoutAllowed&&(currentCompanyCommandItems.length?<>
               <div className="pdv-command-company-receipt"><span>Itens pendentes deste CNPJ</span><strong>{formatCurrency(currentCompanyCommandTotal)}</strong>
                <small>A confirmação abaixo registra somente o recebimento da empresa selecionada, não de todos os CNPJs.</small></div>
               {openSession?<><PaymentEditor payments={commandPayments} total={currentCompanyCommandTotal} onChange={setCommandPayments}/>
                {commandPayments.length===1&&commandPaymentsTotal!==currentCompanyCommandTotal&&<button className="ghost-button" type="button"
                 onClick={()=>setCommandPayments([{...commandPayments[0],valor:currentCompanyCommandTotal}])}>Preencher pagamento</button>}
                <button className="primary-button pdv-command-confirm" type="button" disabled={!commandReadyToClose||currentCompanyCommandItems.some(i=>i.insumos?.configurados&&!i.insumos.executado&&!i.insumos.origemOperacional)||closeCommandMutation.isPending}
                 onClick={()=>closeCommandMutation.mutate()}>{closeCommandMutation.isPending?"Registrando...":`Registrar pagamento e fechar este CNPJ · ${formatCurrency(currentCompanyCommandTotal)}`}</button>
                {!commandReadyToClose&&<small>Informe valores positivos que somem exatamente o total pendente deste CNPJ.</small>}
               </>:<InlineNotice>Abra o caixa deste CNPJ antes de fechar seus itens da comanda.</InlineNotice>}
             </>:<small>Não há itens pendentes para o CNPJ selecionado.</small>)}
            </div>
           </section>
          </aside>
         </div>:null}
      </section>:null}



      <Modal open={Boolean(executionConfirm)} title="Confirmar execução do serviço" subtitle="A baixa representa consumo físico dos materiais." size="md" onClose={()=>{if(!executionMutation.isPending)setExecutionConfirm(null);}} footer={<><button className="ghost-button" type="button" disabled={executionMutation.isPending} onClick={()=>setExecutionConfirm(null)}>Cancelar</button><button className="primary-button" type="button" disabled={executionMutation.isPending} onClick={()=>executionMutation.mutate()}><ListChecks size={18}/> {executionMutation.isPending?"Registrando...":"Confirmar execução"}</button></>}>
        {executionConfirm&&<div className="form-stack"><strong>{executionConfirm.item.descricao} · {money(executionConfirm.item.quantidade)} serviço(s)</strong><InlineNotice tone="warning">Confirme somente se o atendimento já foi realizado. O consumo dos insumos será registrado agora e não será desfeito por estorno do pagamento.</InlineNotice>{executionMutation.isError&&<InlineNotice tone="error">{getApiErrorMessage(executionMutation.error)}</InlineNotice>}</div>}
      </Modal>
      <Modal open={Boolean(reviewedCommand)&&tab==="COMANDAS"} title="Revisar comanda" size="lg" subtitle={reviewedCommand?`Comanda #${reviewedCommand.numero} · ${reviewedCommand.cliente?.nome||"Consumidor não identificado"}`:""}
       onClose={()=>{if(!reviewLock.current)setReviewedCommand(null);}}
       footer={<div className="pdv-polish-footer"><button className="ghost-button" type="button" disabled={convertCommandMutation.isPending} onClick={()=>setReviewedCommand(null)}><ArrowLeft size={16}/> Voltar e editar</button>
        <button className="primary-button" type="button" disabled={convertCommandMutation.isPending||!jointCommandEligible} onClick={continueReviewedCommand}><WalletCards size={18}/>{convertCommandMutation.isPending?"Preparando pagamento...":"Ir para pagamento"}</button></div>}>
       {reviewedCommand&&<div className="pdv-modal-review pdv-review-polish">
        <section className="pdv-review-hero">
         <div className="pdv-review-hero__title"><span className="pdv-review-icon"><ListChecks size={25}/></span><div><small>CONFERÊNCIA · ETAPA 1 DE 2</small><h3>Comanda #{reviewedCommand.numero}</h3></div><span className="pdv-review-status">{commandStatusLabel(reviewedCommand.status)}</span></div>
         <div className="pdv-review-metrics"><div><UserRound size={18}/><span>Tutor<strong>{reviewedCommand.cliente?.nome||"Consumidor não identificado"}</strong></span></div><div><PawPrint size={18}/><span>Paciente(s)<strong>{reviewPets.join(", ")||"Não informado"}</strong></span></div><div><Store size={18}/><span>Empresa atual<strong>{selectedCompany?.nomeFantasia||"CNPJ selecionado"}</strong></span></div><div><Boxes size={18}/><span>Itens lançados<strong>{reviewItems.length} {reviewItems.length===1?"item":"itens"}</strong></span></div></div>
        </section>
        <div className="pdv-review-section-heading"><ClipboardList size={18}/><h3>Itens da comanda</h3><small>Somente leitura</small></div>
        <div className="pdv-review-items">{reviewItems.map(item=><div key={item.id} className="pdv-modal-review-row">
          <CommandItemIcon item={item} size={20}/>
          <div className="pdv-review-item-copy"><strong>{item.descricao}</strong><div className="pdv-review-item-tags"><small><Store size={12}/>{item.empresa?.nomeFantasia||"Empresa"}</small>{item.pet?.nome&&<small><PawPrint size={12}/>{item.pet.nome}</small>}</div><small>{money(item.quantidade)} × {formatCurrency(item.valorUnitario)}</small></div>
          <div className="pdv-review-item-price"><small>Total do item</small><b>{formatCurrency(item.valorTotal)}</b></div></div>)}</div>
        <section className="pdv-review-totals"><h3><ReceiptText size={19}/> Resumo por empresa</h3>{[...reviewCompanyTotals.entries()].map(([id,group])=><div key={id} className="pdv-review-company-total"><span>{group.nome}</span><strong>{formatCurrency(group.total)}</strong></div>)}
         <div className="pdv-modal-total"><span>Total da comanda</span><strong>{formatCurrency(reviewTotal)}</strong></div></section>
        <p className="pdv-review-note"><ShieldCheck size={17}/> Confira os itens e valores. Para alterar, volte à comanda antes de continuar.</p>
       </div>}
      </Modal>
      <Modal open={Boolean(resumeOrder)} title="Retomar pagamento" size="lg"
       subtitle={resumeOrder?`Comanda #${resumeOrder.numero}`:""}
       onClose={()=>{if(!resumeLock.current&&!cancelUnpaidLock.current){setCancelUnpaid(false);setResumeOrder(null);}}}
       footer={<div className="pdv-polish-footer"><button className="ghost-button" type="button" disabled={resumeMutation.isPending||cancelUnpaidMutation.isPending} onClick={()=>{setCancelUnpaid(false);setResumeOrder(null);}}><ArrowLeft size={17}/> Voltar às comandas</button>{!cancelUnpaid&&canCancelUnpaid&&<button className="ghost-button pdv-delete-action pdv-reversal-button" type="button" disabled={resumeMutation.isPending} onClick={()=>setCancelUnpaid(true)}><XCircle size={17}/> Cancelar comanda</button>}{cancelUnpaid?<><button className="ghost-button" type="button" disabled={cancelUnpaidMutation.isPending} onClick={()=>{setCancelUnpaid(false);setCancelUnpaidConfirmed(false);}}>Voltar à revisão</button><button className="primary-button pdv-reversal-primary" type="button" disabled={!canCancelUnpaid||!cancelUnpaidConfirmed||cancelUnpaidReason.trim().length<5||cancelUnpaidMutation.isPending||cancelUnpaidMutation.isError} onClick={confirmCancelUnpaid}><XCircle size={18}/> {cancelUnpaidMutation.isPending?"Cancelando...":"Confirmar cancelamento"}</button></>:<button className="primary-button" type="button" disabled={!resumed||resumed?.saved.itens.some(i=>i.insumos?.configurados&&!i.insumos.executado&&!i.insumos.origemOperacional)||resumeBlocked||resumeOrderQuery.isFetching||resumeOrderQuery.isError||resumeMutation.isPending||cancelUnpaidMutation.isError||!intelligentCheckoutEnabled} onClick={continueResumedOrder}><WalletCards size={18}/>{resumeMutation.isPending?"Conferindo reserva...":"Continuar para pagamento"}</button>}</div>}>
       {resumeOrderQuery.isFetching?<div className="loading-state">Consultando comanda e reserva...</div>:resumeOrderQuery.isError?<InlineNotice tone="error">{getApiErrorMessage(resumeOrderQuery.error)}</InlineNotice>:resumed&&<div className="pdv-review-polish">
        <section className="pdv-review-hero"><div className="pdv-review-hero__title"><span className="pdv-review-icon"><WalletCards size={25}/></span><div><small>PAGAMENTO PENDENTE</small><h3>Comanda #{resumed.saved.numero}</h3></div></div><div className="pdv-review-metrics"><div><UserRound size={18}/><span>Tutor<strong>{resumed.saved.cliente?.nome||"Consumidor não identificado"}</strong></span></div><div><Boxes size={18}/><span>Itens<strong>{resumed.saved.itens.length}</strong></span></div></div></section>
        <div className="pdv-review-section-heading"><ListChecks size={18}/><h3>Itens registrados</h3><small>Somente leitura</small></div>
        <div className="pdv-review-items">{resumed.saved.itens.map(item=><div key={item.id} className="pdv-modal-review-row"><CommandItemIcon item={{...item,empresa:{nomeFantasia:item.empresaNome}}}/><div><strong>{item.descricao}</strong><small>{item.empresaNome} · {money(item.quantidade)} × {formatCurrency(item.valorUnitario)}</small>{item.insumos?.executado?<small>Execução registrada</small>:item.insumos?.aplicacaoClinica&&!item.insumos.origemOperacional?<small>Aguardando aplicação no Consultório</small>:item.insumos?.configurados&&!item.insumos.origemOperacional&&!item.insumos.aplicacaoClinica&&<button type="button" className="secondary-button" onClick={()=>startExecution(resumed.saved.id,item)}><ListChecks size={15}/> Confirmar execução</button>}</div><b>{formatCurrency(item.valorTotal)}</b></div>)}</div>
        <div className="pdv-modal-total"><span>Total da comanda</span><strong>{formatCurrency(round(resumed.saved.itens.reduce((sum,i)=>sum+money(i.valorTotal),0)))}</strong></div>
        {resumeBlocked?<InlineNotice tone="error">Esta comanda requer revisão técnica da reserva. Não repita o recebimento nem crie outra venda.</InlineNotice>:<p className="pdv-review-note"><ShieldCheck size={17}/>{resumed.preparation?"Pagamentos já preparados. Valores e caixas serão preservados.":"Nenhum recebimento será registrado sem sua confirmação."}</p>}
        {!intelligentCheckoutEnabled&&<InlineNotice tone="error">Fechamento conjunto indisponível para o CNPJ atual.</InlineNotice>}
        {resumeMutation.isError&&<InlineNotice tone="error">{getApiErrorMessage(resumeMutation.error)}</InlineNotice>}
        {cancelUnpaid&&<section className="pdv-reversal-form"><h3><XCircle size={20}/> Cancelar comanda por desistência</h3><p>Nenhuma venda será criada. A comanda sairá das abertas e as reservas pendentes serão liberadas. Esta ação não realiza estorno nem devolução.</p><label>Motivo do cancelamento<textarea className="form-control" maxLength={250} rows={2} disabled={cancelUnpaidMutation.isPending} value={cancelUnpaidReason} onChange={e=>setCancelUnpaidReason(e.target.value)}/></label><label className="pdv-modal-confirm"><input type="checkbox" checked={cancelUnpaidConfirmed} disabled={cancelUnpaidMutation.isPending} onChange={e=>setCancelUnpaidConfirmed(e.target.checked)}/> Confirmo que nenhum valor foi recebido do cliente, inclusive fora do PointVet.</label></section>}
        {cancelUnpaidMutation.isError&&<InlineNotice tone="error">{getApiErrorMessage(cancelUnpaidMutation.error)} Atualize a central antes de tentar novamente.</InlineNotice>}
       </div>}
      </Modal>
      <Modal open={Boolean(cancelOrdinary)} title="Cancelar comanda" subtitle={cancelOrdinary?`Comanda #${cancelOrdinary.numero} · ${cancelOrdinary.cliente||"Consumidor não identificado"}`:""} onClose={()=>{if(!cancelOrdinaryLock.current)setCancelOrdinary(null);}} footer={<div className="pdv-polish-footer"><button className="ghost-button" type="button" disabled={cancelOrdinaryMutation.isPending} onClick={()=>setCancelOrdinary(null)}><ArrowLeft size={17}/> Voltar à comanda</button><button className="primary-button pdv-reversal-primary" type="button" disabled={!cancelOrdinaryConfirmed||cancelOrdinaryReason.trim().length<5||cancelOrdinaryMutation.isPending||cancelOrdinaryMutation.isError} onClick={confirmCancelOrdinary}><XCircle size={18}/> {cancelOrdinaryMutation.isPending?"Cancelando...":"Confirmar cancelamento"}</button></div>}>
       {cancelOrdinary&&<div className="pdv-review-polish"><section className="pdv-review-hero"><div className="pdv-review-hero__title"><span className="pdv-review-icon"><XCircle size={24}/></span><div><small>DESISTÊNCIA SEM PAGAMENTO</small><h3>Comanda #{cancelOrdinary.numero}</h3></div></div><div className="pdv-modal-total"><span>Valor da comanda</span><strong>{formatCurrency(cancelOrdinary.total)}</strong></div></section><section className="pdv-reversal-form"><p>A comanda será encerrada, sem venda, estorno ou movimentação financeira. Os registros de auditoria serão preservados.</p><label>Motivo<textarea className="form-control" rows={2} maxLength={250} value={cancelOrdinaryReason} disabled={cancelOrdinaryMutation.isPending} onChange={e=>setCancelOrdinaryReason(e.target.value)}/></label><label className="pdv-modal-confirm"><input type="checkbox" checked={cancelOrdinaryConfirmed} disabled={cancelOrdinaryMutation.isPending} onChange={e=>setCancelOrdinaryConfirmed(e.target.checked)}/> Confirmo que nenhum pagamento foi recebido do cliente, inclusive fora do PointVet.</label>{cancelOrdinaryMutation.isError&&<InlineNotice tone="error">{getApiErrorMessage(cancelOrdinaryMutation.error)} Atualize a comanda antes de tentar novamente.</InlineNotice>}</section></div>}
      </Modal>
      {quickRegistration&&commandDetailId&&<PdvQuickRegistration key={`${selectedOrganization?.id}:${selectedCompany?.id}:${commandDetailId}:${quickRegistration}`} kind={quickRegistration} tutor={commandClient} onClose={()=>setQuickRegistration(null)} onCreated={saved=>{if(quickRegistration==="CLIENT"){rememberClient(saved);setCommandAttachClientId(saved.id);}else if(commandClient){rememberPet(saved,commandClient.id);setCommandPetId(saved.id);}invalidatePdv();}}/>}
      {modalCheckout&&<UnifiedCommandCheckoutModal key={modalCheckout.draft.id} checkout={modalCheckout}
       onFinished={()=>{invalidatePdv();queryClient.invalidateQueries({queryKey:["pdv-unified-completed"]});queryClient.invalidateQueries({queryKey:["unified-completed"]});}}
       onReturn={()=>{setModalCheckout(null);invalidatePdv();}}
       onHistory={()=>{setModalCheckout(null);setTab("HISTORICO");invalidatePdv();}}
       onNewSale={()=>{setModalCheckout(null);setTab("COMANDAS");setCommandDetailId(null);invalidatePdv();requestAnimationFrame(()=>{const field=document.getElementById("pdv-new-order-tutor");field?.scrollIntoView({block:"center",behavior:"smooth"});field?.focus({preventScroll:true});});}}/>}

      <Modal open={catalogPickerOpen&&Boolean(commandDetailId)&&tab==="COMANDAS"} title="Buscar produto ou serviço"
       subtitle={intelligentPreference?"Catálogo dos CNPJs autorizados":"Catálogo da empresa selecionada"} size="lg"
       onClose={()=>{setCatalogPickerOpen(false);setCommandCatalogSearch("");}}>
       <div className="pdv-command-search-modal">
        <label className="pdv-command-search-field"><Search size={20}/><input autoFocus type="search" className="form-control" aria-label="Pesquisar catálogo" placeholder="Digite nome, código ou código de barras..." value={commandCatalogSearch} onChange={event=>setCommandCatalogSearch(event.target.value)}/></label>
        <div className="pdv-command-search-results" aria-live="polite">
         {!commandCatalogSearch.trim()?<div className="pdv-command-search-empty"><Search size={28}/><p>Digite para localizar um produto ou serviço.</p></div>:
          commandPickerQuery.isFetching?<p className="loading-state">Buscando itens...</p>:
          commandPickerQuery.isError?<InlineNotice tone="error">Não foi possível consultar o catálogo. Tente novamente.</InlineNotice>:
          !(commandPickerQuery.data||[]).length?<p className="pdv-command-search-empty">Nenhum item encontrado.</p>:
          (commandPickerQuery.data||[]).map(item=><button key={item.id} type="button" className="pdv-command-search-result"
           onClick={()=>{setPickedCatalogItem(item);setCommandItemId(item.id);setCommandQuantity(1);setCatalogPickerOpen(false);setCommandCatalogSearch("");}}>
           <CommandItemIcon item={item} company={selectedCompany} size={18}/>
           <span><strong>{item.nome}</strong><small>{item.empresa?.nomeFantasia||selectedCompany?.nomeFantasia} · {isClinicalApplicationItem(item)?"Aplicação clínica":item.tipo==="SERVICO"?"Serviço":"Produto"}</small></span>
           <strong>{formatCurrency(item.precoVenda)}</strong><Plus size={16}/>
          </button>)}
        </div>
       </div>
      </Modal>

      <Modal open={Boolean(packageReceive)} title="Receber pacote" subtitle={packageReceive ? `${packageReceive.nome} · ${packageReceive.cliente?.nome}` : ""} onClose={() => setPackageReceive(null)} footer={<><button className="ghost-button" type="button" onClick={() => setPackageReceive(null)}>Cancelar</button><button className="primary-button" type="button" disabled={!openSession || receivePackageMutation.isPending} onClick={() => receivePackageMutation.mutate()}>Confirmar recebimento</button></>}>
        <InlineNotice tone="error">{packageError}</InlineNotice>
        {packageReceive ? <><div className="pdv-package-receive-summary"><span>Valor do pacote</span><strong>{formatCurrency(packageReceive.valorPacote)}</strong></div><PaymentEditor payments={packagePayments} total={money(packageReceive.valorPacote)} onChange={setPackagePayments} /></> : null}
      </Modal>

      {(closedUnifiedOrder||saleDetailId&&unifiedOrderForSelectedSale)&&<PdvUnifiedClosedSaleModal
       key={unifiedOrderForSelectedSale.id} order={unifiedOrderForSelectedSale} companyId={selectedCompany?.id} organizationId={selectedOrganization?.id}
       canViewFiscal={hasPermission("fiscal.visualizar")} permissions={unifiedReversalPermissions} reversalEnabled={unifiedStatus.data?.estornoUnificadoDisponivel===true} canCancel={canCancel}
       pets={clients.find(c=>c.id===unifiedOrderForSelectedSale.cliente?.id)?.pets||[]} selectedSale={saleDetailQuery.data}
       onClose={()=>{setClosedUnifiedOrder(null);setSaleDetailId(null);invalidatePdv();}}
       onReversed={()=>{queryClient.invalidateQueries({queryKey:["unified-completed"]});queryClient.invalidateQueries({queryKey:["unified-reversals"]});}}/>}
      {(saleDetailId||closedCommandId)&&!unifiedOrderForSelectedSale&&<PdvClosedSaleModal
       canViewFiscal={hasPermission("fiscal.visualizar")} sale={saleDetailQuery.data} order={closedCommandId?ordinaryClosedQuery.data:null} companyId={selectedCompany?.id}
       loading={Boolean(saleDetailId&&(saleDetailQuery.isFetching||unifiedCompletedQuery.isFetching)||closedCommandId&&ordinaryClosedQuery.isFetching)}
       error={saleDetailQuery.isError?getApiErrorMessage(saleDetailQuery.error):closedCommandId&&ordinaryClosedQuery.isError?getApiErrorMessage(ordinaryClosedQuery.error):""}
       canCancel={canCancel&&(closedCommandId?Boolean(ordinaryClosedQuery.data&&!ordinaryClosedQuery.isFetching&&!ordinaryClosedQuery.isError):ordinarySaleConfirmed)}
       onClose={()=>{setSaleDetailId(null);setClosedCommandId(null);}}
       onCancel={sale=>{setCancelReason("");setCancelSale(sale);setSaleDetailId(null);setClosedCommandId(null);}}/>}

      <Modal open={Boolean(cancelSale)} title="Cancelar venda" subtitle={cancelSale ? `Venda #${cancelSale.numero} · ${formatCurrency(cancelSale.valorTotal)}` : ""} onClose={() => setCancelSale(null)} footer={<><button className="ghost-button" type="button" onClick={() => setCancelSale(null)}>Voltar</button><button className="primary-button" type="button" disabled={cancelReason.trim().length < 3 || cancelSaleMutation.isPending} onClick={() => cancelSaleMutation.mutate()}>Confirmar cancelamento</button></>}>
        <InlineNotice tone="warning">O cancelamento estorna pagamentos, restaura produtos vendidos e reabre os itens quando aplicável. Insumos de serviços já executados não retornam ao estoque.</InlineNotice><FormField label="Motivo"><textarea className="form-control form-control--textarea" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="Informe o motivo..." /></FormField>
      </Modal>
    </div>
  );
}



