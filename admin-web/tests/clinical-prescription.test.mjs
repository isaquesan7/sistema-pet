import test from "node:test";
import assert from "node:assert/strict";
import {blankStructuredMedication,serializeMedication,numericDraft,CUSTOM,formulaLabel} from "../src/lib/clinical-prescription.js";
import {brandAccent,safeBrandUrl,prescriptionMarkup} from "../src/lib/clinical-prescription-paper.js";
const item=()=>({...blankStructuredMedication(),medicamento:"Item sintético",formula:"FARMACIA_HUMANA",orientacao:"Instrução de teste",quantidadeValor:"1",quantidadeUnidade:"unidade(s)",via:"Oral"});
test("pharmacy type is explicit and legacy print remains compatible",()=>{
 assert.equal(serializeMedication(item()).formula,"FARMACIA_HUMANA");
 assert.equal(serializeMedication({...item(),formula:"FARMACIA_VETERINARIA"}).formula,"FARMACIA_VETERINARIA");
 assert.equal(serializeMedication({...item(),formula:"MANIPULADA"}).formula,"MANIPULADA");
 assert.throws(()=>serializeMedication({...item(),formula:""}),/tipo de farmácia/);
 assert.equal(formulaLabel("FARMACIA"),"Farmácia");
});
test("numeric draft accepts decimal comma or dot without casting clinical values",()=>{
 for(const x of ["","0","1","0,","2.50","0,125"])assert.equal(numericDraft(x),true);
 for(const x of ["-1","1e3","1.2.3","1 mg","1,2.3","abc"])assert.equal(numericDraft(x),false);
 assert.throws(()=>serializeMedication({...item(),quantidadeValor:"0"}),/maior que zero/);
 assert.throws(()=>serializeMedication({...item(),quantidadeValor:"2,"}),/maior que zero/);
});
test("optional fields remain empty and structured values are safely formatted",()=>{
 const empty=serializeMedication(item());
 assert.equal(empty.dose,"");assert.equal(empty.frequencia,"");assert.equal(empty.duracao,"");
 const result=serializeMedication({...item(),quantidadeValor:"1.5",quantidadeUnidade:"mL",concentracaoValor:"2,50",concentracaoUnidade:"mg/mL",doseValor:"0.50",doseUnidade:"mL",frequencia:"A cada",frequenciaValor:"12",frequenciaPeriodo:"hora(s)",duracaoValor:"3",duracaoUnidade:"dia(s)"});
 assert.equal(result.quantidade,"1,5 mL");assert.equal(result.concentracao,"2,50 mg/mL");assert.equal(result.dose,"0,50 mL");assert.equal(result.frequencia,"A cada 12 horas");assert.equal(result.duracao,"3 dias");assert.equal("quantidadeValor" in result,false);
});
test("partial pairs and missing required values are rejected, custom options remain possible",()=>{
 for(const patch of [{via:""},{quantidadeUnidade:""},{doseValor:"1"},{concentracaoUnidade:"mg/mL"},{duracaoUnidade:"dia(s)"},{frequencia:"A cada",frequenciaValor:"1"},{frequencia:"Vezes por período",frequenciaValor:"1,5",frequenciaPeriodo:"dia"},{via:CUSTOM}])assert.throws(()=>serializeMedication({...item(),...patch}));
 const result=serializeMedication({...item(),quantidadeUnidade:CUSTOM,quantidadeOutra:"embalagem",via:CUSTOM,viaOutra:"Via personalizada",concentracaoUnidade:CUSTOM,concentracaoOutra:"Composição informada",doseUnidade:CUSTOM,doseOutra:"Dose informada",frequencia:CUSTOM,frequenciaOutra:"Intervalo específico",duracaoUnidade:"Uso contínuo"});
 assert.equal(result.quantidade,"1 embalagem");assert.equal(result.via,"Via personalizada");assert.equal(result.concentracao,"Composição informada");assert.equal(result.dose,"Dose informada");assert.equal(result.frequencia,"Intervalo específico");assert.equal(result.duracao,"Uso contínuo");
});
test("print markup escapes untrusted identity and logo; logo and watermark only use approved URL schemes",()=>{
 assert.equal(safeBrandUrl("javascript:alert(1)"),"");assert.equal(safeBrandUrl("https://user:pass@example.test/a"),"");assert.equal(brandAccent("red; background: url(x)"),"#6551c8");assert.notEqual(brandAccent("#ffff00"),"#ffff00");
 const snap={titulo:"Receituário simples",identificacao:{empresa:{nome:"<script>",marca:{logoUrl:"https://example.test/logo.png?a=1&b=2",corPrimaria:"#6551c8"}},tutor:{nome:"Tutor"},pet:{nome:"Pet"},profissional:{nome:"Vet"}},itens:[serializeMedication(item())]};
 const render=opts=>prescriptionMarkup(snap,{recordHtml:()=>"",textOf:()=>"",dateFmt:()=>"Data",dateOnly:x=>x,sex:x=>x,...opts});
 const draft=render({draft:true});assert.match(draft,/rx-watermark/);assert.match(draft,/rx-logo/);assert.match(draft,/a=1&amp;b=2/);assert.match(draft,/&lt;script&gt;/);assert.doesNotMatch(draft,/<script>/);assert.match(draft,/Prévia · Não emitida/);
 assert.match(render({copy:"2ª via · arquivo clínico"}),/Recebimento pelo responsável/);
 snap.identificacao.empresa.marca.logoUrl="javascript:alert(1)";assert.doesNotMatch(render({}),/<img/);
});

test("compact prescription header uses only clinic contact; signature reserves stamp space and neutral system credit",()=>{
 const snap={titulo:"Receituário simples",identificacao:{empresa:{nome:"Clínica",telefone:"71999999999",email:"clinica@example.test",endereco:"Rua da Clínica, 1",registroCrmv:"REG 1"},tutor:{nome:"Tutor"},pet:{nome:"Pet"},profissional:{nome:"Vet",crmv:"CRMV-BA 123",telefone:"71911111111",email:"privado@example.test",endereco:"Endereço privado"}},itens:[serializeMedication(item())]};
 const opts={recordHtml:()=>"",textOf:()=>"",dateFmt:()=>"Data",dateOnly:x=>x,sex:x=>x};
 for(const mode of [{draft:true},{copy:"1ª via"},{copy:"2ª via"}]){
  const html=prescriptionMarkup(snap,{...opts,...mode});
  assert.match(html,/Telefone:<\/b> 71999999999/);assert.match(html,/clinica@example.test/);assert.match(html,/Rua da Clínica, 1/);assert.doesNotMatch(html,/privado@example.test|71911111111|Endereço privado|℞/);
  assert.match(html,/<h1>Receituário veterinário<\/h1><span class="rx-title-type">Simples<\/span>/);
  assert.match(html,/rx-stamp-area[^]*rx-sign-line[^]*<strong>Vet<\/strong><div>CRMV-BA 123<\/div>/);
  assert.match(html,/rx-credit">Gerado pelo sistema PointVet/);assert.doesNotMatch(html,/assinatura digital|assinado digitalmente/i);
 }
 // Historical records may not contain institutional contact. No private fallback in their reprints.
 snap.identificacao.empresa={nome:"Clínica antiga"};
 const old=prescriptionMarkup(snap,opts);
 assert.doesNotMatch(old,/privado@example.test|71911111111|Endereço privado/);
});
