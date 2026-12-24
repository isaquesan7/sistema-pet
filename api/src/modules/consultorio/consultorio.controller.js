import {
  atendimentoSchema,agendaCreateSchema,agendaMoveSchema,agendaConfirmSchema,agendaConfigSchema,agendaBlockSchema,
  retornoSchema,cancelarAtendimentoSchema,
  anexoClinicoSchema,
  atendimentoAtualizarSchema,
  prescricaoSchema,
  vacinaSchema,
  agendarAplicacaoSchema,
  vermifugacaoSchema,
  exameSchema,
  exameAtualizarSchema,
  procedimentoSchema,
  documentoSchema,
} from "./consultorio.schema.js";
import * as service from "./consultorio.service.js";
import * as issuance from "./clinical-issuance.service.js";
import {emitirReceitaSchema,emitirDocumentoSchema,tipoDocumentoSchema,configurarEstabelecimentoClinicoSchema,configurarCrmvProfissionalSchema} from "./clinical-issuance.schema.js";
import * as attachments from "./clinical-attachments.js";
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
  // P2028 = transação interativa expirada/encerrada. Em desenvolvimento remoto
  // isso pode acontecer quando a latência com o Railway é alta.
  if (error?.code === "P2028") {
    return res.status(503).json({
      success: false,
      message: "A operação demorou mais que o esperado. Tente novamente.",
    });
  }

  const mapa = {
    EMISSAO_IDENTIFICACAO_INCOMPLETA:[400,"Confira os dados do tutor e paciente. CRMV, registro do estabelecimento e contato profissional devem ser cadastrados em Configurações → Identificação clínica."],
    EMISSAO_CONTEXTO_ALTERADO:[409,"Os dados do atendimento foram alterados. Atualize a identificação e confira novamente a prévia."],
    EMISSAO_CHAVE_CONFLITO:[409,"Esta chave já foi usada em outra emissão. Não tente sobrescrever o documento."],
    EMISSAO_CONTEUDO_INVALIDO:[400,"Preencha o título e conteúdo do documento."],
    EMISSAO_PROFISSIONAL_INVALIDO:[403,"Profissional indisponível."],
    EMISSAO_FARMACIA_INVALIDA:[400,"Selecione Farmácia humana, Farmácia veterinária ou Fórmula manipulada."],
    EMISSAO_MODALIDADE_INVALIDA:[400,"Somente receituário simples disponível."],
    TIPO_DOCUMENTO_INVALIDO:[400,"Tipo de documento inválido ou indisponível neste CNPJ."],
    COMANDA_VINCULO_SEM_ACESSO: [403, "Comanda indisponível para este tutor ou operador."],
    COMANDA_VINCULO_INDISPONIVEL: [409, "Selecione uma comanda aberta e sem histórico financeiro."],
    ATENDIMENTO_NAO_ENCONTRADO: [404, "Atendimento clínico não encontrado."],
    CLIENTE_NAO_ENCONTRADO: [404, "Cliente não encontrado nesta organização."],
    PET_NAO_ENCONTRADO: [404, "Pet não encontrado ou não pertence ao tutor selecionado."],
    ITEM_NAO_ENCONTRADO: [404, "Produto/serviço não encontrado nesta empresa."],
    ITEM_DEVE_SER_PRODUTO: [400, "Selecione um produto do catálogo para esta operação."],
    ITEM_DEVE_SER_SERVICO: [400, "Selecione um serviço do catálogo para esta operação."],
    ITEM_ESTOQUE_OBRIGATORIO: [400, "Selecione um produto do catálogo para consumir estoque."],
    ITEM_NAO_CONTROLA_ESTOQUE: [409, "O item selecionado não possui controle de estoque."],
    APLICACAO_SERVICO_EXIGE_CONSULTORIO: [409,"Registre este serviço na seção Vacinas ou Vermífugos."],
    APLICACAO_PRODUTO_BAIXA_PDV: [400,"Produto de revenda: registre a aplicação sem baixa. A venda e a baixa comercial são feitas no PDV."],
    APLICACAO_PENDENCIA_INVALIDA: [409,"O lançamento pendente não está mais disponível para este pet, serviço ou comanda. Atualize a lista."],
    APLICACAO_PENDENCIA_OUTRA_COMANDA: [409,"Há uma aplicação pendente em outra comanda deste pet. Cancele o lançamento pendente ou transfira-o para a comanda do atendimento antes de aplicar."],
    APLICACAO_PENDENCIA_ESCOLHER: [409,"Existe uma aplicação pendente no PDV para este pet. Selecione o lançamento para evitar duplicidade."],
    INSUMO_APLICACAO_SEM_SERVICO: [409,"Vincule um serviço de aplicação ativo a este produto no catálogo."],
    INSUMO_APLICACAO_CONSUMO_OBRIGATORIO: [400,"Confirme a baixa dos insumos para esta aplicação."],
    INSUMO_APLICACAO_QUANTIDADE: [409,"A quantidade da aplicação precisa corresponder à composição cadastrada."],
    INSUMO_QUANTIDADE_INVALIDA: [400,"Quantidade incompatível com a unidade do insumo."],
    INSUMO_PRODUTO_INVALIDO: [409,"A composição do serviço possui um produto indisponível."],
    EXECUCAO_SERVICO_CONFLITO: [409,"Execução já registrada com dados diferentes."],
    ESTOQUE_INSUFICIENTE: [409, "Estoque insuficiente para registrar este consumo."],
    QUANTIDADE_INVALIDA: [400, "Quantidade inválida."],
    QUANTIDADE_SERVICO_INTEIRA: [400, "Serviços exigem quantidade inteira, a partir de 1."],
    CATEGORIA_APLICACAO_INVALIDA:[400,"Selecione um produto ativo da categoria correspondente."],
    RESPONSAVEL_APLICACAO_INVALIDO:[403,"Responsável sem permissão de aplicação neste CNPJ."],
    DATA_APLICACAO_INVALIDA:[400,"Confira a data da aplicação, a validade e a próxima dose."],
    LOTE_APLICACAO_OBRIGATORIO:[400,"Informe o lote correto; para baixar estoque, selecione um lote cadastrado."],
    VALIDADE_APLICACAO_OBRIGATORIA:[400,"Informe a validade do produto."],
    LOTE_VENCIDO:[409,"O lote está vencido para esta aplicação ou baixa de estoque."],
    APLICACAO_CHAVE_CONFLITO:[409,"Esta operação já foi registrada com outros dados. Atualize antes de tentar novamente."],
    AGENDAMENTO_APLICACAO_INVALIDO:[409,"Inicie o atendimento agendado e confirme a aplicação correspondente uma única vez."],
    LOTE_INVALIDO: [400, "Lote não pertence ao produto selecionado."],
    HORARIO_INVALIDO: [400,"Horário de atendimento inválido."],
    PERIODO_INVALIDO: [400,"Período inválido."],
    HORARIO_INDISPONIVEL: [409,"O horário selecionado já está ocupado."],
    ATENDIMENTO_NAO_INICIADO: [409,"Inicie o atendimento antes de finalizar."],
    CANCELAMENTO_CLINICO_INVALIDO:[400,"Informe o motivo e confirme que nenhum serviço foi realizado ou recebido."],
    CANCELAMENTO_CLINICO_DESATUALIZADO:[409,"O atendimento ou a comanda foi alterado. Atualize a conferência antes de confirmar."],
    CANCELAMENTO_CLINICO_ENCERRADO:[409,"O atendimento já está encerrado. Consulte o histórico."],
    CANCELAMENTO_CLINICO_EXECUTADO:[409,"Há aplicação, exame realizado ou consumo de insumos registrado. O cancelamento automático está bloqueado; confira o atendimento e o estoque."],
    CANCELAMENTO_CLINICO_RECEBIMENTO:[409,"Há histórico financeiro na comanda. Faça a conferência no PDV; nenhum estorno ou reposição será feito automaticamente."],
    CANCELAMENTO_CLINICO_FECHAMENTO:[409,"Há um fechamento reservado no PDV. Cancele a reserva antes de cancelar o atendimento."],
    CANCELAMENTO_CLINICO_REQUER_CONFERENCIA: [409,"Este atendimento possui vínculo ou registros clínicos. Confira a comanda e o prontuário antes de cancelar."],
    ATENDIMENTO_ENCERRADO: [409, "Este atendimento já está encerrado e não pode receber esta alteração."],
    PRONTUARIO_DESATUALIZADO: [409,"O prontuário foi alterado em outra sessão. Confira a versão atual antes de salvar."],
    ANEXO_NAO_ENCONTRADO: [404,"Anexo clínico não encontrado."],
    STORAGE_NAO_CONFIGURADO: [503,"Armazenamento de arquivos não configurado."],
    TIPO_ARQUIVO_NAO_PERMITIDO: [400,"Tipo de arquivo não permitido."],
    ARQUIVO_BASE64_INVALIDO: [400,"Conteúdo do arquivo inválido."],
    ARQUIVO_VAZIO: [400,"Arquivo vazio."],
    ARQUIVO_MUITO_GRANDE: [413,"Arquivo maior que o limite de 10 MB."],
    CATEGORIA_SERVICO_CLINICO_INVALIDA:[400,"Selecione um serviço ativo da categoria correspondente neste CNPJ."],
    LANCAMENTO_CLINICO_CHAVE_CONFLITO:[409,"Esta operação já foi registrada com dados diferentes. Confira a lista antes de tentar novamente."],
    LANCAMENTO_CLINICO_OBRIGATORIO:[400,"O serviço deve ser lançado na comanda."],
    PRECO_CLINICO_ALTERADO:[409,"O preço do serviço mudou. Atualize a lista e confira o valor."],
    AGENDA_CHAVE_CONFLITO:[409,"O agendamento já foi registrado com dados diferentes. Confira a agenda."],
    AGENDA_APLICACAO_RESPONSAVEL:[409,"Mantenha o responsável da aplicação programada."],
    AGENDA_HORARIOS_INVALIDOS:[400,"Confira as faixas de horário; início deve anteceder o fim e não pode haver sobreposição."],
    AGENDA_CONFIG_DESATUALIZADA:[409,"Os horários foram atualizados por outra sessão. Reabra as configurações."],
    AGENDA_BLOQUEIO_OCUPADO:[409,"Há agendamento neste período. Reagende ou cancele antes de bloquear."],
    AGENDA_BLOQUEIO_NAO_ENCONTRADO:[404,"Bloqueio não encontrado."],
    AGENDA_PERIODO_EXTENSO:[400,"Selecione um período menor."],
    RETORNO_ATENDIMENTO_NAO_FINALIZADO:[409,"Finalize a consulta antes de marcar o retorno."],
    RETORNO_DATA_INVALIDA:[400,"Selecione uma data e horário futuros."],
    RETORNO_JA_AGENDADO:[409,"Esta consulta já possui um retorno. Confira o vínculo no prontuário."],
    RETORNO_CHAVE_CONFLITO:[409,"O retorno já foi registrado com outros dados. Consulte o prontuário."],
    RETORNO_PROFISSIONAL_INVALIDO:[400,"Selecione um profissional ativo e autorizado neste CNPJ."],
    RETORNO_PROFISSIONAL_DIVERGENTE:[409,"O retorno deve ser iniciado pelo profissional agendado. Para trocar, cancele e marque outro horário."],
    RETORNO_REAGENDAMENTO_CANCELAR:[409,"Cancele o retorno e marque outro pela consulta original."],
    EXAME_NAO_ENCONTRADO: [404, "Exame não encontrado neste atendimento."],
  };
  if(String(error?.message||"").startsWith("STORAGE_")&&!mapa[error.message])return res.status(502).json({success:false,message:"Falha no armazenamento de arquivos."});
  const item = mapa[error.message];
  if (item) return res.status(item[0]).json({ success: false, message: item[1] });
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
  try {
    const dados = await service.resumo({ empresaId: req.empresa.id, inicio: req.query.inicio, fim: req.query.fim });
    res.json({ success: true, dados });
  } catch (error) { mapError(error, res, next); }
}

