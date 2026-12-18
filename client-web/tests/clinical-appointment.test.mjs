import test from "node:test";
import assert from "node:assert/strict";
import {clinicalAppointment} from "../src/lib/clinical-appointment.js";
test("free linked return is clearly distinguished and only managed by clinic",()=>{
 const a=clinicalAppointment({id:"return",retorno:true,origem:"INTERNO",agendadoPara:"2027-01-01T12:00:00Z",pet:{nome:"Paciente"},veterinario:{nome:"Vet"},status:"AGUARDANDO"});
 assert.equal(a.title,"Retorno veterinário");assert.equal(a.vet,"Vet");assert.equal(a.canCancel,false);assert.equal(a.retorno,true);
 const ordinary=clinicalAppointment({id:"normal",origem:"APP",itemAgendado:{nome:"Consulta particular"}});assert.equal(ordinary.title,"Consulta particular");assert.equal(ordinary.canCancel,true);assert.equal(ordinary.retorno,false);
 assert.equal(clinicalAppointment({origem:"APP",retorno:true}).canCancel,false);
});
