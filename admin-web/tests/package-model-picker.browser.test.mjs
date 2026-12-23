import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "vite";

async function runBrowser(t, {fixture, dataset, errorKey, width=1280, height=760, timezone}) {
 const browser=process.env.CHROME_BIN||["google-chrome","google-chrome-stable","chromium","chromium-browser"].find(cmd=>spawnSync("which",[cmd]).status===0);
 assert(browser,"Chrome/Chromium is required for this regression test");
 const server=await createServer({server:{host:"127.0.0.1",port:0,strictPort:true},logLevel:"error"});
 t.after(()=>server.close());
 await server.listen();
 const port=server.httpServer.address().port;
 const profile=await mkdtemp(join(tmpdir(),"pointvet-package-browser-"));
 const chrome=spawn(browser,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+profile,"--window-size="+width+","+height,"about:blank"],{stdio:["ignore","ignore","pipe"]});
 let stderr="";
 chrome.stderr.on("data",data=>{stderr=(stderr+data).slice(-5000)});
 t.after(async()=>{chrome.kill(); await delay(400);await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});});
 const waitFor=async(fn,label,timeout=20000)=>{
  const end=Date.now()+timeout;
  while(Date.now()<end){try{const value=await fn();if(value)return value;}catch{}await delay(150);}
  throw Error("Timeout: "+label+" "+stderr);
 };
 const debugPort=await waitFor(async()=>Number((await readFile(join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0]),"Chrome DevTools",35000);
 const page=await waitFor(async()=> (await (await fetch("http://127.0.0.1:"+debugPort+"/json/list")).json()).find(p=>p.type==="page"),"Chrome tab");
 const socket=new WebSocket(page.webSocketDebuggerUrl);
 t.after(()=>socket.close());
 await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
 let seq=0;
 const pending=new Map();
 socket.addEventListener("message",event=>{const message=JSON.parse(event.data);if(!message.id)return;const entry=pending.get(message.id);if(!entry)return;pending.delete(message.id);if(message.error)entry.reject(Error(JSON.stringify(message.error)));else entry.resolve(message.result);});
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
 if(timezone)await cdp("Emulation.setTimezoneOverride",{timezoneId:timezone});
 await cdp("Page.navigate",{url:"http://127.0.0.1:"+port+"/tests/fixtures/"+fixture+".html"});
 const result=await waitFor(async()=>{
  const response=await cdp("Runtime.evaluate",{expression:`({status:document.documentElement.dataset[${JSON.stringify(dataset)}],error:document.documentElement.dataset[${JSON.stringify(errorKey)}]})`,returnByValue:true});
  const result=response.result?.value;return result?.status?result:null;
 },"browser regression result",45000);
 assert.equal(result.status,"pass",result.error||"Unknown browser failure");
}
test("package modal: real Chromium model switching preserves tutor, pet and updates credits and price", {timeout:90000}, t=>runBrowser(t,{fixture:"package-model-picker",dataset:"packagePickerTest",errorKey:"packagePickerError"}));
test("grooming and package redesign: desktop modal flow and calendar", {timeout:90000}, t=>runBrowser(t,{fixture:"grooming-redesign",dataset:"careTest",errorKey:"careError"}));
test("grooming and package redesign: mobile modal flow and calendar", {timeout:90000}, t=>runBrowser(t,{fixture:"grooming-redesign",dataset:"careTest",errorKey:"careError",width:390,height:844}));

test("customer workspace: desktop directory, profile tabs and CEP editing", {timeout:90000}, t=>runBrowser(t,{fixture:"client-redesign",dataset:"clientTest",errorKey:"clientError"}));
test("customer workspace: mobile drawer and CEP editing", {timeout:90000}, t=>runBrowser(t,{fixture:"client-redesign",dataset:"clientTest",errorKey:"clientError",width:390,height:844}));

