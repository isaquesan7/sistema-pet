import { atualizarConfiguracaoSchema, atualizarModuloSchema } from "./organizacoes.schema.js";
import prisma from "../../config/prisma.js";
import {parseLogo,publicLogoUrl,uploadLogo,removeLogo,readLogo} from "./organization-logo.js";
import * as service from "./organizacoes.service.js";
import { registrarAuditoria } from "../../utils/auditoria.js";

const MODULOS = new Set([
  "PDV",
  "ESTOQUE",
  "CONSULTORIO",
  "BANHO_TOSA",
  "FINANCEIRO",
  "PORTAL_CLIENTE",
  "PONTO",
  "FISCAL",
  "RELATORIOS",
]);

export async function atual(req, res, next) {
  try {
    const organizacao = await service.obterOrganizacao(req.organizacao.id);
    return res.json({ success: true, organizacao });
  } catch (error) {
    next(error);
  }
}

export async function atualizarConfiguracao(req, res, next) {
  try {
    const parsed = atualizarConfiguracaoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Dados inválidos.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const anterior = req.organizacao.configuracao;
    const {logoArquivo,...dados}=parsed.data;
    let file;
    if(logoArquivo){
      try {
        file=parseLogo(logoArquivo);
        dados.logoUrl=publicLogoUrl(file.id);
        await uploadLogo(file);
      } catch(e) {
        if(file&&dados.logoUrl){try{await removeLogo(file);}catch{}}
        return res.status(e.message==="LOGO_GRANDE"||e.message==="LOGO_INVALIDA"?400:503).json({
          success:false,message:e.message==="LOGO_GRANDE"?"A logomarca pode ter até 2 MB.":e.message==="LOGO_INVALIDA"?"Imagem inválida. Use JPG, PNG ou WEBP.":"Não foi possível enviar a logomarca. Tente novamente."
        });
      }
    }
    let configuracao;
    try {
      configuracao=await service.atualizarConfiguracao(req.organizacao.id,dados);
    } catch(e){
      if(file){try{
        const linked=await prisma.configuracaoOrganizacao.findFirst({where:{logoUrl:dados.logoUrl},select:{id:true}});
        if(!linked)await removeLogo(file);
      }catch{console.error("PointVet: compensação de logomarca pendente");}}
      throw e;
    }

    await registrarAuditoria({
      organizacaoId: req.organizacao.id,
      empresaId: req.empresa.id,
      usuarioId: req.usuario.id,
      acao: "ATUALIZAR_CONFIGURACAO",
      entidade: "ConfiguracaoOrganizacao",
      entidadeId: configuracao.id,
      dadosAnteriores: anterior,
      dadosNovos: configuracao,
      ip: req.ip,
    });

    return res.json({ success: true, configuracao });
  } catch (error) {
    next(error);
  }
}

export async function listarModulos(req, res, next) {
  try {
    const dados = await service.listarModulos(req.organizacao.id);
    return res.json({ success: true, dados });
  } catch (error) {
    next(error);
  }
}

export async function atualizarModulo(req, res, next) {
  try {
    const modulo = String(req.params.modulo || "").toUpperCase();
    if (!MODULOS.has(modulo)) {
      return res.status(400).json({ success: false, message: "Módulo inválido." });
    }

    const parsed = atualizarModuloSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Dados inválidos.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const anterior = req.organizacao.modulos?.find((item) => item.modulo === modulo) || null;
    const registro = await service.atualizarModulo(req.organizacao.id, modulo, parsed.data);

    await registrarAuditoria({
      organizacaoId: req.organizacao.id,
      empresaId: req.empresa.id,
      usuarioId: req.usuario.id,
      acao: "ATUALIZAR_MODULO",
      entidade: "ModuloOrganizacao",
      entidadeId: `${req.organizacao.id}:${modulo}`,
      dadosAnteriores: anterior,
      dadosNovos: registro,
      ip: req.ip,
    });

    return res.json({ success: true, modulo: registro });
  } catch (error) {
    if (error?.message === "MODULO_NAO_CONTRATADO") {
      return res.status(403).json({ success: false, message: "Este módulo não faz parte do plano contratado. Altere a assinatura para habilitá-lo." });
    }
    next(error);
  }
}


// Branding is intentionally public, like an external logo URL. Only current
// organization logos are returned and only raster image content is accepted.
export async function obterLogomarca(req,res,next){
  try{
    const image=await readLogo(prisma,req.params.id);
    if(!image)return res.status(404).json({success:false,message:"Logomarca não encontrada."});
    res.set({"Content-Type":image.mimeType,"Cross-Origin-Resource-Policy":"cross-origin","Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff"});
    return res.send(image.body);
  }catch(e){if(e.message==="LOGO_STORAGE")return res.status(503).json({success:false,message:"Logomarca indisponível."});next(e);}
}
