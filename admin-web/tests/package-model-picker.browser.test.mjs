import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "vite";

test("package modal: real Chromium model switching preserves tutor, pet and updates credits and price", {timeout:90000}, async t=>{
 const browser=process.env.CHROME_BIN||["google-chrome","google-chrome-stable","chromium","chromium-browser"].find(cmd=>spawnSync("which",[cmd]).status===0);
 assert(browser,"Chrome/Chromium is required for this regression test");
 const server=await createServer({server:{host:"127.0.0.1",port:0,strictPort:true},logLevel:"error"});
 t.after(()=>server.close());
 await server.listen();
 const port=server.httpServer.address().port;
 const profile=await mkdtemp(join(tmpdir(),"pointvet-package-browser-"));
 const chrome=spawn(browser,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+profile,"--window-size=1280,760","about:blank"],{stdio:["ignore","ignore","pipe"]});
 let stderr="";
 chrome.stderr.on("data",data=>{stderr=(stderr+data).slice(-5000)});
 t.after(async()=>{chrome.kill(); await delay(400);await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});});
 const waitFor=async(fn,label,timeout=20000)=>{
  const end=Date.now()+timeout;
  while(Date.now()<end){try{const value=await fn();if(value)return value;}catch{}await delay(150);}
  throw Error("Timeout: "+label+" "+stderr);
 };
 const debugPort=await waitFor(async()=>Number((await readFile(join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0]),"Chrome DevTools");
 const page=await waitFor(async()=> (await (await fetch("http://127.0.0.1:"+debugPort+"/json/list")).json()).find(p=>p.type==="page"),"Chrome tab");
 const socket=new WebSocket(page.webSocketDebuggerUrl);
 t.after(()=>socket.close());
 await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
 let seq=0;
 const pending=new Map();
 socket.addEventListener("message",event=>{const message=JSON.parse(event.data);if(!message.id)return;const entry=pending.get(message.id);if(!entry)return;pending.delete(message.id);if(message.error)entry.reject(Error(JSON.stringify(message.error)));else entry.resolve(message.result);});
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 await cdp("Page.navigate",{url:"http://127.0.0.1:"+port+"/tests/fixtures/package-model-picker.html"});
 const result=await waitFor(async()=>{
  const response=await cdp("Runtime.evaluate",{expression:"({status:document.documentElement.dataset.packagePickerTest,error:document.documentElement.dataset.packagePickerError})",returnByValue:true});
  const result=response.result?.value;return result?.status?result:null;
 },"browser regression result",45000);
 assert.equal(result.status,"pass",result.error||"Unknown browser failure");
});
