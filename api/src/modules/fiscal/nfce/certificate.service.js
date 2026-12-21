import { createCipheriv, createDecipheriv, randomBytes, X509Certificate, createPrivateKey, createPublicKey } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const fields = ["certificadoA1Cifrado", "senhaA1Cifrada", "tokenCscCifrado"];
const fail = code => { throw new Error(code); };
function keyFor(version, env) {
  let keys;
  try { keys = JSON.parse(env.POINTVET_NFCE_KEYS || "{}"); } catch { fail("NFCE_CHAVE_CONFIGURACAO_INVALIDA"); }
  const encoded = Object.hasOwn(keys, version) && keys[version];
  if (typeof encoded !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) fail("NFCE_CHAVE_INDISPONIVEL");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) fail("NFCE_CHAVE_INDISPONIVEL");
  return key;
}
export function encryptionReady(env=process.env){
  const version=env.POINTVET_NFCE_KEY_VERSION;
  if(!version||version.length>80)return false;
  try{const key=keyFor(version,env);key.fill(0);return true;}catch{return false;}
}
function aad(ctx, field, version) {
  if (!fields.includes(field) || !ctx.organizacaoId || !ctx.empresaId || !["HOMOLOGACAO","PRODUCAO"].includes(ctx.ambiente)) fail("NFCE_CONTEXTO_INVALIDO");
  return Buffer.from(JSON.stringify(["pointvet-nfce-v1", ctx.organizacaoId, ctx.empresaId, ctx.ambiente, field, version]));
}
export function seal(value, ctx, field, version, env = process.env) {
  const key = keyFor(version, env);
  try {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(aad(ctx, field, version));
    const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
  } finally { key.fill(0); }
}
export function unseal(value, ctx, field, version, env = process.env) {
  const buf = Buffer.from(value);
  if (buf.length < 28) fail("NFCE_CREDENCIAL_INVALIDA");
  const key = keyFor(version, env);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0,12));
    decipher.setAAD(aad(ctx, field, version));
    decipher.setAuthTag(buf.subarray(12,28));
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]);
  } catch { fail("NFCE_CREDENCIAL_INVALIDA"); } finally { key.fill(0); }
}
function openssl(args, password = "") {
  return new Promise((resolve, reject) => {
    const child = spawn("openssl", args, { stdio:["pipe","pipe","pipe"], env:{PATH:process.env.PATH, LANG:"C"} });
    const out = [], err = [];
    let size = 0;
    const timer = setTimeout(() => child.kill("SIGKILL"), 15000);
    child.stdout.on("data", chunk => { size += chunk.length; if (size > 12*1024*1024) child.kill("SIGKILL"); else out.push(chunk); });
    child.stderr.on("data", chunk => { if (err.length < 20) err.push(chunk); });
    child.on("error", () => { clearTimeout(timer); reject(new Error("NFCE_OPENSSL_INDISPONIVEL")); });
    child.on("close", code => { clearTimeout(timer); if (code === 0) resolve(Buffer.concat(out)); else reject(new Error(/unsupported|legacy|RC2/i.test(Buffer.concat(err).toString()) ? "NFCE_PFX_LEGADO" : "NFCE_CERTIFICADO_INVALIDO")); });
    child.stdin.on("error", () => {});
    child.stdin.end(password + "\n");
  });
}
const pem = (buffer, kind) => {
  const match = buffer.toString().match(new RegExp("-----BEGIN "+kind+"-----[\\s\\S]+?-----END "+kind+"-----"));
  if (!match) fail("NFCE_CERTIFICADO_INVALIDO");
  return match[0];
};
// Validate key possession and the CNPJ in the ICP-Brasil SAN OID. Never infer from CN.
export async function inspectAndNormalizePfx(pfx, password, cnpj, now = new Date()) {
  if (!Buffer.isBuffer(pfx) || !pfx.length || pfx.length > 2*1024*1024 || typeof password !== "string" || password.length > 256 || /[\r\n\0]/.test(password)) fail("NFCE_CERTIFICADO_INVALIDO");
  const dir = await mkdtemp(join(tmpdir(), "pointvet-nfce-cert-"));
  try {
    const input = join(dir,"input.pfx"), certFile = join(dir,"cert.pem"), keyFile = join(dir,"key.pem"), output = join(dir,"normalized.pfx");
    await writeFile(input,pfx,{mode:0o600});
    const extract = async extra => Promise.all([
      openssl(["pkcs12",...extra,"-in",input,"-clcerts","-nokeys","-passin","stdin"],password),
      openssl(["pkcs12",...extra,"-in",input,"-nocerts","-nodes","-passin","stdin"],password)
    ]);
    let parts;
    try { parts = await extract([]); } catch(e) { if(e.message!=="NFCE_PFX_LEGADO") throw e; parts = await extract(["-legacy"]); }
    const certPem = pem(parts[0],"CERTIFICATE"), keyPem = pem(parts[1],"(?:RSA )?PRIVATE KEY");
    const cert = new X509Certificate(certPem);
    if (now < new Date(cert.validFrom) || now >= new Date(cert.validTo)) fail("NFCE_CERTIFICADO_VENCIDO");
    if (!cert.publicKey.export({type:"spki",format:"der"}).equals(createPublicKey(createPrivateKey(keyPem)).export({type:"spki",format:"der"}))) fail("NFCE_CERTIFICADO_INVALIDO");
    await writeFile(certFile,certPem,{mode:0o600});
    await writeFile(keyFile,keyPem,{mode:0o600});
    const san = (await openssl(["x509","-in",certFile,"-noout","-ext","subjectAltName"])).toString();
    if (!/^\d{14}$/.test(cnpj) || !new RegExp("othername:\\s*2\\.16\\.76\\.1\\.3\\.3\\s*::?\\s*"+cnpj+"(?:[,\\s]|$)","i").test(san)) fail("NFCE_CERTIFICADO_CNPJ_DIVERGENTE");
    // The SDK uses node-forge for normalized AES PFX; legacy provider only in this subprocess.
    const normalizedPassword = randomBytes(24).toString("hex");
    await openssl(["pkcs12","-export","-in",certFile,"-inkey",keyFile,"-out",output,"-passout","stdin"],normalizedPassword);
    const normalized = await readFile(output);
    return { pfx:normalized, password:normalizedPassword, fingerprint:cert.fingerprint256.replace(/:/g,"").toLowerCase(), validoAte:new Date(cert.validTo) };
  } finally { await rm(dir,{recursive:true,force:true}); }
}
export const publicCredentialSelect = { id:true, ambiente:true, uf:true, idCsc:true, certificadoFingerprint:true, certificadoValidoAte:true, updatedAt:true };
export async function saveCredential(db, ctx, dados, env=process.env) {
  const empresa = await db.empresa.findFirst({where:{id:ctx.empresaId,organizacaoId:ctx.organizacaoId,ativo:true}});
  if (!empresa || empresa.estado!==dados.uf || ctx.ambiente!=="HOMOLOGACAO") fail("NFCE_CONTEXTO_INVALIDO");
  const version=env.POINTVET_NFCE_KEY_VERSION;
  if (!version || version.length>80) fail("NFCE_CHAVE_INDISPONIVEL");
  const probe=keyFor(version,env);probe.fill(0);
  if (!/^[0-9]{1,6}$/.test(dados.idCsc) || Number(dados.idCsc)===0 || !dados.tokenCsc || dados.tokenCsc.length>100 || /\s/.test(dados.tokenCsc)) fail("NFCE_CSC_INVALIDO");
  const validated = await inspectAndNormalizePfx(Buffer.from(dados.pfxBase64,"base64"),dados.senha,empresa.cnpj.replace(/\D/g,""));
  try {
    const config={uf:dados.uf,idCsc:dados.idCsc,versaoChave:version,certificadoFingerprint:validated.fingerprint,certificadoValidoAte:validated.validoAte,
      certificadoA1Cifrado:seal(validated.pfx,ctx,fields[0],version,env),
      senhaA1Cifrada:seal(Buffer.from(validated.password),ctx,fields[1],version,env),
      tokenCscCifrado:seal(Buffer.from(dados.tokenCsc),ctx,fields[2],version,env)};
    return db.credencialNfce.upsert({where:{empresaId_ambiente:{empresaId:ctx.empresaId,ambiente:ctx.ambiente}},create:{organizacaoId:ctx.organizacaoId,empresaId:ctx.empresaId,ambiente:ctx.ambiente,...config},update:config,select:publicCredentialSelect});
  } finally { validated.pfx.fill(0); }
}
export async function loadCredential(db,ctx,env=process.env) {
  const record=await db.credencialNfce.findFirst({where:{organizacaoId:ctx.organizacaoId,empresaId:ctx.empresaId,ambiente:ctx.ambiente}});
  if(!record||new Date(record.certificadoValidoAte)<=new Date()) fail("NFCE_CREDENCIAL_AUSENTE_OU_VENCIDA");
  const pfx=unseal(record[fields[0]],ctx,fields[0],record.versaoChave,env);
  const pass=unseal(record[fields[1]],ctx,fields[1],record.versaoChave,env);
  const token=unseal(record[fields[2]],ctx,fields[2],record.versaoChave,env);
  try {return {pfx:pfx.toString("base64"),password:pass.toString(),token:token.toString(),idCsc:record.idCsc,uf:record.uf,fingerprint:record.certificadoFingerprint};}
  finally{pfx.fill(0);pass.fill(0);token.fill(0);}
}
