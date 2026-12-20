import { test } from "node:test";
import assert from "node:assert/strict";
import { validateAttachmentContent, privateAttachmentId, MAX_ATTACHMENT_BYTES } from "../src/modules/banho-tosa/grooming-attachment.js";

test("grooming files accept the four intended content signatures", () => {
  for (const [mimeType, hex] of [["image/jpeg","ffd8ff"],["image/png","89504e470d0a1a0a"],["image/webp","524946460000000057454250"],["application/pdf","255044462d"]]) {
    const body = Buffer.from(hex,"hex");
    assert.equal(validateAttachmentContent({mimeType,base64:body.toString("base64")}),body.length);
  }
});
test("rejects forged MIME, HTML/SVG, malformed base64 and oversized files", () => {
  for (const mimeType of ["image/png","image/svg+xml","text/html","application/pdf"]) assert.throws(()=>validateAttachmentContent({mimeType,base64:Buffer.from("<html>fake</html>").toString("base64")}),/TIPO_ARQUIVO/);
  for (const base64 of ["","!!!=","xx==","data:image/png;base64,abcd"]) assert.throws(()=>validateAttachmentContent({mimeType:"image/png",base64}),/BASE64/);
  assert.throws(()=>validateAttachmentContent({mimeType:"image/png",base64:Buffer.alloc(MAX_ATTACHMENT_BYTES+1).toString("base64")}),/MUITO_GRANDE/);
});
test("private references are not URLs or arbitrary identifiers",()=>{
  const id="12345678-1234-1234-1234-123456789abc";
  assert.equal(privateAttachmentId("pointvet-private:"+id),id);
  for(const value of ["https://example.test/"+id,"pointvet-private:fake","pointvet-private:"+id+"/extra",null])assert.equal(privateAttachmentId(value),null);
});
