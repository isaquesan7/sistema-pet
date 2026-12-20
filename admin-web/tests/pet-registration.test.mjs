import test from "node:test";
import assert from "node:assert/strict";
import {emptyPetForm,petRegistrationPayload} from "../src/lib/registrationForms.js";
test("Pet registration preserves clinical data and prohibits tutor reassignment while editing",()=>{
 const form={...emptyPetForm,clienteId:"tutor",especieId:"dog",nome:"  Thor ",alergias:"Existing",doencasPreexistentes:"Existing illness",observacoes:"Note",peso:"5.7"};
 const create=petRegistrationPayload(form),edit=petRegistrationPayload(form,true);
 assert.equal(create.clienteId,"tutor");
 assert.equal(edit.nome,"Thor");
 assert.equal(edit.observacoes,"Note");
 assert.equal(edit.peso,5.7);
 for(const payload of [create,edit]){
  assert.ok(!Object.hasOwn(payload,"alergias"));
  assert.ok(!Object.hasOwn(payload,"doencasPreexistentes"));
 }
 assert.ok(!Object.hasOwn(edit,"clienteId"));
});