export async function listar(req, res, next) {
  try {
    const dados = await service.listarAtendimentos({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, busca: req.query.busca?.trim(), status: req.query.status, inicio: req.query.inicio, fim: req.query.fim,veterinarioId:typeof req.query.veterinarioId==="string"?req.query.veterinarioId:undefined });
    res.json({ success: true, dados });
  } catch (error) { mapError(error, res, next); }
}

export async function criar(req, res, next) {
  try {
    const dados = parse(atendimentoSchema, req.body, res); if (!dados) return;
    const atendimento = await service.criarAtendimento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, dados });
    await auditar(req, "CRIAR_ATENDIMENTO", "AtendimentoClinico", atendimento.id, { clienteId: dados.clienteId, petId: dados.petId });
    res.status(201).json({ success: true, atendimento });
  } catch (error) { mapError(error, res, next); }
}

export async function buscar(req, res, next) {
  try {
    const atendimento = await service.buscarAtendimento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, id: req.params.id });
    res.json({ success: true, atendimento });
  } catch (error) { mapError(error, res, next); }
}

export async function atualizar(req, res, next) {
  try {
    const dados = parse(atendimentoAtualizarSchema, req.body, res); if (!dados) return;
    const atendimento = await service.atualizarAtendimento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, id: req.params.id, dados });
    await auditar(req, "ATUALIZAR_PRONTUARIO", "AtendimentoClinico", atendimento.id, {...dados,registroClinico:dados.registroClinico===undefined?undefined:"EDITADO"});
    res.json({ success: true, atendimento });
  } catch (error) { mapError(error, res, next); }
}

