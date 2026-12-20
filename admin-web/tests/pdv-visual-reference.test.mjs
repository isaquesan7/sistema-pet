/** M.5.71 — referencias visuais como hierarquia de UX, nunca copia de marca.
 * Testes de estrutura, sem fingir homologacao em navegador.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const home=read("../src/components/PdvOrdersHome.jsx");
const page=read("../src/pages/PdvPage.jsx");
const css=read("../src/pdv.css");

test("central apresenta lista filtravel e painel de abertura e caixa",()=>{
 for(const text of ["Em aberto","Fechadas hoje","Orçamentos","Filtrar por tutor",
  "Filtrar por pet","Buscar ordem, cliente, CPF ou pet","Abrir ordem",
  "Tutor (opcional para produtos)","Pet (obrigatório apenas para serviços)",
  "Resumo e caixas","Suprimento","Sangria","Fechar caixa"]){
  assert.ok(home.includes(text),`Ausente: ${text}`);
 }
 assert.match(home,/clientId:filterClient,petId:filterPet/);
 assert.match(home,/onCashAction\("SUPPLY"\)/);
 assert.match(home,/onCashAction\("WITHDRAW"\)/);
 assert.match(home,/onCashAction\("CLOSE"\)/);
 assert.match(page,/onStartQuote=\{customerId=>navigate/);
});
test("central nao duplica venda vinculada a comanda e nao conta estorno como fechada hoje",()=>{
 assert.match(home,/commandedIds=new Set\(commands\.map/);
 assert.match(home,/!commandedIds\.has\(order\.comandaId\)/);
 assert.match(home,/\["FECHADA","FINALIZADA"\]\.includes\(row\.status\)/);
 assert.match(home,/formatDocument\(row\.order\.cliente\.cpfCnpj\)/);
});
test("workspace tem painel de itens e identificacao com resumo por CNPJ",()=>{
 for(const name of ["pdv-command-main","pdv-command-line-list","pdv-command-sidebar",
  "pdv-command-identification","pdv-command-close","Total da comanda · CNPJs autorizados",
  "Itens pendentes deste CNPJ","Registrar pagamento e fechar este CNPJ"]){
  assert.ok(page.includes(name),`Ausente: ${name}`);
 }
 assert.match(page,/commandCompanyVisibleTotal=round/);
 assert.doesNotMatch(page,/Distribuição por empresa/);
 assert.match(page,/Itens pendentes deste CNPJ/);
 assert.match(page,/commandPaymentsTotal===currentCompanyCommandTotal/);
 assert.match(page,/commandReadyToClose=!groomingWaiting&&currentCompanyCommandItems\.length>0/);
 assert.match(page,/commandPaymentsTotal===currentCompanyCommandTotal/);
 assert.doesNotMatch(page,/commandModal|setCommandModal|commandClientId|setCommandClientId/);
 assert.equal((page.match(/<PdvOrdersHome\b/g)||[]).length,1);
 assert.equal((page.match(/api\.post\("\/pdv\/comandas"/g)||[]).length,1);
 assert.match(page,/disabled=\{!commandReadyToClose\|\|currentCompanyCommandItems\.some\(i=>i\.insumos\?\.configurados&&!i\.insumos\.executado&&!i\.insumos\.origemOperacional\)\|\|closeCommandMutation\.isPending\}/);
 assert.match(page,/api\.post\(`\/pdv\/comandas\/\$\{commandDetailId\}\/fechar`/);
 assert.doesNotMatch(page,/FECHAR E BAIXAR/);
});
test("na comanda aberta e elegivel o unico pagamento principal e o conjunto dos CNPJs",()=>{
 assert.match(page,/const jointCommandParticipants = useMemo/);
 assert.match(page,/const jointCommandEligible=Boolean\(/);
 assert.match(page,/intelligentPreference&&intelligentCheckoutEnabled&&commandDetail\?\.status==="ABERTA"/);
 assert.match(page,/!\(commandDetail\?\.vendas\|\|\[\]\)\.length/);
 assert.match(page,/jointCommandParticipants\.length>0/);
 assert.match(page,/jointCommandEligible&&<div className="pdv-command-unified-checkout"/);
 assert.match(page,/"Revisar e finalizar"/);
 assert.match(page,/jointCommandParticipants\.map\(company=/);
 assert.match(page,/individualCommandCheckoutAllowed&&\(currentCompanyCommandItems\.length\?<>/,
  "Pagamento individual nao pode concorrer com o fechamento conjunto");
 assert.match(page,/Esta comanda possui /);
 assert.match(page,/api\.post\(`\/pdv\/comandas\/\$\{commandDetailId\}\/continuar-unificado`\)/);
 assert.match(page,/window\.scrollTo\(\{top:0,behavior:"auto"\}\)/);
 assert.match(page,/Atualizar situação e autorização da comanda/);
 assert.match(page,/onOpenCommand=\{order=>\{void unifiedStatus\.refetch\(\)/);
 assert.match(css,/\.pdv-command-unified-checkout/);
 assert.match(css,/\.pdv-command-unified-action/);
});

test("se checkout conjunto nao for possivel, mostrar motivo e impedir pagamento parcial enganoso",()=>{
 assert.match(page,/jointAlreadyBilledSales=/);
 assert.match(page,/jointAlreadyBilledTotal=/);
 assert.match(page,/jointPendingTotal=/);
 assert.match(page,/Fechamento conjunto não disponível para esta comanda/);
 assert.match(page,/Situação da comanda:/);
 assert.match(page,/não cobrar de novo valores já faturados/);
 assert.match(page,/O servidor não autorizou o checkout conjunto/);
 assert.match(page,/const individualCommandCheckoutAllowed=!jointModeExpected/);
 assert.match(page,/individualCommandCheckoutAllowed&&\(currentCompanyCommandItems\.length\?<>/);
 assert.match(page,/Atualizar situação e autorização da comanda/);
 assert.match(css,/\.pdv-command-unified-blockers/);
 assert.match(css,/\.pdv-command-unified-balances/);
});

test("o design usa a identidade PointVet e layouts compactos/responsivos",()=>{
 assert.match(page,/pdv-hero--order-mode/);
 assert.match(page,/tab!=="COMANDAS"&&<section className="pdv-summary-grid">/);
 assert.match(css,/\.pdv-command-detail\{grid-template-columns/);
 assert.match(css,/@media\(max-width:620px\)/);
 for(const source of [home,page,css])assert.doesNotMatch(source,/LOOPVET|LOOPVET.COM|#3479d6/i);
});

test("troca de CNPJ da mesma organizacao preserva comanda e descarta valores temporarios",()=>{
 assert.match(page,/previousOrganizationIdRef\.current===nextOrganizationId/);
 assert.match(page,/hasPermission\("pdv\.acessar"\)/);
 assert.match(page,/if\(!keepOrder\)\{setCommandDetailId\(null\)/);
 assert.match(page,/setCommandItemId\(""\)/);
 assert.match(page,/setCommandPayments\(\[\{forma:"PIX",valor:0,parcelas:1\}\]\)/);
 assert.match(page,/queryKey: \["pdv-command-detail", selectedOrganization\?\.id, selectedCompany\?\.id, commandDetailId\]/);
 assert.match(page,/queryKey: \["pdv-commands", selectedOrganization\?\.id, selectedCompany\?\.id\]/);
});

test("busca modal começa vazia e consulta catálogo escopado conforme digitação",()=>{
 assert.match(page,/const commandPickerQuery=useQuery/);
 assert.match(page,/queryKey:\["pdv-command-picker",selectedOrganization\?\.id,selectedCompany\?\.id,intelligentPreference,commandCatalogSearch\.trim\(\)\]/);
 assert.match(page,/enabled:Boolean\(catalogPickerOpen&&commandDetailId&&selectedOrganization\?\.id&&selectedCompany\?\.id&&commandCatalogSearch\.trim\(\)\)/);
 assert.match(page,/aria-label="Pesquisar produtos e serviços"/);
 assert.match(page,/title="Buscar produto ou serviço"/);
 assert.match(page,/!commandCatalogSearch\.trim\(\)\?/);
 assert.match(page,/setPickedCatalogItem\(item\);setCommandItemId\(item.id\)/);
 assert.match(page,/pickedCatalogItem&&!baseCommandCatalog\.some/);
 assert.doesNotMatch(page,/aria-label="Buscar no catálogo de todos os CNPJs"/);
 assert.match(css,/\.pdv-delete-action:not\(:disabled\):hover/);
 assert.match(css,/\.pdv-command-section-title strong/);
});

test("revisão antecede conversão e pagamento abre modal sem catálogo",()=>{
 assert.match(page,/setReviewedCommand\(commandDetail\)/);
 assert.match(page,/title="Revisar comanda"/);
 assert.match(page,/Voltar e editar/);
 assert.match(page,/onClick=\{continueReviewedCommand\}/);
 assert.match(page,/commandReviewMatches\(review,saved\)/);
 assert.match(page,/<UnifiedCommandCheckoutModal/);
 const modal=read("../src/components/UnifiedCommandCheckoutModal.jsx");
 assert.doesNotMatch(modal,/PdvSaleLayout|PdvProductCard/);
 assert.match(modal,/Confirmo que todos os valores acima foram efetivamente recebidos/);
 assert.match(modal,/receiptFromConfirmedAllocation\(prep,draft.versao,allocation,forms,confirmed\)/);
 assert.match(modal,/\/fechar-manual/);
 assert.match(modal,/lock.current=true;finish.mutate\(\)/);
 assert.match(modal,/Não repita o recebimento/);
});

import {commandReviewMatches,receiptFromConfirmedAllocation,validModalPaymentMetadata} from "../src/lib/unifiedModalCheckout.js";
test("revisão rejeita itens, tutor e valores alterados",()=>{
 const item={id:"i",empresaId:"a",itemCatalogoId:"p",petId:null,quantidade:1,valorUnitario:10,valorTotal:10,status:"ATIVO"};
 const review={id:"c",status:"ABERTA",cliente:{id:"t"},itens:[item]};
 assert.equal(commandReviewMatches(review,structuredClone(review)),true);
 assert.equal(commandReviewMatches(review,{...review,itens:[{...item,valorTotal:11}]}),false);
 assert.equal(commandReviewMatches(review,{...review,cliente:{id:"u"}}),false);
 assert.equal(commandReviewMatches(review,{...review,itens:[{...item,petId:"other"}]}),false);
});
test("finalização exige confirmação explícita e confere snapshot ordenado",()=>{
 const allocation={pronto:true,alocacoes:[{empresaId:"a",sessaoCaixaId:"cx",pagamentos:[{forma:"PIX",valorCentavos:3000},{forma:"CARTAO_CREDITO",valorCentavos:5000}]}]};
 const prep={status:"PREPARADA",versao:1,operacoes:[{empresaId:"a",sessaoCaixaId:"cx",total:"80.00",pagamentos:[{forma:"CARTAO_CREDITO",valorCentavos:5000},{forma:"PIX",valorCentavos:3000}]}]};
 const forms={a:{pagamentos:[{forma:"PIX",valor:"30",referencia:"pix"},{forma:"CARTAO_CREDITO",valor:"50",parcelas:"3"}]}};
 assert.throws(()=>receiptFromConfirmedAllocation(prep,1,allocation,forms,false));
 const out=receiptFromConfirmedAllocation(prep,1,allocation,forms,true);
 assert.equal(out.alocacoes[0].pagamentos[0].parcelas,3);
 assert.equal(out.alocacoes[0].pagamentos[1].referencia,"pix");
 assert.throws(()=>receiptFromConfirmedAllocation({...prep,versao:2},1,allocation,forms,true));
 assert.throws(()=>receiptFromConfirmedAllocation({...prep,operacoes:[{...prep.operacoes[0],sessaoCaixaId:"outro"}]},1,allocation,forms,true));
 assert.equal(validModalPaymentMetadata(forms),true);
 assert.equal(validModalPaymentMetadata({a:{pagamentos:[{forma:"CARTAO_CREDITO",valor:"50",parcelas:"25"}]}}),false);
});

test("refinamento visual da revisão exibe tutor, pets, empresas e itens sem ações de edição",()=>{
 const review=page.slice(page.indexOf('<Modal open={Boolean(reviewedCommand)'),page.indexOf('<Modal open={Boolean(resumeOrder)}'));
 for(const marker of ["pdv-review-hero","pdv-review-metrics","reviewPets.join","reviewItems.map","reviewCompanyTotals.entries","formatCurrency(reviewTotal)","Voltar e editar","Ir para pagamento"])assert.ok(review.includes(marker),marker);
 assert.doesNotMatch(review,/<input|<select|addCommandItemMutation|removeCommandItemMutation/);
 assert.match(css,/\.pdv-review-totals \.pdv-modal-total/);
});
test("sucesso apresenta alocações e ações de navegação somente após resposta da venda",()=>{
 const modal=read("../src/components/UnifiedCommandCheckoutModal.jsx");
 for(const marker of ["done?<div className=\"pdv-sale-success-polish\"","allocation.alocacoes.find","payment.valorCentavos/100","Estoque atualizado","Caixa atualizado por empresa","Nova venda","Ver histórico","Voltar às comandas"])assert.ok(modal.includes(marker),marker);
 assert.match(modal,/done=finish.isSuccess/);
 assert.match(modal,/footer=\{done\?/);
 assert.match(page,/onHistory=\{\(\)=>\{setModalCheckout\(null\);setTab\("HISTORICO"\)/);
 assert.match(page,/getElementById\("pdv-new-order-tutor"\)/);
 assert.match(home,/id="pdv-new-order-tutor"/);
 assert.doesNotMatch(page.match(/onNewSale=\{[^\n]+/)[0],/api\.post|createCommandMutation/);
});

import {pdvItemIconKind} from "../src/lib/pdvServiceIcon.js";
test("ícones de serviço distinguem grooming e clínica pelo CNPJ real",()=>{
 assert.equal(pdvItemIconKind({itemCatalogo:{tipo:"SERVICO"},empresa:{tipo:"BANHO_TOSA"},descricao:"Serviço"}),"GROOMING");
 assert.equal(pdvItemIconKind({tipo:"SERVICO",empresa:{tipo:"LOJA_CONSULTORIO"},nome:"Consulta"}),"CLINICAL");
 assert.equal(pdvItemIconKind({tipo:"PRODUTO",empresa:{tipo:"BANHO_TOSA"}}),"PRODUCT");
 assert.equal(pdvItemIconKind({tipo:"SERVICO",nome:"Banho para Pequeno Porte"}),"GROOMING");
 assert.equal(pdvItemIconKind({tipo:"SERVICO",nome:"Outro"}),"SERVICE");
 assert.match(page,/kind==="GROOMING"\?Scissors/);
});
test("cabeçalho e CTA compactos; modais retêm scroll/foco e ações destrutivas têm estilo global",()=>{
 const header=page.slice(page.indexOf('<div className="pdv-order-workspace__top">'),page.indexOf('<div className="pdv-order-workspace__top">')+1800);
 assert.ok(header.indexOf("pdv-command-title-row")<header.indexOf("pdv-command-back"));
 assert.match(header,/pdv-command-status--/);
 assert.match(page,/<ListChecks size=\{18\}\/> \{convertCommandMutation.isPending\?"Preparando...":"Revisar e finalizar"\}/);
 const shared=read("../src/index.css"),modal=read("../src/components/Modal.jsx");
 assert.match(shared,/html:has\(\.modal-layer\),body:has\(\.modal-layer\)\{overflow:hidden/);
 assert.match(shared,/\.modal-card__body\{overscroll-behavior:contain/);
 assert.match(shared,/svg.lucide-trash-2/);
 assert.match(shared,/data-action="delete"/);
 assert.match(modal,/openDialogs\.push\(card\)/);
 assert.match(modal,/document\.removeEventListener\("focusin"/);
 assert.match(modal,/event.key!=="Tab"/);
});

import {formsFromSavedPreparation} from "../src/lib/unifiedModalCheckout.js";
test("retomada de comanda utiliza modal de leitura e reserva existente, sem catálogo",()=>{
 assert.ok(page.includes('onOpenDraft={draft=>{setCheckoutNotice("");resumeMutation.reset();setResumeOrder(draft)'));
 const resume=page.slice(page.indexOf("const resumeOrderQuery="),page.indexOf("const resumeMutation="));
 assert.doesNotMatch(resume,/api.post|api.put/);
 assert.match(resume,/preparacao-execucao/);
 assert.match(page,/title="Retomar pagamento"/);
 assert.match(page,/if\(!reservation\)\{/);
 assert.match(page,/commandReviewMatches\(saved,fresh\)/);
 const modal=read("../src/components/UnifiedCommandCheckoutModal.jsx");
 assert.match(modal,/if\(immutable\)/);
 assert.match(modal,/prep.fingerprint!==preparation.fingerprint/);
 assert.match(modal,/disabled=\{pending\|\|immutable\}/);
 assert.match(modal,/useState\(false\)/);
});
test("preparação recuperada preserva valores e não supõe parcelas do crédito",()=>{
 const reservation={id:"r",operacoes:[{empresaId:"a",valor:"50.00"}]};
 const prep={status:"PREPARADA",versao:2,reservaId:"r",operacoes:[{empresaId:"a",sessaoCaixaId:"cx",pagamentos:[{forma:"CARTAO_CREDITO",valorCentavos:5000}]}]};
 const forms=formsFromSavedPreparation(prep,reservation,2);
 assert.equal(forms.a.pagamentos[0].valor,"50.00");
 assert.equal(forms.a.pagamentos[0].parcelas,"");
 assert.equal(validModalPaymentMetadata(forms),false);
 assert.throws(()=>formsFromSavedPreparation({...prep,reservaId:"other"},reservation,2));
 assert.throws(()=>formsFromSavedPreparation({...prep,versao:3},reservation,2));
 assert.throws(()=>formsFromSavedPreparation({...prep,operacoes:[{...prep.operacoes[0],pagamentos:[{forma:"PIX",valorCentavos:4900}]}]},reservation,2));
});

test("caixa mantém ações existentes com hierarquia e ícones próprios",()=>{
 for(const marker of ["pdv-cash-hero","pdv-cash-supply","pdv-cash-withdraw","pdv-cash-close","LockKeyhole"])assert.ok(page.includes(marker),marker);
 for(const marker of ["pdv-cash-supply","pdv-cash-withdraw","pdv-cash-close","LockKeyhole"])assert.ok(home.includes(marker),marker);
 assert.match(page,/setCashModal\("SUPPLY"\)/);
 assert.match(page,/setCashModal\("WITHDRAW"\)/);
 assert.match(page,/setCashModal\("CLOSE"\)/);
});

test("cancelamento por desistência na retomada exige confirmação e não chama estorno",()=>{
 assert.ok(page.includes("Cancelar comanda por desistência"));
 assert.ok(page.includes("confirmouSemPagamento:true"));
 assert.ok(page.includes("/cancelar-comanda"));
 const mutation=page.slice(page.indexOf("const cancelUnpaidMutation="),page.indexOf("const cancelSaleMutation ="));
 assert.doesNotMatch(mutation,/estornar-manual|fechar-manual/);
 assert.ok(mutation.includes("retry:false"));
 assert.ok(mutation.includes("cancelUnpaidLock.current"));
});

test("cadastro rápido usa a mesma modal e payload das páginas de clientes e pets",()=>{
 const quick=read("../src/components/PdvQuickRegistration.jsx"),shared=read("../src/components/RegistrationModals.jsx"),clientsPage=read("../src/pages/ClientsPage.jsx"),petsPage=read("../src/pages/PetsPage.jsx");
 for(const marker of ["ClientRegistrationModal","PetRegistrationModal","clientRegistrationPayload","petRegistrationPayload","getSelectedCompanyId()!==companyId","lockedTutor","retry:false"])assert.ok(quick.includes(marker),marker);
 assert.ok(clientsPage.includes("<ClientRegistrationModal"));assert.ok(petsPage.includes("<PetRegistrationModal"));
 assert.ok(shared.includes("disabled={Boolean(editingPet)||lockedTutor}"));
 assert.ok(home.includes('aria-label="Cadastrar cliente"'));assert.ok(home.includes('aria-label="Cadastrar pet"'));
 assert.ok(page.includes('setCommandAttachClientId(saved.id)'));assert.ok(page.includes('setCommandPetId(saved.id)'));
});

test("comanda aberta pode ser cancelada inclusive vazia, com revisão e confirmação",()=>{
 assert.ok(page.includes("canCancelOrdinary"));assert.ok(page.includes("onClick={openCancelOrdinary}"));assert.ok(page.includes("/pdv/comandas/${snapshot.id}/cancelar"));assert.ok(page.includes("itensAtivos:snapshot.itensAtivos"));assert.ok(page.includes("confirmouSemPagamento:true"));assert.ok(page.includes("cancelOrdinaryLock.current"));
});
