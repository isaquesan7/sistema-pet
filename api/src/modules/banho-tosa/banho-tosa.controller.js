import {
  agendamentoSchema,
  agendamentoAtualizarSchema,
  ordemDiretaSchema,
  checkinSchema,
  statusOrdemSchema,
  fichaSchema,
  anexoSchema,
  anexoUploadSchema,
} from "./banho-tosa.schema.js";
import * as service from "./banho-tosa.service.js";
import prisma from "../../config/prisma.js";
import {capacidadeSchema,lerCapacidade,candidatosCapacidade,salvarCapacidade} from "./capacidade-agenda.js";
import { registrarAuditoria } from "../../utils/auditoria.js";

function parse(schema, body, res) {
  const result = schema.safeParse(body);
  if (!result.success) {
    res.status(400).json({ success: false, message: "Dados inválidos.", errors: result.error.flatten().fieldErrors });
    return null;
  }
  return result.data;
}

function mapError(error, res, next) {
  if (error?.code === "P2028") return res.status(503).json({ success: false, message: "A operação demorou mais que o esperado. Tente novamente." });
  const mapa = {
    ESTOQUE_INSUFICIENTE:[409,"Estoque insuficiente para os insumos desta ordem. Confira os saldos e lotes."],
    INSUMO_PRODUTO_INVALIDO:[409,"Um insumo da composição está indisponível."],
    INSUMO_QUANTIDADE_INVALIDA:[400,"Quantidade incompatível com a unidade do insumo."],
    APLICACAO_SERVICO_EXIGE_CONSULTORIO:[409,"Registre a aplicação no consultório."],
    EXECUCAO_SERVICO_CONFLITO:[409,"Execução já registrada com outros dados."],
    COMANDA_VINCULO_SEM_ACESSO: [403, "Comanda indisponível para este tutor ou operador."],
    COMANDA_VINCULO_INDISPONIVEL: [409, "Selecione uma comanda aberta e sem histórico financeiro."],
    CLIENTE_NAO_ENCONTRADO: [404, "Cliente não encontrado."],
    PET_NAO_ENCONTRADO: [404, "Pet não encontrado ou não pertence ao tutor selecionado."],
    PROFISSIONAL_NAO_ENCONTRADO: [404, "Profissional não encontrado nesta empresa."],
    SERVICO_NAO_ENCONTRADO: [404, "Um ou mais serviços não pertencem ao CNPJ selecionado."],
    HORARIO_INDISPONIVEL: [409, "Não há profissional disponível nesse horário."],
    CAPACIDADE_NAO_CONFIGURADA:[409,"Configure equipe, serviços, banheiras e mesas antes de agendar."],
    CAPACIDADE_CONFIG_INVALIDA:[400,"Confira os profissionais ativos e serviços deste CNPJ."],
    CAPACIDADE_EQUIPE_INSUFICIENTE:[409,"Nenhum profissional ativo está habilitado para todos os serviços."],
    PROFISSIONAL_SEM_CAPACIDADE:[409,"Este profissional não está habilitado para os serviços selecionados."],
    SERVICO_SEM_CAPACIDADE:[409,"Configure os recursos necessários para este serviço."],
    CAPACIDADE_BANHEIRAS:[409,"Todas as banheiras estão ocupadas nesse horário."],
    CAPACIDADE_MESAS:[409,"Todas as mesas de tosa estão ocupadas nesse horário."],
    PET_HORARIO_OCUPADO:[409,"Este pet já possui agendamento nesse horário."],
    PERIODO_INVALIDO: [400, "Horário inicial/final inválido."],
    QUANTIDADE_SERVICO_INTEIRA:[400,"Serviços aceitam apenas quantidades inteiras, a partir de 1."],
    AGENDAMENTO_NAO_ENCONTRADO: [404, "Agendamento não encontrado."],
    CHECKIN_OBRIGATORIO: [409, "Realize o check-in do pet antes de avançar a ordem de serviço."],
    AGENDAMENTO_JA_CHECKIN: [409, "Este agendamento já possui check-in."],
    AGENDAMENTO_ENCERRADO: [409, "Este agendamento já está encerrado."],
    CANCELAMENTO_EXIGE_REEMBOLSO:[409,"Este agendamento possui pagamento confirmado ou em processamento. Resolva a situação financeira antes de cancelar."],
    ORDEM_NAO_ENCONTRADA: [404, "Ordem de serviço não encontrada."],
    TRANSICAO_STATUS_INVALIDA: [409, "Esta mudança de etapa não é permitida."],
    ORDEM_JA_FATURADA: [409, "A ordem possui item já faturado. Cancele/estorne a venda antes de cancelar a OS."],
    RESERVA_PACOTE_DIVERGENTE: [409, "Mantenha o crédito vinculado ao agendamento no check-in."],
    CREDITO_PACOTE_INVALIDO: [409, "O crédito selecionado não pode ser usado neste serviço."],
    PACOTE_FORA_VIGENCIA: [409, "O pacote selecionado está fora da vigência."],
    SALDO_PACOTE_INSUFICIENTE: [409, "O pacote não possui saldo suficiente."],
    STORAGE_NAO_CONFIGURADO: [503, "Armazenamento de arquivos não configurado."],
    ARQUIVO_BASE64_INVALIDO: [400, "Conteúdo do arquivo inválido."],
    ARQUIVO_VAZIO: [400, "Arquivo vazio."],
    ARQUIVO_MUITO_GRANDE: [413, "Arquivo maior que o limite permitido."],
    TIPO_ARQUIVO_NAO_PERMITIDO: [400, "Formato ou conteúdo de arquivo não permitido."],
    CHECKLIST_ENTRADA_INCOMPLETO: [400, "Responda todas as perguntas e descreva as respostas afirmativas do checklist."],
    ANEXO_NAO_ENCONTRADO: [404, "Anexo não encontrado."],
  };
  const item = mapa[error.message];
  if (item) return res.status(item[0]).json({ success: false, message: item[1] });
  if (String(error?.message || "").startsWith("STORAGE_")) return res.status(502).json({ success: false, message: "Falha ao acessar o armazenamento de arquivos." });
  next(error);
}