export async function iniciar(req, res, next) {
  try {
    const atendimento = await service.iniciarAtendimento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, id: req.params.id });
    await auditar(req, "INICIAR_ATENDIMENTO", "AtendimentoClinico", atendimento.id);
    res.json({ success: true, atendimento });
  } catch (error) { mapError(error, res, next); }
}

export async function finalizar(req, res, next) {
  try {
    const dados=parse(atendimentoAtualizarSchema,req.body||{},res); if(!dados)return;
    const atendimento = await service.finalizarAtendimento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, id: req.params.id, dados });
    await auditar(req, "FINALIZAR_ATENDIMENTO", "AtendimentoClinico", atendimento.id);
    res.json({ success: true, atendimento });
  } catch (error) { mapError(error, res, next); }
}

export async function profissionais(req,res,next){
  try{res.json({success:true,dados:await service.listarProfissionaisClinicos({empresaId:req.empresa.id,organizacaoId:req.organizacao.id})});}
  catch(error){mapError(error,res,next);}
}
export async function retorno(req,res,next){
  try{
    const dados=parse(retornoSchema,req.body,res);if(!dados)return;
    const retorno=await service.agendarRetorno({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,id:req.params.id,dados});
    await auditar(req,"AGENDAR_RETORNO","AtendimentoClinico",retorno.id,{atendimentoOrigemId:req.params.id,agendadoPara:retorno.agendadoPara,veterinarioId:retorno.veterinarioId});
    res.status(201).json({success:true,retorno});
  }catch(error){mapError(error,res,next);}
}

