import {
  abrirCaixaSchema,
  caixaSchema,
  cancelarVendaSchema,
  cancelarComandaSemPagamentoSchema,
  comandaItemSchema,
  comandaSchema,
  atribuirClienteComandaSchema,
  fecharCaixaSchema,
  fecharComandaSchema,
  movimentacaoCaixaSchema,
  receberPacoteSchema,
  vendaSchema,
} from "./pdv.schema.js";
import * as service from "./pdv.service.js";
import {cancelarComandaComumSemPagamento} from "./pdv-unificado.service.js";
import prisma from "../../config/prisma.js";
import {listarComandasVinculaveis} from "./pdv-comanda-vinculo-servico.js";

function parse(schema, body, res) {
  const result = schema.safeParse(body);
  if (!result.success) {
    res.status(400).json({
      success: false,
      message: "Dados inválidos.",
      errors: result.error.flatten().fieldErrors,
    });
    return null;
  }
  return result.data;
}

function mapError(error, res, next) {
  const messages = {
    PRODUTO_SOMENTE_INSUMO:[409,"Este produto é de uso interno e não pode ser vendido separadamente."],
    APLICACAO_SERVICO_EXIGE_CONSULTORIO:[409,"Registre a aplicação no Consultório, vinculada à comanda, antes de receber."],
    APLICACAO_QUANTIDADE_UNITARIA:[400,"Lance uma aplicação por vez para o pet."],
    APLICACAO_PENDENTE_JA_LANCADA:[409,"Já existe uma aplicação pendente deste serviço para este pet nesta comanda."],
    EXECUCAO_SERVICO_OBRIGATORIA:[409,"Confirme a execução do serviço antes de finalizar a venda avulsa."],
    EXECUCAO_SERVICO_ORIGEM_OPERACIONAL:[409,"Confirme a execução no módulo de origem do serviço."],
    EXECUCAO_SERVICO_JA_REGISTRADA:[409,"Serviço executado. O consumo permanece registrado; utilize o fluxo de cancelamento/estorno."],
    EXECUCAO_SERVICO_SEM_INSUMOS:[409,"O serviço não possui insumos cadastrados."],
    EXECUCAO_SERVICO_CONFLITO:[409,"Execução já registrada com outros dados."],
    INSUMO_PRODUTO_INVALIDO:[409,"Há um insumo indisponível na composição."],
    INSUMO_QUANTIDADE_INVALIDA:[400,"Quantidade incompatível com a unidade do insumo."],
    CLIENTE_OBRIGATORIO: [400, "Selecione um cliente."],
    CLIENTE_OBRIGATORIO_CREDITO: [400, "Para vender no fiado, selecione o cliente responsável pela conta."],
    CLIENTE_NAO_ENCONTRADO: [404, "Cliente não encontrado nesta organização."],
    PET_NAO_ENCONTRADO: [404, "Pet não encontrado ou não pertence ao cliente selecionado."],
    PET_OBRIGATORIO_SERVICO: [400, "Para lançar um serviço, selecione o tutor e o pet."],
    CLIENTE_OBRIGATORIO_SERVICO: [400, "Para lançar um serviço, selecione o tutor e o pet."],
    QUANTIDADE_SERVICO_INTEIRA: [400, "Serviços aceitam apenas quantidades inteiras, a partir de 1."],
    ITEM_NAO_ENCONTRADO: [404, "Um dos produtos/serviços não foi encontrado nesta empresa."],
    VALORES_INVALIDOS: [400, "Quantidade ou valores inválidos."],
    DESCONTO_INVALIDO: [400, "O desconto informado é inválido."],
    PAGAMENTO_DIVERGENTE: [400, "A soma dos pagamentos deve ser igual ao total da venda."],
    CAIXA_NAO_ABERTO: [409, "Abra um caixa antes de finalizar a operação."],
    CAIXA_NAO_ENCONTRADO: [404, "Caixa não encontrado nesta empresa."],
    CAIXA_JA_ABERTO: [409, "Este caixa já possui uma sessão aberta."],
    CAIXA_JA_EXISTE: [409, "Já existe um caixa com este nome nesta empresa."],
    VENDA_NAO_ENCONTRADA: [404, "Venda não encontrada."],
    VENDA_NAO_CANCELAVEL: [409, "Esta venda não pode mais ser cancelada."],
    VENDA_UNIFICADA_EXIGE_ESTORNO_INTEGRAL: [409, "Venda de comanda multiempresa: o cancelamento individual está bloqueado. Solicite o estorno integral e auditado do fechamento unificado."],
    VENDA_POSSUI_RECEBIMENTO_FIADO: [409, "Esta venda possui recebimento de fiado já registrado. Regularize o recebimento no Financeiro antes de cancelar."],
    VENDA_POSSUI_DOCUMENTO_FISCAL: [409, "Esta venda possui documento fiscal autorizado, reservado ou em processamento. Confira a situação no módulo Fiscal antes de estornar a venda."],
    COMANDA_NAO_ENCONTRADA: [404, "Comanda não encontrada."],
    COMANDA_FECHADA: [409, "Esta comanda está fechada ou cancelada."],
    RASCUNHO_NAO_ENCONTRADO:[404,"Comanda não encontrada."],
    RASCUNHO_DESATUALIZADO:[409,"A comanda mudou. Atualize antes de cancelar."],
    RASCUNHO_BLOQUEADO:[409,"A comanda não está aberta."],
    CANCELAMENTO_SEM_PERMISSAO:[403,"O cancelamento exige acesso e permissão em todas as empresas participantes."],
    CANCELAMENTO_COMANDA_INVALIDO:[400,"Informe o motivo e confirme que nenhum pagamento foi recebido."],
    CANCELAMENTO_COMANDA_COM_RECEBIMENTO:[409,"Existe venda ou recebimento vinculado. Solicite revisão."],
    CANCELAMENTO_COMANDA_EXECUTADA:[409,"Há execução de serviço registrada. Confira o consumo e os registros antes de cancelar."],
    CANCELAMENTO_COMANDA_VINCULADA:[409,"Comanda vinculada a atendimento, ordem de serviço ou orçamento. Cancele o atendimento pelo módulo de origem."],
    COMANDA_TUTOR_IMUTAVEL: [409, "O tutor desta comanda já foi definido. Não é possível trocá-lo por esse fluxo."],
    COMANDA_RASCUNHO_UNIFICADO: [409, "Rascunho multiempresa: o fechamento só estará disponível após homologação."],
    ITEM_COMANDA_NAO_ENCONTRADO: [404, "Item ativo da comanda não encontrado."],
    EMPRESA_SEM_ACESSO: [403, "Você não tem permissão no CNPJ deste item."],
    PDV_UNIFICADO_DESATIVADO: [403, "Ative o PDV unificado da organização para gerenciar itens de outros CNPJs."],
    COMANDA_AGUARDA_CHECKIN: [409, "Confirme a entrada do pet no Banho e Tosa antes de fechar a comanda."],
    COMANDA_SEM_ITENS_EMPRESA: [409, "A comanda não possui itens pendentes do CNPJ selecionado."],
    COMANDA_EXIGE_FECHAMENTO_UNIFICADO: [409, "Esta comanda possui itens de mais de um CNPJ. Para evitar fechamento parcial, use Revisar e finalizar comanda inteira."],
    CHECKOUT_MANUAL_DESATIVADO: [403, "Fechamento conjunto ainda não está habilitado para esta organização e empresa."],
    COMANDA_COM_HISTORICO_FINANCEIRO: [409, "Esta comanda já possui fechamento ou venda e não pode ser convertida automaticamente."],
    COMANDA_CONVERSAO_INVALIDA: [409, "A comanda não possui itens pendentes aptos a converter."],
    COMANDA_REVISAR_VALORES: [409, "Os preços mudaram ou há divergência: revise os itens antes do fechamento conjunto."],
    PACOTE_NAO_ENCONTRADO_PDV: [404, "Pacote pendente de recebimento não encontrado neste CNPJ."],
  };

  if (error.message === "ESTOQUE_INSUFICIENTE") {
    return res.status(409).json({
      success: false,
      message: `Estoque insuficiente para ${error.itemNome || "um dos produtos"}.`,
    });
  }

  if (error.message === "ESTOQUE_LOTE_INSUFICIENTE") {
    return res.status(409).json({
      success: false,
      message: `Saldo por lote insuficiente para ${error.itemNome || "um dos produtos"}. Registre a entrada/lote no Estoque.`,
    });
  }

  if(error.code==="P2034")return res.status(409).json({success:false,message:"Conflito simultâneo. Atualize a comanda."});
  const mapped = messages[error.message];
  if (mapped) return res.status(mapped[0]).json({ success: false, message: mapped[1] });
  next(error);
}