async function auditar(req, acao, entidade, entidadeId, dadosNovos = null) {
  await registrarAuditoria({
    organizacaoId: req.organizacao.id,
    empresaId: req.empresa.id,
    usuarioId: req.usuario.id,
    acao,
    entidade,
    entidadeId,
    dadosNovos,
    ip: req.ip,
  });
}

export async function resumo(req, res, next) {
  try { res.json({ success: true, dados: await service.resumo({ empresaId: req.empresa.id, data: req.query.data, inicio: req.query.inicio, fim: req.query.fim }) }); }
  catch (error) { next(error); }
}

export async function profissionais(req, res, next) {
  try { res.json({ success: true, dados: await service.listarProfissionais({ organizacaoId: req.organizacao.id, empresaId: req.empresa.id }) }); }
  catch (error) { next(error); }
}

export async function agenda(req, res, next) {
  try {
    const dados = await service.listarAgendamentos({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, data: req.query.data, inicio: req.query.inicio, fim: req.query.fim, status: req.query.status, profissionalId: req.query.profissionalId });
    res.json({ success: true, dados });
  } catch (error) { next(error); }
}

export async function criarAgendamento(req, res, next) {
  try {
    const dados = parse(agendamentoSchema, req.body, res); if (!dados) return;
    const agendamento = await service.criarAgendamento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, dados });
    await auditar(req, "CRIAR_AGENDAMENTO_BANHO_TOSA", "AgendamentoBanhoTosa", agendamento.id, dados);
    res.status(201).json({ success: true, agendamento });
  } catch (error) { mapError(error, res, next); }
}

export async function atualizarAgendamento(req, res, next) {
  try {
    const dados = parse(agendamentoAtualizarSchema, req.body, res); if (!dados) return;
    const agendamento = await service.atualizarAgendamento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, id: req.params.id, dados });
    await auditar(req, dados.status==="CANCELADO"?"CANCELAR_AGENDAMENTO_BANHO_TOSA":dados.status==="FALTOU"?"REGISTRAR_FALTA_BANHO_TOSA":"ATUALIZAR_AGENDAMENTO_BANHO_TOSA", "AgendamentoBanhoTosa", agendamento.id, dados);
    res.json({ success: true, agendamento });
  } catch (error) { mapError(error, res, next); }
}

export async function checkin(req, res, next) {
  try {
    const dados = parse(checkinSchema, req.body, res); if (!dados) return;
    const ordem = await service.checkinAgendamento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, id: req.params.id, dados });
    await auditar(req, "CHECKIN_BANHO_TOSA", "OrdemServicoBanhoTosa", ordem.id, { agendamentoId: req.params.id });
    res.status(201).json({ success: true, ordem });
  } catch (error) { mapError(error, res, next); }
}

export async function criarOrdem(req, res, next) {
  try {
    const dados = parse(ordemDiretaSchema, req.body, res); if (!dados) return;
    const ordem = await service.criarOrdemDireta({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, dados });
    const {checklist,...dadosAuditaveis}=dados;
    await auditar(req, "CRIAR_OS_BANHO_TOSA", "OrdemServicoBanhoTosa", ordem.id, {...dadosAuditaveis,checklistRegistrado:true});
    res.status(201).json({ success: true, ordem });
  } catch (error) { mapError(error, res, next); }
}

export async function ordens(req, res, next) {
  try { res.json({ success: true, dados: await service.listarOrdens({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, data: req.query.data, inicio: req.query.inicio, fim: req.query.fim, status: req.query.status }) }); }
  catch (error) { next(error); }
}

