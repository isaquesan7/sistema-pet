export const PRIVATE_ATTACHMENT_PREFIX = "pointvet-private:";
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export function privateAttachmentId(url) {
  const match = /^pointvet-private:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(url || "");
  return match?.[1] || null;
}

export function validateAttachmentContent({ base64, mimeType }) {
  if (typeof base64 !== "string" || !base64.length || base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error("ARQUIVO_BASE64_INVALIDO");
  if (base64.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4) throw new Error("ARQUIVO_MUITO_GRANDE");
  const body = Buffer.from(base64, "base64");
  if (body.toString("base64") !== base64) throw new Error("ARQUIVO_BASE64_INVALIDO");
  if (body.length > MAX_ATTACHMENT_BYTES) throw new Error("ARQUIVO_MUITO_GRANDE");
  const starts = (hex) => body.subarray(0, hex.length / 2).equals(Buffer.from(hex, "hex"));
  const valid = {
    "image/jpeg": () => starts("ffd8ff"),
    "image/png": () => starts("89504e470d0a1a0a"),
    "image/webp": () => body.length >= 12 && body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP",
    "application/pdf": () => starts("255044462d"),
  }[mimeType];
  if (!valid || !valid()) throw new Error("TIPO_ARQUIVO_NAO_PERMITIDO");
  return body.length;
}
