import {
  categoriaSchema,
  categoriaAtualizarSchema,
  itemSchema,
  itemAtualizarSchema,
  calculoPrecoSchema,
} from "./catalogo.schema.js";
import * as service from "./catalogo.service.js";

function erro(error, res, next) {
  const mapa = {
    CATEGORIA_NAO_ENCONTRADA: [404, "Categoria não encontrada."],
    CATEGORIA_TIPO_INCOMPATIVEL: [400, "A categoria não pertence ao tipo do item."],
    CATEGORIA_PAI_INVALIDA: [400, "Categoria pai inválida."],
    CATEGORIA_JA_EXISTE: [409, "Já existe uma categoria com este nome e tipo."],
    CATEGORIA_TIPO_EM_USO: [409, "Não é possível alterar o tipo de uma categoria que possui itens ou subcategorias vinculados."],
    ITEM_NAO_ENCONTRADO: [404, "Produto/serviço não encontrado."],
    CODIGO_INTERNO_JA_EXISTE: [409, "Já existe um item com este código interno nesta empresa."],
    CODIGO_BARRAS_JA_EXISTE: [409, "Já existe um item com este código de barras nesta empresa."],
    INSUMO_PRODUTO_INVALIDO: [400,"Selecione produtos ativos com controle de estoque do mesmo CNPJ."],
    INSUMO_QUANTIDADE_INVALIDA: [400,"Quantidade incompatível com a unidade do insumo."],
    INSUMO_DUPLICADO: [400,"Não repita produtos nem marque mais de uma aplicação principal."],
    INSUMO_APLICACAO_INVALIDA: [400,"O produto principal deve ser uma vacina ou vermífugo; não combine aplicações distintas."],
    INSUMO_APLICACAO_JA_VINCULADA: [409,"Este produto já possui um serviço de aplicação vinculado."],
    INSUMO_SEM_PRECO_VENDA: [400,"Insumos são de uso interno e não podem ter preço de venda ou markup. Defina o preço no serviço."],
    INSUMO_ESTOQUE_OBRIGATORIO: [400,"Um produto de uso interno precisa controlar estoque."],
    INSUMO_PRODUTO_EM_USO: [409,"Remova o produto das composições antes de alterar sua categoria, unidade, disponibilidade ou controle de estoque."],
    CUSTO_INVALIDO: [400, "Custo inválido."],
    PRECO_INVALIDO: [400, "Preço inválido."],
    PRECO_OU_MARKUP_OBRIGATORIO: [400, "Informe preço de venda ou markup."],
    UNIDADE_ESTOQUE_EM_USO: [409, "Este produto possui saldo, movimentações ou histórico comercial. Para mudar a unidade, crie outro cadastro e transfira o estoque com conferência."],
    UNIDADE_ESTOQUE_DESATUALIZADA: [409, "A unidade deste produto foi alterada por outro usuário. Recarregue o cadastro."],
  };
  // The unique constraints also protect concurrent manual/generated codes.
  if(error.code==="P2002"){
    const target=String(error.meta?.target||"");
    if(target.includes("codigoInterno"))return res.status(409).json({success:false,message:mapa.CODIGO_INTERNO_JA_EXISTE[1]});
    if(target.includes("codigoBarras"))return res.status(409).json({success:false,message:mapa.CODIGO_BARRAS_JA_EXISTE[1]});
  }
  const resposta = mapa[error.message];
  if (resposta) return res.status(resposta[0]).json({ success: false, message: resposta[1] });
  next(error);
}

function parse(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Dados inválidos.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return null;
  }
  return parsed.data;
}

export async function calcular(req, res, next) {
  try {
    const dados = parse(calculoPrecoSchema, req.body, res);
    if (!dados) return;
    return res.json({ success: true, precificacao: service.calcularPrecificacao(dados) });
  } catch (error) {
    erro(error, res, next);
  }
}

export async function listarCategorias(req, res, next) {
  try {
    const dados = await service.listarCategorias(req.organizacao.id, req.query.tipo);
    return res.json({ success: true, dados });
  } catch (error) {
    next(error);
  }
}

export async function criarCategoria(req, res, next) {
  try {
    const dados = parse(categoriaSchema, req.body, res);
    if (!dados) return;
    const categoria = await service.criarCategoria(req.organizacao.id, dados);
    return res.status(201).json({ success: true, categoria });
  } catch (error) {
    erro(error, res, next);
  }
}

export async function atualizarCategoria(req, res, next) {
  try {
    const dados = parse(categoriaAtualizarSchema, req.body, res);
    if (!dados) return;
    const categoria = await service.atualizarCategoria(req.organizacao.id, req.params.id, dados);
    return res.json({ success: true, categoria });
  } catch (error) {
    erro(error, res, next);
  }
}

export async function listarMarcas(req,res,next){
  try{
    const dados=await service.listarMarcas({empresaId:req.empresa.id,organizacaoId:req.organizacao.id});
    return res.json({success:true,dados});
  }catch(error){next(error);}
}

export async function listarItens(req, res, next) {
  try {
    const ativo = req.query.ativo === undefined ? undefined : req.query.ativo === "true";
    const dados = await service.listarItens({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      tipo: req.query.tipo,
      busca: req.query.busca?.trim(),
      ativo,
    });
    return res.json({ success: true, dados });
  } catch (error) {
    next(error);
  }
}

export async function buscarItem(req, res, next) {
  try {
    const item = await service.buscarItem({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      id: req.params.id,
    });
    return res.json({ success: true, item });
  } catch (error) {
    erro(error, res, next);
  }
}

export async function criarItem(req, res, next) {
  try {
    const dados = parse(itemSchema, req.body, res);
    if (!dados) return;
    const item = await service.criarItem({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      dados,
    });
    return res.status(201).json({ success: true, item });
  } catch (error) {
    erro(error, res, next);
  }
}

export async function atualizarItem(req, res, next) {
  try {
    const dados = parse(itemAtualizarSchema, req.body, res);
    if (!dados) return;
    const item = await service.atualizarItem({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      id: req.params.id,
      dados,
    });
    return res.json({ success: true, item });
  } catch (error) {
    erro(error, res, next);
  }
}
