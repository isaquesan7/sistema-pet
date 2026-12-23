import {z} from "zod";
import prisma from "../../config/prisma.js";
import {requestPasswordRecovery,redeemPasswordRecovery,validSecret,validNewPassword} from "./password-recovery.service.js";

const requestSchema=z.object({email:z.string().trim().toLowerCase().pipe(z.email().max(254))}).strict();
const redeemSchema=z.object({token:z.string().refine(validSecret),novaSenha:z.string().refine(validNewPassword),confirmarSenha:z.string().max(128)}).strict();
export const GENERIC_RECOVERY_MESSAGE="Se o e-mail estiver associado a uma conta ativa, você receberá um link para redefinir a senha. Verifique também o spam.";
const available=()=>Boolean(process.env.RESEND_API_KEY&&process.env.ALERT_EMAIL_FROM);
async function send(message){
 const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({from:process.env.ALERT_EMAIL_FROM,to:[message.to],subject:message.subject,text:message.text}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error("RECOVERY_EMAIL_FAILED");
}
const warn=()=>console.warn("PointVet: recuperação de senha — falha no envio/processamento; confira serviço de e-mail.");
export function solicitarRecuperacao(req,res){
 res.set("Cache-Control","no-store");
 const parsed=requestSchema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({success:false,message:"Informe um e-mail válido."});
 if(!available())return res.status(503).json({success:false,message:"Recuperação por e-mail indisponível. Tente novamente mais tarde."});
 // Respond before starting account lookup/delivery, so neither existence nor
 // mail transport latency can be inferred from the response.
 res.status(202).json({success:true,message:GENERIC_RECOVERY_MESSAGE});
 setImmediate(()=>{requestPasswordRecovery(prisma,parsed.data.email,send).catch(warn);});
}
export async function confirmarRecuperacao(req,res,next){
 res.set("Cache-Control","no-store");
 const parsed=redeemSchema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({success:false,message:"Link inválido ou senha fora do padrão (mínimo 12 e máximo 72 bytes)."});
 if(parsed.data.novaSenha!==parsed.data.confirmarSenha)return res.status(400).json({success:false,message:"As senhas não coincidem."});
 try{
  const result=await redeemPasswordRecovery(prisma,parsed.data.token,parsed.data.novaSenha);
  if(!result)return res.status(400).json({success:false,message:"Link inválido, expirado ou já utilizado. Solicite uma nova recuperação."});
  res.json({success:true,message:"Senha redefinida com sucesso. Entre novamente com a nova senha."});
  if(available())setImmediate(()=>send({to:result.email,subject:"PointVet — senha alterada",text:"A senha da sua conta PointVet foi redefinida. As sessões anteriores foram encerradas. Se não reconhece esta alteração, procure nosso suporte imediatamente."}).catch(warn));
 }catch(e){next(e);}
}
