import test from "node:test";
import assert from "node:assert/strict";
import {gerarCodigoInterno,codigoEfetivo,consolidarMarcas} from "../src/modules/catalogo/catalogo-identificacao.js";
import {entradaSchema} from "../src/modules/estoque/estoque.schema.js";
test("SKU is server-generated for either item type, with no replacement of existing or manual code",()=>{
 assert.match(codigoEfetivo({tipo:"PRODUTO",informado:"  "}),/^PRD-[A-F0-9]{16}$/);
 assert.match(codigoEfetivo({tipo:"SERVICO"}),/^SRV-[A-F0-9]{16}$/);
 assert.equal(codigoEfetivo({tipo:"PRODUTO",informado:" SKU-1 ",atual:"old"}),"SKU-1");
 assert.equal(codigoEfetivo({tipo:"PRODUTO",informado:null,atual:"old"}),"old");
 const codes=Array.from({length:1000},()=>gerarCodigoInterno("SERVICO"));
 assert.equal(new Set(codes).size,codes.length);
});
test("Brand choices deduplicate case and trim whitespace without changing persisted spelling",()=>{
 assert.deepEqual(consolidarMarcas([{marca:" Marca A "},{marca:"marca a"},{marca:"Marca B"},{marca:null},{marca:" "}]),["Marca A","Marca B"]);
});
test("Stock receipt accepts a real expiry date and rejects invalid calendar dates",()=>{
 const body={itens:[{itemCatalogoId:"p",quantidade:1,custoUnitario:2,numeroLote:"L",dataValidade:"2027-02-28"}]};
 assert.equal(entradaSchema.safeParse(body).success,true);
 for(const date of ["2027-02-30","2027-13-01","01/01/2027","2027-02-28T00:00:00Z"]){
  assert.equal(entradaSchema.safeParse({itens:[{...body.itens[0],dataValidade:date}]}).success,false);
 }
});
