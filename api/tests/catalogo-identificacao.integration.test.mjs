/** Regression of persisted SKU, brand and lot data in disposable PostgreSQL only. */
import test from "node:test";
import assert from "node:assert/strict";
const url=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
assert.equal(process.env.NODE_ENV,"test");
assert.ok(["localhost","127.0.0.1"].includes(url.hostname)&&url.pathname==="/pointvet_unified_ci","Disposable CI database required");
const {default:prisma}=await import("../src/config/prisma.js");
const {criarItem,atualizarItem,listarMarcas,criarCategoria}=await import("../src/modules/catalogo/catalogo.service.js");
const {criarEntrada,listarProdutos}=await import("../src/modules/estoque/estoque.service.js");
test("SKU generation, manual codes, scoped brands and receipt lot expiry are persisted",async()=>{
 const suffix=Date.now().toString(36);
 const org="catalog-ci-org-"+suffix,empresaId="catalog-ci-a-"+suffix,other="catalog-ci-b-"+suffix,usuarioId="catalog-ci-user-"+suffix;
 try{
  await prisma.organizacao.create({data:{id:org,slug:org,nome:"Catálogo CI"}});
  await prisma.empresa.createMany({data:[
   {id:empresaId,organizacaoId:org,cnpj:"93"+String(Date.now()).slice(-12),nomeFantasia:"Catálogo A",razaoSocial:"Catálogo A",tipo:"LOJA_CONSULTORIO"},
   {id:other,organizacaoId:org,cnpj:"94"+String(Date.now()).slice(-12),nomeFantasia:"Catálogo B",razaoSocial:"Catálogo B",tipo:"BANHO_TOSA"},
  ]});
  await prisma.usuario.create({data:{id:usuarioId,nome:"Operador CI",email:usuarioId+"@example.invalid",senhaHash:"ci-only"}});
  const context={empresaId,organizacaoId:org,usuarioId};
  const category=await criarCategoria(org,{nome:"Medicamentos CI",tipo:"PRODUTO"});
  const product=await criarItem({...context,dados:{nome:"Produto CI",tipo:"PRODUTO",categoriaId:category.id,custoReferencia:10,precoVenda:20,produto:{marca:"Marca A",controlaEstoque:true,controlaValidade:true}}});
  assert.match(product.codigoInterno,/^PRD-/);
  assert.equal(product.produto.controlaLote,true);
  const service=await criarItem({...context,dados:{nome:"Consulta CI",tipo:"SERVICO",precoVenda:80}});
  assert.match(service.codigoInterno,/^SRV-/);
  const manual=await criarItem({...context,dados:{nome:"Manual CI",tipo:"PRODUTO",codigoInterno:"MANUAL",precoVenda:10,produto:{marca:"Marca A"}}});
  assert.equal(manual.codigoInterno,"MANUAL");
  await assert.rejects(()=>criarItem({...context,dados:{nome:"Duplicado CI",tipo:"PRODUTO",codigoInterno:"MANUAL",precoVenda:10}}),/CODIGO_INTERNO_JA_EXISTE/);
  const updated=await atualizarItem({...context,id:manual.id,dados:{codigoInterno:null,nome:"Manual preservado"}});
  assert.equal(updated.codigoInterno,"MANUAL");
  await criarItem({...context,empresaId:other,dados:{nome:"Outra empresa",tipo:"PRODUTO",codigoInterno:"MANUAL",precoVenda:10,produto:{marca:"Marca B"}}});
  assert.deepEqual(await listarMarcas(context),["Marca A"]);
  assert.deepEqual(await listarMarcas({...context,empresaId:other}),["Marca B"]);
  const receipt={itemCatalogoId:product.id,quantidade:3,custoUnitario:10,numeroLote:"LOTE-CI",dataValidade:"2027-11-30"};
  await criarEntrada({...context,dados:{itens:[receipt]}});
  let [stored]=await listarProdutos({empresaId,itemCatalogoId:product.id});
  assert.equal(Number(stored.produto.estoque.quantidade),3);
  assert.equal(stored.produto.lotes[0].numeroLote,"LOTE-CI");
  assert.equal(stored.produto.lotes[0].dataValidade.toISOString().slice(0,10),"2027-11-30");
  assert.deepEqual(await listarProdutos({empresaId:other,itemCatalogoId:product.id}),[]);
  await assert.rejects(()=>criarEntrada({...context,dados:{itens:[{...receipt,numeroLote:""}]}}),/LOTE_OBRIGATORIO/);
  await assert.rejects(()=>criarEntrada({...context,dados:{itens:[{...receipt,dataValidade:""}]}}),/VALIDADE_OBRIGATORIA/);
  await assert.rejects(()=>criarEntrada({...context,dados:{itens:[{...receipt,dataValidade:"2028-01-01"}]}}),/LOTE_DATA_DIVERGENTE/);
  await assert.rejects(()=>criarEntrada({...context,empresaId:other,dados:{itens:[receipt]}}),/PRODUTO_NAO_ENCONTRADO/);
  [stored]=await listarProdutos({empresaId,itemCatalogoId:product.id});
  assert.equal(Number(stored.produto.estoque.quantidade),3);
  assert.equal(stored.produto.lotes[0].dataValidade.toISOString().slice(0,10),"2027-11-30");
 }finally{
  // Synthetic records are left only in this disposable CI database, destroyed
  // at the end of the job; no commercial database can pass the guard above.
  await prisma.$disconnect();
 }
});