export async function contextoCancelamento(req,res,next){
 try{const dados=await service.contextoCancelamento({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,id:req.params.id});res.json({success:true,dados});}
 catch(error){mapError(error,res,next);}
}
export async function cancelar(req, res, next) {
  try {
    const dados=parse(cancelarAtendimentoSchema,req.body,res);if(!dados)return;
    const atendimento=await service.cancelarAtendimento({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,id:req.params.id,dados,ip:req.ip});
    res.json({success:true,atendimento});
  } catch(error){mapError(error,res,next);}
}

export async function prescrever(req, res, next) {
  try {
    const dados = parse(prescricaoSchema, req.body, res); if (!dados) return;
    const prescricao = await service.criarPrescricao({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, atendimentoId: req.params.id, dados });
    await auditar(req, "CRIAR_PRESCRICAO", "PrescricaoClinica", prescricao.id);
    res.status(201).json({ success: true, prescricao });
  } catch (error) { mapError(error, res, next); }
}

const applicationContext=req=>({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,atendimentoId:req.params.id});
export async function contextoAplicacoes(req,res,next){
 try{
  const kind=req.params.tipo==="vacinas"?"VACINA":req.params.tipo==="vermifugacoes"?"VERMIFUGO":null;
  if(!kind)return res.status(400).json({success:false,message:"Tipo de aplicação inválido."});
  const dados=await service.contextoAplicacoes(applicationContext(req),kind);
  res.json({success:true,dados});
 }catch(error){mapError(error,res,next);}
}
export async function agendarAplicacao(req,res,next){
 try{
  const dados=parse(agendarAplicacaoSchema,req.body,res);if(!dados)return;
  const agendamento=await service.agendarAplicacao(applicationContext(req),dados);
  await auditar(req,"AGENDAR_APLICACAO","AgendamentoAplicacaoClinica",agendamento.id);
  res.status(201).json({success:true,agendamento});
 }catch(error){mapError(error,res,next);}
}