export async function buscarOrdem(req, res, next) {
  try { res.json({ success: true, ordem: await service.buscarOrdem({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, id: req.params.id }) }); }
  catch (error) { mapError(error, res, next); }
}

export async function statusOrdem(req, res, next) {
  try {
    const dados = parse(statusOrdemSchema, req.body, res); if (!dados) return;
    const ordem = await service.atualizarStatusOrdem({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId:req.usuario.id, id: req.params.id, dados });
    await auditar(req, dados.status==="CANCELADO"?"CANCELAR_OS_BANHO_TOSA":"ALTERAR_STATUS_OS_BANHO_TOSA", "OrdemServicoBanhoTosa", ordem.id, dados);
    res.json({ success: true, ordem });
  } catch (error) { mapError(error, res, next); }
}

export async function creditos(req, res, next) {
  try {
    res.json({ success: true, dados: await service.listarCreditos({ organizacaoId: req.organizacao.id, empresaId: req.empresa.id, clienteId: req.query.clienteId, petId: req.query.petId, referencia:req.query.referencia }) });
  } catch (error) { mapError(error,res,next); }
}

export async function buscarFicha(req, res, next) {
  try { res.json({ success: true, ficha: await service.buscarFicha({ organizacaoId: req.organizacao.id, petId: req.params.petId }) }); }
  catch (error) { mapError(error, res, next); }
}

export async function salvarFicha(req, res, next) {
  try {
    const dados = parse(fichaSchema, req.body, res); if (!dados) return;
    const ficha = await service.salvarFicha({ organizacaoId: req.organizacao.id, petId: req.params.petId, dados });
    await auditar(req, "ATUALIZAR_FICHA_BANHO_TOSA", "FichaBanhoTosaPet", ficha.id, dados);
    res.json({ success: true, ficha });
  } catch (error) { mapError(error, res, next); }
}

export async function adicionarAnexo(req, res, next) {
  try {
    const dados = parse(anexoSchema, req.body, res); if (!dados) return;
    const anexo = await service.adicionarAnexo({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, ordemId: req.params.id, dados });
    res.status(201).json({ success: true, anexo });
  } catch (error) { mapError(error, res, next); }
}

export async function uploadAnexo(req, res, next) {
  try {
    const dados = parse(anexoUploadSchema, req.body, res); if (!dados) return;
    const anexo = await service.uploadAnexo({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id,
      usuarioId: req.usuario.id, ordemId: req.params.id, dados });
    await auditar(req, "ANEXAR_ARQUIVO_BANHO_TOSA", "AnexoBanhoTosa", anexo.id,
      { ordemId: req.params.id, tipo: dados.tipo, nomeOriginal: dados.nomeOriginal });
    res.status(201).json({ success: true, anexo });
  } catch (error) { mapError(error, res, next); }
}

export async function urlAnexo(req, res, next) {
  try {
    const url = await service.urlAnexo({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id,
      ordemId: req.params.id, anexoId: req.params.anexoId });
    res.set("Cache-Control", "no-store").json({ success: true, url, expiraEmSegundos: 300 });
  } catch (error) { mapError(error, res, next); }
}

export async function removerAnexo(req, res, next) {
  try {
    await service.removerAnexo({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, ordemId: req.params.id, anexoId: req.params.anexoId });
    res.json({ success: true });
  } catch (error) { mapError(error, res, next); }
}

export async function resumoPet(req,res,next){
 try{return res.json({success:true,dados:await service.resumoPet({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,petId:req.params.petId})});}
 catch(error){mapError(error,res,next);}
}

export async function capacidade(req,res,next){try{const scope={organizacaoId:req.organizacao.id,empresaId:req.empresa.id};const [config,candidatos]=await Promise.all([lerCapacidade(prisma,scope),candidatosCapacidade(prisma,scope)]);return res.json({success:true,dados:{config,...candidatos}});}catch(error){mapError(error,res,next);}}
export async function atualizarCapacidade(req,res,next){try{const dados=parse(capacidadeSchema,req.body,res);if(!dados)return;const config=await prisma.$transaction(tx=>salvarCapacidade(tx,{organizacaoId:req.organizacao.id,empresaId:req.empresa.id,dados}));await auditar(req,"CONFIGURAR_CAPACIDADE_BANHO_TOSA","Empresa",req.empresa.id,dados);return res.json({success:true,dados:config});}catch(error){mapError(error,res,next);}}



export async function historicoChecklists(req,res,next){
 try{
  const pagina=Number(req.query.pagina||1);
  if(!Number.isSafeInteger(pagina)||pagina<1||pagina>100000)return res.status(400).json({success:false,message:"Página inválida."});
  return res.json({success:true,...await service.historicoChecklists({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,petId:req.params.petId,pagina})});
 }catch(error){mapError(error,res,next);}
}