function podeAplicarDesconto(req, dados) {
  const descontoItens = (dados.itens || []).some((item) => Number(item.desconto || 0) > 0);
  const descontoVenda = Number(dados.desconto || 0) > 0;
  return !(descontoItens || descontoVenda) || req.permissoes?.includes("pdv.aplicar_desconto");
}

export async function resumo(req, res, next) {
  try {
    return res.json({ success: true, resumo: await service.resumo(req.empresa.id) });
  } catch (error) { next(error); }
}

export async function listarCaixas(req, res, next) {
  try {
    return res.json({ success: true, dados: await service.listarCaixas(req.empresa.id) });
  } catch (error) { next(error); }
}

export async function criarCaixa(req, res, next) {
  try {
    const dados = parse(caixaSchema, req.body, res); if (!dados) return;
    const caixa = await service.criarCaixa(req.empresa.id, dados);
    return res.status(201).json({ success: true, caixa });
  } catch (error) { mapError(error, res, next); }
}

export async function sessaoAberta(req, res, next) {
  try {
    return res.json({ success: true, sessao: await service.obterSessaoAberta(req.empresa.id) });
  } catch (error) { next(error); }
}

export async function abrirCaixa(req, res, next) {
  try {
    const dados = parse(abrirCaixaSchema, req.body, res); if (!dados) return;
    const sessao = await service.abrirCaixa({
      empresaId: req.empresa.id,
      usuarioId: req.usuario.id,
      caixaId: req.params.id,
      dados,
    });
    return res.status(201).json({ success: true, sessao });
  } catch (error) { mapError(error, res, next); }
}