export async function vacinar(req, res, next) {
  try {
    const dados = parse(vacinaSchema, req.body, res); if (!dados) return;
    const vacina = await service.aplicarVacina({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, atendimentoId: req.params.id, dados });
    await auditar(req, "APLICAR_VACINA", "VacinaAplicacao", vacina.id);
    res.status(201).json({ success: true, vacina });
  } catch (error) { mapError(error, res, next); }
}

export async function vermifugar(req, res, next) {
  try {
    const dados = parse(vermifugacaoSchema, req.body, res); if (!dados) return;
    const vermifugacao = await service.aplicarVermifugo({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, atendimentoId: req.params.id, dados });
    await auditar(req, "APLICAR_VERMIFUGO", "VermifugacaoAplicacao", vermifugacao.id);
    res.status(201).json({ success: true, vermifugacao });
  } catch (error) { mapError(error, res, next); }
}

export const contextoExames=(req,res,next)=>contextoServicosClinicos(req,res,next,"EXAME");
export const contextoProcedimentos=(req,res,next)=>contextoServicosClinicos(req,res,next,"PROCEDIMENTO");
async function contextoServicosClinicos(req,res,next,kind){
  try{res.json({success:true,dados:await service.contextoServicosClinicos(applicationContext(req),kind)});}
  catch(error){mapError(error,res,next);}
}

export async function solicitarExame(req, res, next) {
  try {
    const dados = parse(exameSchema, req.body, res); if (!dados) return;
    const exame = await service.solicitarExame({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, atendimentoId: req.params.id, dados });
    await auditar(req, "SOLICITAR_EXAME", "ExameClinico", exame.id);
    res.status(201).json({ success: true, exame });
  } catch (error) { mapError(error, res, next); }
}

export async function atualizarExame(req, res, next) {
  try {
    const dados = parse(exameAtualizarSchema, req.body, res); if (!dados) return;
    const exame = await service.atualizarExame({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId:req.usuario.id, atendimentoId: req.params.id, exameId: req.params.exameId, dados });
    await auditar(req, "ATUALIZAR_EXAME", "ExameClinico", exame.id, dados);
    res.json({ success: true, exame });
  } catch (error) { mapError(error, res, next); }
}

