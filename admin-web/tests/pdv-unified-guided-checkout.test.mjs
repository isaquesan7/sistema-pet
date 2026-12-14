/** M.5.71 — o balcão não anuncia uma venda gravada antes do servidor autorizá-la.
 * O operador percorre o fluxo existente, sem motor paralelo de checkout. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const load=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const page=load("../src/pages/UnifiedPdvPreviewPage.jsx");
const shared=load("../src/components/PdvSaleLayout.jsx");
const css=load("../src/clients.css");
const gate=load("../../api/src/modules/pdv/pdv-unificado-checkout-manual.gate.js");

test("o CTA guiado é acionável sem executar pagamentos diretos",()=>{
 for(const marker of [
  "const checkoutStage=", "const canContinue=", "function continueCheckout()",
  'checkoutStage==="SALVAR"', 'checkoutStage==="RESERVAR"',
  'checkoutStage==="RECEBIMENTOS"', "save.mutate()", "reserveMutation.mutate()",
  "paymentSectionRef.current?.scrollIntoView", "onClick={continueCheckout}",
  "label={checkoutActionLabel}", "disabled={!canContinue}"
 ])assert.ok(page.includes(marker),"Etapa protegida ausente: "+marker);
 assert.doesNotMatch(page,/disabled=\{true\} reason=\{manualCheckoutEnabled/);
 assert.match(shared,/label\|\|/);
});
test("simulação mantém gate exato por organização e CNPJ",()=>{
 assert.match(page,/checkoutUnificadoDisponivel/);
 assert.match(page,/checkoutEnabled=\{manualCheckoutEnabled\}/);
 assert.match(page,/fechar-manual/);
 assert.match(page,/registro da venda inteligente está bloqueado na API/);
 assert.match(gate,/POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED/);
 assert.match(gate,/POINTVET_UNIFIED_MANUAL_CHECKOUT_ORG_IDS/);
 assert.match(gate,/POINTVET_UNIFIED_MANUAL_CHECKOUT_COMPANY_IDS/);
 assert.match(gate,/empresaManualAutorizada\(empresaId\)/);
});
test("não duplicar no fluxo os resumos técnicos e ação de reservar",()=>{
 assert.match(page,/<details className="pv-unified-advanced">/);
 assert.match(page,/<summary>Detalhes avançados de planejamento e auditoria<\/summary>/);
 assert.match(page,/<details className="panel pv-unified-history">/);
 assert.equal((page.match(/onClick=\{\(\)=>reserveMutation\.mutate\(\)\}/g)||[]).length,0);
 assert.match(css,/\.pv-unified-preview \.pv-unified-advanced>summary:focus-visible/);
 assert.match(page,/PdvPaymentSection/);
});

test("configuração do piloto nunca remove o gate nem copia credenciais",()=>{
 assert.match(page,/Copiar IDs para configurar o piloto/);
 assert.match(page,/empresasAutorizadas:/);
 assert.match(page,/empresa\.pdvAcessar/);
 assert.match(page,/navigator\.clipboard\.writeText/);
 assert.doesNotMatch(page,/POINTVET_UNIFIED_MANUAL_CHECKOUT_ENABLED\s*=\s*"1"/);
 assert.match(css,/\.pv-unified-preview \.pv-unified-pilot-config/);
});

test("estorno integral recebe autorização no fechamento imediato e ao reabrir venda",()=>{
 const calls=page.match(/<UnifiedManualReceiptPreview[\s\S]*?\/>/g)||[];
 assert.equal(calls.length,2,"As duas entradas para estorno devem reutilizar o mesmo componente");
 for(const rendered of calls){
  assert.match(rendered,/checkoutEnabled=\{checkoutEnabled\}/);
  assert.match(rendered,/reversalEnabled=\{reversalEnabled\}/);
  assert.match(rendered,/onEstorno=\{onEstorno\}/);
 }
 assert.match(page,/vendaRegistrada&&reversalEnabled&&hasPermission\("pdv\.cancelar_venda"\)/);
 assert.match(page,/vendaRegistrada&&!reversalEnabled/);
 assert.match(page,/vendaRegistrada&&reversalEnabled&&!hasPermission/);
 assert.match(page,/\/estornar-manual/);
 assert.match(page,/Estorno integral desta comanda/);
});

 test("checkout simplificado preserva conferência e preparação antes da venda",()=>{
 assert.match(page,/const review=\(await api.post\(\x60\$\{base\}\/conferencia-alocacao/);
 assert.match(page,/if\(!review\?\.preConferenciaAprovada\)/);
 assert.match(page,/return \(await api.post\(\x60\$\{base\}\/preparacao-execucao/);
 assert.match(page,/!prepared&&!finished/);
 assert.match(page,/!checkoutEnabled&&<button[^>]*disabled=\{!resultado.pronto\}/);
 assert.match(page,/Venda registrada com sucesso/);
 assert.match(page,/Voltar às comandas/);
 assert.doesNotMatch(page,/Alocações consistentes — execução ainda desativada/);
 });
