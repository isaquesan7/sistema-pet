// Capacity is explicitly configured per company within the organization module.
import {z} from "zod";
const skills=z.array(z.enum(["BANHO","TOSA","OUTRO"])).min(1).max(3).refine(a=>new Set(a).size===a.length);
export const capacidadeSchema=z.object({
 banheiras:z.number().int().min(0).max(100),
 mesas:z.number().int().min(0).max(100),
 equipe:z.array(z.object({id:z.string().min(1).max(100),habilidades:skills}).strict()).max(100).refine(a=>new Set(a.map(x=>x.id)).size===a.length),
 servicos:z.array(z.object({id:z.string().min(1).max(100),recursos:skills}).strict()).max(1000).refine(a=>new Set(a.map(x=>x.id)).size===a.length)
}).strict();
export async function lockAgenda(tx,organizacaoId){
 await tx.$queryRaw`SELECT "id" FROM "organizacoes" WHERE "id"=${organizacaoId} FOR UPDATE`;
}
export async function lerCapacidade(db,{organizacaoId,empresaId}){
 const modulo=await db.moduloOrganizacao.findUnique({where:{organizacaoId_modulo:{organizacaoId,modulo:"BANHO_TOSA"}},select:{configuracao:true}});
 const value=modulo?.configuracao?.capacidadeAgendaPorEmpresa?.[empresaId];
 const parsed=capacidadeSchema.safeParse(value);
 return parsed.success?parsed.data:null;
}
export async function candidatosCapacidade(db,{organizacaoId,empresaId}){
 const [equipe,servicos]=await Promise.all([
 db.funcionario.findMany({where:{organizacaoId,status:"ATIVO",empresas:{some:{empresaId,ativo:true}}},select:{id:true,nome:true,funcao:{select:{nome:true}}},orderBy:{nome:"asc"}}),
 db.itemCatalogo.findMany({where:{empresaId,empresa:{organizacaoId},tipo:"SERVICO",ativo:true},select:{id:true,nome:true},orderBy:{nome:"asc"}})]);
 return {equipe,servicos};
}
export async function salvarCapacidade(tx,{organizacaoId,empresaId,dados}){
 await lockAgenda(tx,organizacaoId);
 await tx.$queryRaw`SELECT "organizacaoId" FROM "modulos_organizacao" WHERE "organizacaoId"=${organizacaoId} AND "modulo"='BANHO_TOSA' FOR UPDATE`;
 const modulo=await tx.moduloOrganizacao.findUnique({where:{organizacaoId_modulo:{organizacaoId,modulo:"BANHO_TOSA"}}});
 if(!modulo)throw Error("CAPACIDADE_NAO_CONFIGURADA");
 const candidatos=await candidatosCapacidade(tx,{organizacaoId,empresaId});
 if(dados.equipe.some(e=>!candidatos.equipe.some(c=>c.id===e.id))||dados.servicos.some(s=>!candidatos.servicos.some(c=>c.id===s.id)))throw Error("CAPACIDADE_CONFIG_INVALIDA");
 const config=modulo.configuracao&&typeof modulo.configuracao==="object"&&!Array.isArray(modulo.configuracao)?modulo.configuracao:{};
 await tx.moduloOrganizacao.update({where:{organizacaoId_modulo:{organizacaoId,modulo:"BANHO_TOSA"}},data:{configuracao:{...config,capacidadeAgendaPorEmpresa:{...config.capacidadeAgendaPorEmpresa,[empresaId]:dados}}}});
 return dados;
}
const activeStatus={notIn:["CANCELADO","FALTOU","CONCLUIDO"]};
function recursos(config,ids,legacy=false){
 const result=new Set();
 for(const id of ids){
  const row=config.servicos.find(s=>s.id===id);
  if(!row){if(!legacy)throw Error("SERVICO_SEM_CAPACIDADE");result.add("BANHO");result.add("TOSA");result.add("OUTRO");}
  else row.recursos.forEach(x=>result.add(x));
 }
 if(!ids.length&&legacy)return new Set(["BANHO","TOSA","OUTRO"]);
 return result;
}
/** Reserve one actual employee for the entire appointment and conservatively
 * reserve each equipment type used throughout it. Old unassigned appointments
 * remain intact but subtract from the pool; no overbooking by omission. */
export async function reservarCapacidade(tx,{organizacaoId,empresaId,petId,profissionalId,inicio,fim,itemIds,ignorarId=null}){
 if(!Number.isFinite(inicio.getTime())||!Number.isFinite(fim.getTime())||fim<=inicio)throw Error("PERIODO_INVALIDO");
 await lockAgenda(tx,organizacaoId);
 const config=await lerCapacidade(tx,{organizacaoId,empresaId});
 if(!config)throw Error("CAPACIDADE_NAO_CONFIGURADA");
 const required=recursos(config,itemIds);
 const {equipe}=await candidatosCapacidade(tx,{organizacaoId,empresaId});
 const active=new Set(equipe.map(e=>e.id));
 const qualified=config.equipe.filter(e=>active.has(e.id)&&[...required].every(s=>e.habilidades.includes(s)));
 if(!qualified.length)throw Error("CAPACIDADE_EQUIPE_INSUFICIENTE");
 if(profissionalId&&!qualified.some(e=>e.id===profissionalId))throw Error("PROFISSIONAL_SEM_CAPACIDADE");
 const rows=await tx.agendamentoBanhoTosa.findMany({where:{empresa:{organizacaoId},status:activeStatus,inicio:{lt:fim},fim:{gt:inicio},...(ignorarId?{id:{not:ignorarId}}:{}),OR:[{empresaId},{profissionalId:{in:qualified.map(e=>e.id)}},{petId}]},select:{empresaId:true,petId:true,profissionalId:true,inicio:true,fim:true,itens:{select:{itemCatalogoId:true}}}});
 if(rows.some(r=>r.petId===petId))throw Error("PET_HORARIO_OCUPADO");
 const local=rows.filter(r=>r.empresaId===empresaId);
 // Count actual overlapping segments, not appointments in unrelated portions of the interval.
 const instants=[inicio.getTime(),...local.map(r=>r.inicio.getTime()).filter(x=>x>inicio.getTime()&&x<fim.getTime())];
 for(const at of instants){
  const concurrent=local.filter(r=>r.inicio.getTime()<=at&&r.fim.getTime()>at);
  const occupied=concurrent.map(r=>recursos(config,r.itens.map(i=>i.itemCatalogoId),true));
  if(required.has("BANHO")&&occupied.filter(r=>r.has("BANHO")).length>=config.banheiras)throw Error("CAPACIDADE_BANHEIRAS");
  if(required.has("TOSA")&&occupied.filter(r=>r.has("TOSA")).length>=config.mesas)throw Error("CAPACIDADE_MESAS");
 }
 const busy=new Set(rows.map(r=>r.profissionalId).filter(Boolean));
 const free=qualified.filter(e=>!busy.has(e.id));
 // Legacy unassigned slots: pessimistically reserve a qualified worker for each.
 const unknown=local.filter(r=>!r.profissionalId).length;
 if(free.length<=unknown||profissionalId&&!free.some(e=>e.id===profissionalId))throw Error("HORARIO_INDISPONIVEL");
 return profissionalId||free.sort((a,b)=>a.id.localeCompare(b.id))[0].id;
}