export async function movimentarCaixa(req, res, next) {
  try {
    const dados = parse(movimentacaoCaixaSchema, req.body, res); if (!dados) return;
    const movimentacao = await service.movimentarCaixa({
      empresaId: req.empresa.id,
      usuarioId: req.usuario.id,
      sessaoId: req.params.id,
      dados,
    });
    return res.status(201).json({ success: true, movimentacao });
  } catch (error) { mapError(error, res, next); }
}

export async function fecharCaixa(req, res, next) {
  try {
    const dados = parse(fecharCaixaSchema, req.body, res); if (!dados) return;
    const sessao = await service.fecharCaixa({
      empresaId: req.empresa.id,
      usuarioId: req.usuario.id,
      sessaoId: req.params.id,
      dados,
    });
    return res.json({ success: true, sessao });
  } catch (error) { mapError(error, res, next); }
}

export async function listarItens(req, res, next) {
  try {
    const dados = await service.listarItensPdv({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      busca: req.query.busca?.trim(),
    });
    return res.json({ success: true, dados });
  } catch (error) { next(error); }
}

export async function criarVenda(req, res, next) {
  try {
    const dados = parse(vendaSchema, req.body, res); if (!dados) return;
    if (!podeAplicarDesconto(req, dados)) {
      return res.status(403).json({ success: false, message: "Você não possui permissão para aplicar descontos." });
    }
    const venda = await service.criarVenda({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      dados,
    });
    return res.status(201).json({ success: true, venda });
  } catch (error) { mapError(error, res, next); }
}