test("pet directory: desktop drawer, searchable tutor, quick registration and preserved clinical data", {timeout:90000}, t=>runBrowser(t,{fixture:"pets-redesign",dataset:"petsTest",errorKey:"petsError"}));
test("pet directory: mobile drawer and nested registration", {timeout:90000}, t=>runBrowser(t,{fixture:"pets-redesign",dataset:"petsTest",errorKey:"petsError",width:390,height:844}));

test("catalog: desktop drawers, pricing, filters and preserved product/service configuration", {timeout:90000}, t=>runBrowser(t,{fixture:"catalog-redesign",dataset:"catalogTest",errorKey:"catalogError"}));
test("catalog: mobile drawers, pricing and history", {timeout:90000}, t=>runBrowser(t,{fixture:"catalog-redesign",dataset:"catalogTest",errorKey:"catalogError",width:390,height:844}));

test("stock: desktop directory, filters, lot details, entry, adjustment, supplier, inventory and cancellation", {timeout:90000}, t=>runBrowser(t,{fixture:"stock-redesign",dataset:"stockTest",errorKey:"stockError",timezone:"America/Sao_Paulo"}));
test("stock: mobile directory, drawers and multi-field entry without overflow", {timeout:90000}, t=>runBrowser(t,{fixture:"stock-redesign",dataset:"stockTest",errorKey:"stockError",timezone:"America/Sao_Paulo",width:390,height:844}));

test("employees: desktop directory, role management, company links, employee edits and isolated journeys", {timeout:90000}, t=>runBrowser(t,{fixture:"employees-redesign",dataset:"employeeTest",errorKey:"employeeError",timezone:"America/Sao_Paulo"}));
test("employees: mobile drawers, readable weekly schedule and permissions", {timeout:90000}, t=>runBrowser(t,{fixture:"employees-redesign",dataset:"employeeTest",errorKey:"employeeError",timezone:"America/Sao_Paulo",width:390,height:844}));
test("time clock: desktop daily punches, monthly detail and adjustment approval", {timeout:90000}, t=>runBrowser(t,{fixture:"timeclock-redesign",dataset:"pointTest",errorKey:"pointError",timezone:"America/Sao_Paulo"}));
test("time clock: mobile daily punches, monthly detail and adjustment approval", {timeout:90000}, t=>runBrowser(t,{fixture:"timeclock-redesign",dataset:"pointTest",errorKey:"pointError",timezone:"America/Sao_Paulo",width:390,height:844}));
test("clinical workspace: desktop route, autosave, legacy notes, attachments, history and finalization", {timeout:90000}, t=>runBrowser(t,{fixture:"consultorio-workspace",dataset:"clinicTest",errorKey:"clinicError"}));
test("clinical workspace: mobile no overflow and clinical write flow", {timeout:90000}, t=>runBrowser(t,{fixture:"consultorio-workspace",dataset:"clinicTest",errorKey:"clinicError",width:390,height:844}));
test("clinical issuance: desktop preview, edit, issue, two print copies and custom type", {timeout:90000}, t=>runBrowser(t,{fixture:"clinical-issuance",dataset:"issueTest",errorKey:"issueError"}));
test("clinical issuance: mobile preview and document modal without overflow", {timeout:90000}, t=>runBrowser(t,{fixture:"clinical-issuance",dataset:"issueTest",errorKey:"issueError",width:390,height:844}));
test("clinical applications: desktop lot selection, scheduling and quick product category", {timeout:90000}, t=>runBrowser(t,{fixture:"clinical-applications",dataset:"applicationTest",errorKey:"applicationError"}));
test("clinical applications: mobile modal and quick registration without overflow", {timeout:90000}, t=>runBrowser(t,{fixture:"clinical-applications",dataset:"applicationTest",errorKey:"applicationError",width:390,height:844}));
test("clinical services: desktop service filtering, lost-response retry, exam results and procedure quantity", {timeout:90000}, t=>runBrowser(t,{fixture:"clinical-services",dataset:"serviceTest",errorKey:"serviceError"}));
test("clinical services: mobile catalog and modals without overflow", {timeout:90000}, t=>runBrowser(t,{fixture:"clinical-services",dataset:"serviceTest",errorKey:"serviceError",width:390,height:844}));
test("clinical visual agenda: desktop day/week/month, confirmation, configuration, block and booking",{timeout:90000},t=>runBrowser(t,{fixture:"clinical-agenda",dataset:"agendaTest",errorKey:"agendaError",timezone:"America/Sao_Paulo"}));
test("clinical visual agenda: mobile calendar and modals without page overflow",{timeout:90000},t=>runBrowser(t,{fixture:"clinical-agenda",dataset:"agendaTest",errorKey:"agendaError",timezone:"America/Sao_Paulo",width:390,height:844}));
test("pet clinical hub: desktop history, safe patient preselection, weights, notes and explicit grooming company switch",{timeout:90000},t=>runBrowser(t,{fixture:"clinical-pet-hub",dataset:"petHubTest",errorKey:"petHubError",timezone:"America/Sao_Paulo"}));
test("pet clinical hub: mobile shortcuts, patient context and modals without overflow",{timeout:90000},t=>runBrowser(t,{fixture:"clinical-pet-hub",dataset:"petHubTest",errorKey:"petHubError",timezone:"America/Sao_Paulo",width:390,height:844}));
test("finance redesign: desktop quick categories, clients, suppliers, settlement, reconciliation and scoped permission",{timeout:90000},t=>runBrowser(t,{fixture:"finance-redesign",dataset:"financeTest",errorKey:"financeError",timezone:"America/Sao_Paulo"}));
test("finance redesign: mobile forms, nested registries, filters and safe payment flows",{timeout:90000},t=>runBrowser(t,{fixture:"finance-redesign",dataset:"financeTest",errorKey:"financeError",timezone:"America/Sao_Paulo",width:390,height:844}));
test("reports redesign: desktop filters, consolidated totals, ranking, CSV and failures",{timeout:90000},t=>runBrowser(t,{fixture:"reports-redesign",dataset:"reportTest",errorKey:"reportError",timezone:"America/Sao_Paulo"}));
test("reports redesign: mobile seven tabs and responsive filters, search, CSV, company switching",{timeout:90000},t=>runBrowser(t,{fixture:"reports-redesign",dataset:"reportTest",errorKey:"reportError",timezone:"America/Sao_Paulo",width:390,height:844}));