export async function procedimento(req, res, next) {
  try {
    const dados = parse(procedimentoSchema, req.body, res); if (!dados) return;
    const procedimento = await service.adicionarProcedimento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, usuarioId: req.usuario.id, atendimentoId: req.params.id, dados });
    await auditar(req, "ADICIONAR_PROCEDIMENTO", "ProcedimentoClinico", procedimento.id);
    const {chaveLancamento,hashLancamento,...registro}=procedimento;
    res.status(201).json({ success: true, procedimento:registro });
  } catch (error) { mapError(error, res, next); }
}

export async function documento(req, res, next) {
  try {
    const dados = parse(documentoSchema, req.body, res); if (!dados) return;
    const documento = await service.criarDocumento({ empresaId: req.empresa.id, organizacaoId: req.organizacao.id, atendimentoId: req.params.id, dados });
    await auditar(req, "CRIAR_DOCUMENTO_CLINICO", "DocumentoClinico", documento.id);
    res.status(201).json({ success: true, documento });
  } catch (error) { mapError(error, res, next); }
}

export async function historicoPet(req, res, next) {
  try {
    const pagina=req.query.pagina===undefined?undefined:Number(req.query.pagina);
    const dados = await service.historicoPet({ empresaId:req.empresa.id,organizacaoId:req.organizacao.id,petId:req.params.petId,pagina,busca:typeof req.query.busca==="string"?req.query.busca.trim().slice(0,120):undefined,status:["AGUARDANDO","EM_ATENDIMENTO","FINALIZADO","CANCELADO"].includes(req.query.status)?req.query.status:undefined,inicio:req.query.inicio,fim:req.query.fim });
    res.json({ success:true,...(Array.isArray(dados)?{dados}:dados) });
  } catch (error) { mapError(error, res, next); }
}


const attachmentContext=req=>({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,atendimentoId:req.params.id});
export async function listarAnexos(req,res,next){
 try{res.json({success:true,dados:await attachments.listarAnexosClinicos(attachmentContext(req))});}catch(error){mapError(error,res,next);}
}
export async function uploadAnexo(req,res,next){
 try{const dados=parse(anexoClinicoSchema,req.body,res);if(!dados)return;const anexo=await attachments.uploadAnexoClinico(attachmentContext(req),dados);await auditar(req,"ANEXAR_ARQUIVO_CLINICO","ArquivoPetRise",anexo.id,{atendimentoId:req.params.id});res.status(201).json({success:true,anexo});}catch(error){mapError(error,res,next);}
}
export async function urlAnexo(req,res,next){
 try{const url=await attachments.urlAnexoClinico(attachmentContext(req),req.params.anexoId);res.json({success:true,url,expiraEmSegundos:300});}catch(error){mapError(error,res,next);}
}
export async function removerAnexo(req,res,next){
 try{await attachments.removerAnexoClinico(attachmentContext(req),req.params.anexoId);await auditar(req,"REMOVER_ANEXO_CLINICO","ArquivoPetRise",req.params.anexoId,{atendimentoId:req.params.id});res.json({success:true});}catch(error){mapError(error,res,next);}
}


