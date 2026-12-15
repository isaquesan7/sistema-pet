import test from "node:test";
import assert from "node:assert/strict";
import { validarComandaServico } from "../src/modules/pdv/pdv-comanda-vinculo-servico.js";
const args={comandaId:"c",organizacaoId:"org",clienteId:"tutor",empresaId:"B",usuarioId:"u"};
function fixture({comanda={},ids=["A","B"],optIn=true,missing=false}={}){
  let locked=false;
  return {
    $queryRaw: async()=>{locked=true;},
    comanda:{findFirst:async({where})=>{
      assert.equal(locked,true);assert.deepEqual(where,{id:"c",organizacaoId:"org",clienteId:"tutor"});
      return missing?null:{id:"c",empresaOrigemId:"A",itens:[{empresaId:"A"}],status:"ABERTA",rascunhoUnificado:false,vendas:[],...comanda};
    }},
    organizacao:{findUnique:async()=>({configuracao:{pdvUnificadoHabilitado:optIn}})},
    usuarioEmpresa:{findMany:async({where})=>{
      assert.equal(where.usuarioId,"u");assert.equal(where.ativo,true);assert.equal(where.empresa.organizacaoId,"org");
      assert.equal(where.cargo.permissoes.some.permissao.codigo,"pdv.acessar");
      return ids.map(empresaId=>({empresaId}));
    }},
  };
}
test("vínculo explícito preserva comanda escolhida e aceita dois CNPJs autorizados",async()=>{
  assert.equal((await validarComandaServico(fixture(),args)).id,"c");
});
test("outro tutor ou tenant, ausência de permissão e opt-out não autorizam vínculo",async()=>{
  for(const options of [{missing:true},{ids:["B"]},{ids:["A"]},{optIn:false}])
    await assert.rejects(validarComandaServico(fixture(options),args),/COMANDA_VINCULO_SEM_ACESSO/);
});
test("comanda encerrada, parcial, em checkout ou com venda anterior não recebe serviços",async()=>{
  for(const comanda of [{status:"FECHADA"},{status:"CANCELADA"},{status:"PARCIALMENTE_FECHADA"},{rascunhoUnificado:true},{vendas:[{id:"v"}]}])
    await assert.rejects(validarComandaServico(fixture({comanda}),args),/COMANDA_VINCULO_INDISPONIVEL/);
});

test("vínculos operacionais sem itens também exigem autorização de todos os CNPJs",async()=>{
 const comanda={empresaOrigemId:"A",itens:[],atendimentosClinicos:[{empresaId:"C"}]};
 await assert.rejects(validarComandaServico(fixture({comanda,ids:["A","B"]}),args),/COMANDA_VINCULO_SEM_ACESSO/);
 assert.equal((await validarComandaServico(fixture({comanda,ids:["A","B","C"]}),args)).id,"c");
});