export async function listarVendas(req, res, next) {
  try {
    const dados = await service.listarVendas({
      empresaId: req.empresa.id,
      busca: req.query.busca?.trim(),
      limite: req.query.limite,
    });
    return res.json({ success: true, dados });
  } catch (error) { next(error); }
}

export async function buscarVenda(req, res, next) {
  try {
    return res.json({ success: true, venda: await service.buscarVenda({ empresaId: req.empresa.id, id: req.params.id }) });
  } catch (error) { mapError(error, res, next); }
}

export async function cancelarVenda(req, res, next) {
  try {
    const dados = parse(cancelarVendaSchema, req.body, res); if (!dados) return;
    const venda = await service.cancelarVenda({
      empresaId: req.empresa.id,
      usuarioId: req.usuario.id,
      id: req.params.id,
      motivo: dados.motivo,
    });
    return res.json({ success: true, venda });
  } catch (error) { mapError(error, res, next); }
}

export async function listarOrcamentosPdv(req,res,next){
 try{
  const dados=await service.listarOrcamentosPdv({organizacaoId:req.organizacao.id,empresaId:req.empresa.id});
  return res.json({success:true,dados});
 }catch(error){next(error);}
}

// Central compartilhada: lista somente dados de CNPJs efetivamente autorizados
// para o usuario, enquanto fechamento/caixa permanecem isolados por empresa.
export async function listarCatalogoCentral(req,res,next){
 try{
  if(req.organizacao?.configuracao?.pdvUnificadoHabilitado!==true)
   return res.status(403).json({success:false,message:"PDV unificado não habilitado nesta organização."});
  const dados=await service.listarCatalogoCentral({
   organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,empresaId:req.empresa.id,
   busca:String(req.query.busca||"").trim().slice(0,100)
  });
  return res.set("Cache-Control","no-store").json({success:true,dados});
 }catch(error){mapError(error,res,next);}
}
export async function listarComandasCentral(req,res,next){
 try{
  const dados=await service.listarComandasCentral({organizacaoId:req.organizacao.id,usuarioId:req.usuario.id});
  return res.json({success:true,dados});
 }catch(error){next(error);}
}
export async function buscarComandaCentral(req,res,next){
 try{
  const comanda=await service.buscarComandaCentral({organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,id:req.params.id});
  return res.json({success:true,comanda});
 }catch(error){mapError(error,res,next);}
}

export async function listarComandas(req, res, next) {
  try {
    const dados = await service.listarComandas({
      organizacaoId: req.organizacao.id,
      empresaId: req.empresa.id,
      busca: req.query.busca?.trim(),
      status: req.query.status || undefined,
    });
    return res.json({ success: true, dados });
  } catch (error) { next(error); }
}

export async function criarComanda(req, res, next) {
  try {
    const dados = parse(comandaSchema, req.body, res); if (!dados) return;
    const comanda = await service.criarComanda({ organizacaoId: req.organizacao.id, empresaId: req.empresa.id, dados });
    return res.status(201).json({ success: true, comanda });
  } catch (error) { mapError(error, res, next); }
}

export async function buscarComanda(req, res, next) {
  try {
    return res.json({ success: true, comanda: await service.buscarComanda({ organizacaoId: req.organizacao.id, empresaId: req.empresa.id, id: req.params.id }) });
  } catch (error) { mapError(error, res, next); }
}

export async function atribuirTutorComanda(req,res,next){
 try{
  const dados=parse(atribuirClienteComandaSchema,req.body,res);if(!dados)return;
  const comanda=await service.atribuirTutorComanda({organizacaoId:req.organizacao.id,empresaId:req.empresa.id,id:req.params.id,clienteId:dados.clienteId});
  return res.json({success:true,comanda});
 }catch(error){mapError(error,res,next);}
}

