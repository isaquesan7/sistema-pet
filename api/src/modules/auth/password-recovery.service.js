import {createHash,randomBytes} from "node:crypto";
import bcrypt from "bcryptjs";

export const RECOVERY_TTL_MS=15*60*1000;
const RETRY_DELAY_MS=60*1000;
export const RECOVERY_ORIGIN="https://app.pointvet.com.br";
export const fingerprint=value=>createHash("sha256").update(value).digest("hex");
const credential=user=>fingerprint(user.email+"\0"+user.senhaHash);
export const validSecret=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{43}$/.test(value);
export const validNewPassword=value=>typeof value==="string"&&value.length>=12&&Buffer.byteLength(value,"utf8")<=72;

// No email/account info is returned to the public caller. The row lock makes
// the per-account cooldown durable across replicas and concurrent requests.
export async function requestPasswordRecovery(db,email,send,{now=()=>new Date()}={}){
 const target=await db.usuario.findUnique({where:{email},select:{id:true}});
 if(!target)return;
 const ticket=await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id"=${target.id} FOR UPDATE`;
  const user=await tx.usuario.findUnique({where:{id:target.id},select:{id:true,email:true,status:true,senhaHash:true}});
  if(!user||user.status!=="ATIVO"||user.email!==email)return null;
  const time=now(),old=await tx.recuperacaoSenha.findUnique({where:{usuarioId:user.id}});
  // Do not invalidate an outstanding email link through repeated requests.
  if(old&&(old.expiraEm>time||time.getTime()-old.solicitadoEm.getTime()<RETRY_DELAY_MS))return null;
  const token=randomBytes(32).toString("base64url"),tokenHash=fingerprint(token);
  const data={tokenHash,credencialHash:credential(user),solicitadoEm:time,expiraEm:new Date(time.getTime()+RECOVERY_TTL_MS)};
  await tx.recuperacaoSenha.upsert({where:{usuarioId:user.id},create:{usuarioId:user.id,...data},update:data});
  return {usuarioId:user.id,email:user.email,token,tokenHash};
 });
 if(!ticket)return;
 try{
  // The fragment is not sent to web servers, proxies, or backend access logs.
  await send({to:ticket.email,subject:"PointVet — redefinição de senha",text:
   "Recebemos um pedido de recuperação de acesso ao PointVet.\n\nAbra este link para criar uma nova senha: "+RECOVERY_ORIGIN+"/recuperar-senha#token="+ticket.token+
   "\n\nO link é pessoal, pode ser usado apenas uma vez e expira em 15 minutos. Se não solicitou, ignore esta mensagem. Nunca compartilhe este link."});
 }catch{
  // Keep the request timestamp even on delivery failure to throttle retries.
  await db.recuperacaoSenha.updateMany({where:{usuarioId:ticket.usuarioId,tokenHash:ticket.tokenHash},data:{expiraEm:now()}});
  throw Error("RECOVERY_DELIVERY_FAILED");
 }
}

// The token is never stored or logged in plaintext. An exact current credential
// fingerprint, an active account and one atomic claim are required to reset.
export async function redeemPasswordRecovery(db,token,newPassword,{now=()=>new Date()}={}){
 if(!validSecret(token)||!validNewPassword(newPassword))return null;
 const tokenHash=fingerprint(token);
 const found=await db.recuperacaoSenha.findUnique({where:{tokenHash}});
 if(!found||found.expiraEm<=now())return null;
 const senhaHash=await bcrypt.hash(newPassword,12);
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id"=${found.usuarioId} FOR UPDATE`;
  const user=await tx.usuario.findUnique({where:{id:found.usuarioId},select:{id:true,status:true,email:true,senhaHash:true}});
  const pending=await tx.recuperacaoSenha.findUnique({where:{usuarioId:found.usuarioId}});
  const time=now();
  if(!user||user.status!=="ATIVO"||!pending||pending.tokenHash!==tokenHash||pending.expiraEm<=time||pending.credencialHash!==credential(user))return null;
  // Delete once, while holding the same per-user lock as issuance and login.
  const claimed=await tx.recuperacaoSenha.deleteMany({where:{usuarioId:user.id,tokenHash,expiraEm:{gt:time}}});
  if(claimed.count!==1)return null;
  await tx.usuario.update({where:{id:user.id},data:{senhaHash}});
  await tx.sessaoUsuario.updateMany({where:{usuarioId:user.id,revokedAt:null},data:{revokedAt:time}});
  await tx.alteracaoEmailPendente.deleteMany({where:{usuarioId:user.id}});
  return {email:user.email};
 });
}
