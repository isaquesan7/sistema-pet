import {categoryName,applicationHash} from "./clinical-application.contract.js";

const categoryNames={EXAME:["exame","exames"],PROCEDIMENTO:["procedimento","procedimentos"]};
export function matchesClinicalService(item,kind,organizacaoId){
 const c=item?.categoria;
 return Boolean(item?.ativo&&item.tipo==="SERVICO"&&c?.ativo&&c.tipo==="SERVICO"&&c.organizacaoId===organizacaoId&&categoryNames[kind]?.includes(categoryName(c.nome)));
}
export function clinicalLaunchHash(kind,body,quantidade){
 return applicationHash({kind,itemCatalogoId:body.itemCatalogoId,quantidade,observacoes:body.observacoes||null,precoEsperado:body.precoEsperado});
}
export function assertClinicalLaunch(item,kind,organizacaoId,qtd,precoEsperado){
 if(!matchesClinicalService(item,kind,organizacaoId))throw Error("CATEGORIA_SERVICO_CLINICO_INVALIDA");
 if(!Number.isInteger(qtd)||qtd<1||qtd>999999||Number(item.precoVenda)*qtd>9999999999.99)throw Error("QUANTIDADE_INVALIDA");
 if(!Number.isFinite(precoEsperado)||Math.round(precoEsperado*100)!==Math.round(Number(item.precoVenda)*100))throw Error("PRECO_CLINICO_ALTERADO");
}
