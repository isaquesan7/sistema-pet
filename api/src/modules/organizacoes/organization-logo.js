import { randomUUID } from "node:crypto";
import { presignObject, storageConfigured } from "../../config/storage.js";
import { validateAttachmentContent } from "../banho-tosa/grooming-attachment.js";

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const LOGO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const logoPath = id => "/api/organizacao/logomarca/" + id;
const logoKey = id => "organizations/brand/" + id;

export function parseLogo(file) {
  if (!file || typeof file !== "object" || Array.isArray(file) ||
      Object.keys(file).some(k => !["mimeType","base64"].includes(k))) throw Error("LOGO_INVALIDA");
  const ext = Object.keys(TYPES).find(key => TYPES[key] === file.mimeType);
  if (!ext || typeof file.base64 !== "string") throw Error("LOGO_INVALIDA");
  if (file.base64.length > Math.ceil(MAX_LOGO_BYTES / 3) * 4) throw Error("LOGO_GRANDE");
  try {
    if (validateAttachmentContent(file) > MAX_LOGO_BYTES) throw Error("LOGO_GRANDE");
  } catch (e) {
    if (e.message === "LOGO_GRANDE") throw e;
    throw Error("LOGO_INVALIDA");
  }
  return { id: randomUUID() + "." + ext, body: Buffer.from(file.base64, "base64"), mimeType: TYPES[ext] };
}

export function publicLogoUrl(id) {
  if (!LOGO_ID.test(id)) throw Error("LOGO_INVALIDA");
  // Never construct persisted URLs from the incoming Host header.
  const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
  const origin = process.env.POINTVET_PUBLIC_API_ORIGIN || (domain ? "https://" + domain : process.env.NODE_ENV === "production" ? "" : "http://localhost:" + (process.env.PORT || 3000));
  if (!origin) throw Error("LOGO_STORAGE");
  const url = new URL(origin);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw Error("LOGO_STORAGE");
  return url.origin + logoPath(id);
}
async function requestObject(id, method, file) {
  if (!storageConfigured()) throw Error("LOGO_STORAGE");
  try {
    const response = await fetch(presignObject({ key: logoKey(id), method, expiresIn: 60 }), {
      method, redirect: "error", signal: AbortSignal.timeout(10000),
      ...(file ? {body: file.body, headers: {"Content-Type":file.mimeType}} : {}),
    });
    if (!response.ok && !(method === "DELETE" && response.status === 404)) throw Error("storage");
    return response;
  } catch { throw Error("LOGO_STORAGE"); }
}

export async function uploadLogo(file) { await requestObject(file.id,"PUT",file); }
export async function removeLogo(file) { await requestObject(file.id,"DELETE"); }

// Only the currently referenced branding object is served. No arbitrary key,
// signed URL, tenant ID or support/clinical attachment is exposed.
export async function readLogo(db,id) {
  const match=LOGO_ID.exec(id);
  if (!match) return null;
  const record=await db.configuracaoOrganizacao.findFirst({
    where:{logoUrl:{endsWith:logoPath(id)}},select:{id:true},
  });
  if (!record) return null;
  const response=await requestObject(id,"GET");
  if (!response.body) throw Error("LOGO_STORAGE");
  const reader=response.body.getReader(), chunks=[]; let total=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_LOGO_BYTES)throw Error("LOGO_STORAGE");chunks.push(value);}
    const body=Buffer.concat(chunks,total);
    const mimeType=TYPES[match[1]];
    try {validateAttachmentContent({base64:body.toString("base64"),mimeType});} catch {throw Error("LOGO_STORAGE");}
    return {body,mimeType};
  } catch(e) {try{await reader.cancel();}catch{}throw e;}
  finally {reader.releaseLock();}
}