export async function converterComandaParaUnificada(req,res,next){
 try{
  const dados=await service.converterComandaParaUnificada({
   organizacao:req.organizacao,organizacaoId:req.organizacao.id,
   empresaId:req.empresa.id,usuarioId:req.usuario.id,id:req.params.id
  });
  return res.json({success:true,dados});
 }catch(error){mapError(error,res,next);}
}

export async function adicionarItemComanda(req, res, next) {
  try {
    const dados = parse(comandaItemSchema, req.body, res); if (!dados) return;
    if (!podeAplicarDesconto(req, { itens: [dados] })) {
      return res.status(403).json({ success: false, message: "Você não possui permissão para aplicar descontos." });
    }
    const item = await service.adicionarItemComanda({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      pdvUnificadoHabilitado: req.organizacao.configuracao?.pdvUnificadoHabilitado === true,
      comandaId: req.params.id,
      dados,
    });
    return res.status(201).json({ success: true, item });
  } catch (error) { mapError(error, res, next); }
}

export async function confirmarExecucaoComanda(req,res,next){
 try{
  if(req.body?.confirmado!==true)return res.status(400).json({success:false,message:"Confirme que o serviço foi executado e que os materiais foram consumidos."});
  const dados=await service.confirmarExecucaoComanda({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,pdvUnificadoHabilitado:req.organizacao.configuracao?.pdvUnificadoHabilitado===true,comandaId:req.params.id,itemId:req.params.itemId});
  res.json({success:true,dados});
 }catch(error){mapError(error,res,next);}
}

export async function cancelarItemComanda(req, res, next) {
  try {
    const item = await service.cancelarItemComanda({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      pdvUnificadoHabilitado: req.organizacao.configuracao?.pdvUnificadoHabilitado === true,
      comandaId: req.params.id,
      itemId: req.params.itemId,
    });
    return res.json({ success: true, item });
  } catch (error) { mapError(error, res, next); }
}

export async function fecharComanda(req, res, next) {
  try {
    const dados = parse(fecharComandaSchema, req.body, res); if (!dados) return;
    if (!podeAplicarDesconto(req, dados)) {
      return res.status(403).json({ success: false, message: "Você não possui permissão para aplicar descontos." });
    }
    const venda = await service.fecharComandaEmpresa({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      comandaId: req.params.id,
      dados,
    });
    return res.status(201).json({ success: true, venda });
  } catch (error) { mapError(error, res, next); }
}


export async function listarPacotesPendentes(req, res, next) {
  try {
    const dados = await service.listarPacotesPendentes({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
    });
    return res.json({ success: true, dados });
  } catch (error) { next(error); }
}

export async function receberPacote(req, res, next) {
  try {
    const dados = parse(receberPacoteSchema, req.body, res); if (!dados) return;
    const venda = await service.receberPacote({
      empresaId: req.empresa.id,
      organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id,
      pacoteId: req.params.id,
      dados,
    });
    return res.status(201).json({ success: true, venda });
  } catch (error) { mapError(error, res, next); }
}

export async function cancelarComandaAberta(req,res,next){
 try{
  const dados=parse(cancelarComandaSemPagamentoSchema,req.body,res);if(!dados)return;
  const result=await cancelarComandaComumSemPagamento({organizacaoId:req.organizacao.id,empresaId:req.empresa.id,usuarioId:req.usuario.id,id:req.params.id,...dados});
  return res.set("Cache-Control","no-store").json({success:true,dados:result});
 }catch(error){mapError(error,res,next);}
}

export async function listarComandasParaServico(req,res,next){try{
 const clienteId=req.query.clienteId;
 if(typeof clienteId!=="string"||!clienteId.trim()||clienteId.length>100)return res.status(400).json({success:false,message:"Selecione um tutor válido."});
 const dados=await listarComandasVinculaveis(prisma,{organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,empresaId:req.empresa.id,clienteId});
 return res.set("Cache-Control","no-store").json({success:true,dados});
}catch(error){mapError(error,res,next);}}


