import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("seletor é compartilhado e nunca escolhe automaticamente uma comanda",()=>{
 const selector=read("../src/components/ServiceCommandSelector.jsx"),clinic=read("../src/pages/ConsultorioPage.jsx"),grooming=read("../src/pages/BanhoTosaPage.jsx");
 assert.ok(selector.includes("/pdv/comandas/central/vinculaveis"));assert.ok(selector.includes('selectedOrganization?.id,selectedCompany?.id,clienteId'));
 assert.ok(selector.includes("options.some(c=>c.id===value)"));assert.ok(selector.includes("!query.isFetching&&!query.isError"));
 assert.ok(clinic.includes('clienteId: e.target.value, petId: "",comandaId:""'));assert.ok(clinic.includes("comandaId:attendanceForm.comandaId||null"));
 assert.ok(grooming.includes('setCheckinComandaId("")'));assert.ok(grooming.includes("comandaId:checkinBillable?checkinComandaId||null:null"));
 assert.ok(grooming.includes("comandaId:directBillable?directForm.comandaId||null:null"));
 assert.ok(grooming.includes('api.post("/banho-tosa/ordens"'));
});