test("support center: desktop customer inbox, chat, status and platform console, organization isolation", {timeout:90000}, t=>runBrowser(t,{fixture:"support-redesign",dataset:"supportTest",errorKey:"supportError",timezone:"America/Sao_Paulo"}));
test("support center: mobile conversation navigation, modal, no overflow and scoped operations", {timeout:90000}, t=>runBrowser(t,{fixture:"support-redesign",dataset:"supportTest",errorKey:"supportError",timezone:"America/Sao_Paulo",width:390,height:844}));


test("fiscal and settings: desktop logo upload, retry, all tabs, fiscal forms and permissions",{timeout:90000},t=>runBrowser(t,{fixture:"administration-redesign",dataset:"adminTest",errorKey:"adminError"}));
test("fiscal and settings: mobile logo upload, tabs, dialogs and responsive layout",{timeout:90000},t=>runBrowser(t,{fixture:"administration-redesign",dataset:"adminTest",errorKey:"adminError",width:390,height:844}));

test("password recovery: login link, request, fragment removal and matching passwords", {timeout:90000}, t=>runBrowser(t,{fixture:"password-recovery",dataset:"recoveryTest",errorKey:"recoveryError"}));
test("password recovery: mobile without overflow", {timeout:90000}, t=>runBrowser(t,{fixture:"password-recovery",dataset:"recoveryTest",errorKey:"recoveryError",width:390,height:844}));
