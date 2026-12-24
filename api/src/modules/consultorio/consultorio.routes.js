import { Router } from "express";
import {
  autenticarUsuario,
  selecionarEmpresa,
  exigirModulo,
  exigirPermissao,
} from "../../middlewares/auth.middleware.js";
import * as controller from "./consultorio.controller.js";

const router = Router();

function exigirEmpresaClinica(req, res, next) {
  if (req.empresa?.tipo === "BANHO_TOSA") {
    return res.status(403).json({
      success: false,
      message: "O consultório não está disponível para o CNPJ selecionado.",
    });
  }
  next();
}

router.use(autenticarUsuario, selecionarEmpresa, exigirModulo("CONSULTORIO"), exigirEmpresaClinica);

router.get("/identificacao/configuracao", exigirPermissao("organizacao.gerenciar"), controller.configuracaoIdentificacaoClinica);
router.patch("/identificacao/configuracao", exigirPermissao("organizacao.gerenciar"), controller.salvarEstabelecimentoClinico);
router.patch("/identificacao/profissionais/:usuarioId", exigirPermissao("organizacao.gerenciar"), controller.salvarCrmvClinico);
router.get("/atendimentos/:id/prescricoes/contexto", exigirPermissao("consultorio.prescrever"), controller.contextoReceita);
router.post("/atendimentos/:id/prescricoes/emitir", exigirPermissao("consultorio.prescrever"), controller.emitirReceita);
router.get("/atendimentos/:id/documentos/contexto", exigirPermissao("consultorio.documentos"), controller.contextoDocumento);
router.post("/atendimentos/:id/documentos/emitir", exigirPermissao("consultorio.documentos"), controller.emitirDocumento);
router.post("/tipos-documento", exigirPermissao("consultorio.documentos"), controller.tipoDocumento);
router.get("/profissionais", exigirPermissao("consultorio.acessar"), controller.profissionais);
router.post("/atendimentos/:id/retornos", exigirPermissao("consultorio.prontuario"), controller.retorno);
router.get("/agenda", exigirPermissao("consultorio.acessar"), controller.agenda);
router.post("/agenda/agendamentos", exigirPermissao("consultorio.prontuario"), controller.criarAgendamento);
router.post("/agenda/agendamentos/:id/confirmar", exigirPermissao("consultorio.prontuario"), controller.confirmarAgendamento);
router.patch("/agenda/agendamentos/:id", exigirPermissao("consultorio.prontuario"), controller.reagendar);
router.put("/agenda/configuracao", exigirPermissao("consultorio.prontuario"), controller.configurarAgenda);
router.post("/agenda/bloqueios", exigirPermissao("consultorio.prontuario"), controller.bloquearAgenda);
router.delete("/agenda/bloqueios/:id", exigirPermissao("consultorio.prontuario"), controller.desbloquearAgenda);
router.get("/resumo", exigirPermissao("consultorio.acessar"), controller.resumo);
router.get("/atendimentos", exigirPermissao("consultorio.acessar"), controller.listar);
router.post("/atendimentos", exigirPermissao("consultorio.prontuario"), controller.criar);
router.get("/atendimentos/:id", exigirPermissao("consultorio.acessar"), controller.buscar);
router.patch("/atendimentos/:id", exigirPermissao("consultorio.prontuario"), controller.atualizar);
router.post("/atendimentos/:id/iniciar", exigirPermissao("consultorio.prontuario"), controller.iniciar);
router.post("/atendimentos/:id/finalizar", exigirPermissao("consultorio.prontuario"), controller.finalizar);
router.get("/atendimentos/:id/cancelamento", exigirPermissao("consultorio.prontuario"), controller.contextoCancelamento);
router.post("/atendimentos/:id/cancelar", exigirPermissao("consultorio.prontuario"), controller.cancelar);
router.post("/atendimentos/:id/prescricoes", exigirPermissao("consultorio.prescrever"), controller.prescrever);
router.get("/atendimentos/:id/aplicacoes/:tipo/contexto", exigirPermissao("consultorio.vacinas"), controller.contextoAplicacoes);
router.post("/atendimentos/:id/aplicacoes/agendar", exigirPermissao("consultorio.vacinas"), controller.agendarAplicacao);
router.post("/atendimentos/:id/vacinas", exigirPermissao("consultorio.vacinas"), controller.vacinar);
router.post("/atendimentos/:id/vermifugacoes", exigirPermissao("consultorio.vacinas"), controller.vermifugar);
router.get("/atendimentos/:id/exames/contexto", exigirPermissao("consultorio.exames"), controller.contextoExames);
router.get("/atendimentos/:id/procedimentos/contexto", exigirPermissao("consultorio.prontuario"), controller.contextoProcedimentos);
router.post("/atendimentos/:id/exames", exigirPermissao("consultorio.exames"), controller.solicitarExame);
router.patch("/atendimentos/:id/exames/:exameId", exigirPermissao("consultorio.exames"), controller.atualizarExame);
router.post("/atendimentos/:id/procedimentos", exigirPermissao("consultorio.prontuario"), controller.procedimento);
router.post("/atendimentos/:id/documentos", exigirPermissao("consultorio.documentos"), controller.documento);
router.get("/atendimentos/:id/anexos", exigirPermissao("consultorio.acessar"), controller.listarAnexos);
router.post("/atendimentos/:id/anexos/upload", exigirPermissao("consultorio.prontuario"), controller.uploadAnexo);
router.get("/atendimentos/:id/anexos/:anexoId/url", exigirPermissao("consultorio.acessar"), controller.urlAnexo);
router.delete("/atendimentos/:id/anexos/:anexoId", exigirPermissao("consultorio.prontuario"), controller.removerAnexo);
router.get("/pets/:petId/historico", exigirPermissao("consultorio.acessar"), controller.historicoPet);

export default router;

