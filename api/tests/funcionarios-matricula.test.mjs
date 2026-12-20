import test from "node:test";
import assert from "node:assert/strict";
import {comMatriculaFuncionario, gerarMatriculaFuncionario} from "../src/modules/funcionarios/funcionarios-matricula.js";
const collision = Object.assign(new Error("Unique constraint"), {code:"P2002",meta:{target:["organizacaoId","matricula"]}});
test("generates valid matrícula and preserves manually assigned values", async()=>{
 const codes=Array.from({length:100},gerarMatriculaFuncionario);
 assert.equal(new Set(codes).size,100);
 assert.ok(codes.every(code=>/^MAT-[0-9A-F]{12}$/.test(code)));
 for(const blank of [undefined,null,"","  "]) assert.equal(await comMatriculaFuncionario(blank,null,x=>x,()=>"MAT-TEST"),"MAT-TEST");
 assert.equal(await comMatriculaFuncionario("  01024  ",null,x=>x),"01024");
 assert.equal(await comMatriculaFuncionario(null,"01024",x=>x),undefined);
});
test("retries automatic conflicts, reports manual duplicate, does not swallow unrelated errors", async()=>{
 let i=0;
 assert.equal(await comMatriculaFuncionario(null,null,x=>{if(++i===1)throw collision;return x},()=>String(i)), "1");
 await assert.rejects(comMatriculaFuncionario("01024",null,()=>{throw collision}),/MATRICULA_JA_CADASTRADA/);
 await assert.rejects(comMatriculaFuncionario(null,null,()=>{throw collision}),/MATRICULA_INDISPONIVEL/);
 const other=Object.assign(new Error("cpf"),{code:"P2002",meta:{target:["cpf"]}});
 await assert.rejects(comMatriculaFuncionario(null,null,()=>{throw other}),e=>e===other);
});