const issuanceContext=req=>({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,atendimentoId:req.params.id});
export async function contextoReceita(req,res,next){try{res.json({success:true,...await issuance.consultarContexto(issuanceContext(req))});}catch(error){mapError(error,res,next);}}
export async function contextoDocumento(req,res,next){try{res.json({success:true,...await issuance.consultarContexto(issuanceContext(req),true)});}catch(error){mapError(error,res,next);}}
export async function tipoDocumento(req,res,next){try{const dados=parse(tipoDocumentoSchema,req.body,res);if(!dados)return;const tipo=await issuance.criarTipo(issuanceContext(req),dados.nome);await auditar(req,"CADASTRAR_TIPO_DOCUMENTO_CLINICO","TipoDocumentoClinicoPersonalizado",tipo.id);res.status(201).json({success:true,tipo});}catch(error){mapError(error,res,next);}}
async function emitirRegistro(req,res,next,kind,schema){
 try{const dados=parse(schema,req.body,res);if(!dados)return;const {registro,repetida}=await issuance.emitir(issuanceContext(req),kind,dados);if(!repetida)await auditar(req,kind==="RECEITA"?"EMITIR_RECEITA_CLINICA":"EMITIR_DOCUMENTO_CLINICO",kind==="RECEITA"?"PrescricaoClinica":"DocumentoClinico",registro.id);res.status(repetida?200:201).json({success:true,registro,repetida});}
 catch(error){if(error?.code==="P2002")return res.status(409).json({success:false,message:"Chave de emissão já utilizada. Confira o histórico."});mapError(error,res,next);}
}
export const emitirReceita=(req,res,next)=>emitirRegistro(req,res,next,"RECEITA",emitirReceitaSchema);
export const emitirDocumento=(req,res,next)=>emitirRegistro(req,res,next,"DOCUMENTO",emitirDocumentoSchema);


const agendaCtx=req=>({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,id:req.params.id});
export async function agenda(req,res,next){
 try{const dados=await service.consultarAgenda({...agendaCtx(req),inicio:req.query.inicio,fim:req.query.fim,veterinarioId:typeof req.query.veterinarioId==="string"?req.query.veterinarioId:undefined});res.json({success:true,dados});}
 catch(e){mapError(e,res,next);}
}
function agendaWrite(schema,fn,acao,entidade="AtendimentoClinico"){
 return async(req,res,next)=>{try{
  const dados=schema?parse(schema,req.body,res):{};if(!dados)return;
  const row=await fn(agendaCtx(req),dados);
  await auditar(req,acao,entidade,row.id||req.empresa.id,{agenda:true});
  res.json({success:true,dados:row});
 }catch(e){mapError(e,res,next);}};
}
export const criarAgendamento=agendaWrite(agendaCreateSchema,service.novoAgendamentoClinico,"AGENDAR_CONSULTA");
export const confirmarAgendamento=agendaWrite(agendaConfirmSchema,service.confirmarAgendamentoClinico,"CONFIRMAR_AGENDAMENTO");
export const reagendar=agendaWrite(agendaMoveSchema,service.reagendarClinico,"REAGENDAR_ATENDIMENTO");
export const configurarAgenda=agendaWrite(agendaConfigSchema,service.configurarAgendaClinica,"CONFIGURAR_AGENDA","AgendaClinicaConfiguracao");
export const bloquearAgenda=agendaWrite(agendaBlockSchema,service.bloquearAgendaClinica,"BLOQUEAR_AGENDA","AgendaClinicaBloqueio");
export const desbloquearAgenda=agendaWrite(null,service.desbloquearAgendaClinica,"DESBLOQUEAR_AGENDA","AgendaClinicaBloqueio");


export async function configuracaoIdentificacaoClinica(req,res,next){
 try{res.json({success:true,dados:await issuance.consultarConfiguracaoIdentificacao(issuanceContext(req))});}catch(error){mapError(error,res,next);}
}
export async function salvarEstabelecimentoClinico(req,res,next){
 try{const dados=parse(configurarEstabelecimentoClinicoSchema,req.body,res);if(!dados)return;const result=await issuance.configurarEstabelecimentoClinico(issuanceContext(req),dados);await auditar(req,"CONFIGURAR_IDENTIFICACAO_CLINICA","Empresa",req.empresa.id);res.json({success:true,dados:result});}catch(error){mapError(error,res,next);}
}
export async function salvarCrmvClinico(req,res,next){
 try{const dados=parse(configurarCrmvProfissionalSchema,req.body,res);if(!dados)return;const result=await issuance.configurarCrmvProfissional(issuanceContext(req),req.params.usuarioId,dados.crmv);await auditar(req,"CONFIGURAR_CRMV_PROFISSIONAL","UsuarioEmpresa",req.params.usuarioId);res.json({success:true,dados:result});}catch(error){mapError(error,res,next);}
}
