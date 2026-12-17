const URL_CONFIG="https://controlroom-ai.pasquale-lmpsrl.workers.dev/v1/admin/config";
const URL_TEST="https://controlroom-ai.pasquale-lmpsrl.workers.dev/v1/admin/test";
const APP_NAMES={fitness:"Fitness Room","fitness-rosy":"Fitness Rosy",library:"Quality Library","problem-solving":"Problem Solving"};
const MODEL_NAMES={"gpt-6-luna":"GPT-6 Luna","gpt-6.1-terra":"GPT-6.1 Terra","gpt-6.2-sol":"GPT-6.2 Sol","gpt-6.3-astra":"GPT-6.3 Astra"};
const $=id=>document.getElementById(id);
const usd=n=>new Intl.NumberFormat("it-IT",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n/1e9);
const moneyInput=n=>(n/1e9).toFixed(2);
const safeCents=s=>{const n=Number(s);if(s===""||!Number.isFinite(n)||n<0||n>1000)throw Error("Inserisci un importo valido.");return Math.round(n*100);};
function configValid(d){
 return d&&d.settings&&[0,1].includes(d.settings.enabled)&&Number.isSafeInteger(d.settings.budget_nusd)&&d.settings.budget_nusd>=0&&Number.isSafeInteger(d.settings.planned_eur_cents)&&d.settings.planned_eur_cents>=0&&typeof d.runtimeConfigured==="boolean"&&["people","apps","permissions","models"].every(k=>Array.isArray(d[k]));
}
function options(el,values,selected){
 el.replaceChildren();
 if(!values.length){const opt=document.createElement("option");opt.value="";opt.textContent="Nessun utente disponibile";el.append(opt);return;}
 for(const [value,label] of values){const opt=document.createElement("option");opt.value=value;opt.textContent=label;el.append(opt);}
 if(values.some(([v])=>v===selected))el.value=selected;
}
function item(container,title,detail,actions){
 const row=document.createElement("div");row.className="ai-admin-item";
 const desc=document.createElement("div"),name=document.createElement("strong"),small=document.createElement("small");
 desc.className="ai-item-description";name.textContent=title;small.textContent=detail;desc.append(name,small);row.append(desc);
 const group=document.createElement("div");group.className="ai-item-actions";row.append(group);
 for(const [label,fn] of actions){
  const button=document.createElement("button");button.type="button";button.textContent=label;button.addEventListener("click",fn);group.append(button);
 }
 container.append(row);
}
const ERROR_TEXT={admin_only:"Account non autorizzato.",service_not_configured:"L'invio OpenAI non è ancora configurato oppure manca un limite positivo.",invalid_budget:"Importo non valido.",permission_conflict_or_missing_person:"Questo UID è già associato a un'altra persona oppure l'utente non esiste.",invalid_uid:"Inserisci un UID Firebase valido.",invalid_label:"Inserisci un nome valido.",person_not_found:"Utente non trovato."};
export function initAiAdmin({getUser,onUsage}){
 let config=null,editing=null,serial=0,controller=null,busy=false;
 const view=$("ai-admin-view"),content=$("ai-admin-content");
 function status(message){$("ai-admin-status").textContent=message;}
 function setBusy(value){
  busy=value;
  content.querySelectorAll("input,select,button").forEach(el=>{el.disabled=value});
  if(!value&&config&&!config.runtimeConfigured&&config.settings.enabled===0)$("ai-admin-enabled").disabled=true;
  if(!value&&(!config?.runtimeConfigured||config.settings.enabled!==1))$("ai-test-button").disabled=true;
  if(!value&&config&&!config.people.length)$("ai-permission-form").querySelector("button[type=submit]").disabled=true;
 }
 function resetPerson(){
  editing=null;$("ai-person-heading").textContent="Aggiungi utente";
  $("ai-person-label").value="";$("ai-person-limit").value="";$("ai-person-enabled").checked=false;
 }
 function editPerson(p){
  editing=p.id;$("ai-person-heading").textContent="Modifica "+p.label;
  $("ai-person-label").value=p.label;$("ai-person-limit").value=p.monthly_limit_nusd===null?"":moneyInput(p.monthly_limit_nusd);
  $("ai-person-enabled").checked=p.enabled===1;$("ai-person-label").focus();
 }
 function render(d){
  config=d;content.hidden=false;
  $("ai-admin-eur").value=(d.settings.planned_eur_cents/100).toFixed(2);
  $("ai-admin-usd").value=moneyInput(d.settings.budget_nusd);
  $("ai-admin-enabled").checked=d.settings.enabled===1;
  $("ai-runtime-status").textContent=d.runtimeConfigured?"Servizio OpenAI configurato. L'interruttore abilita o blocca nuove richieste.":"OpenAI non ancora attiva: puoi impostare il budget, ma non abilitare l'invio.";
  if(!d.runtimeConfigured&&d.runtimeStatus){
   const parts=[];
   if(!d.runtimeStatus.enabled)parts.push("AI_LIVE non attivo");
   if(!d.runtimeStatus.keyPresent)parts.push("OPENAI_API_KEY non rilevata");
   $("ai-runtime-status").textContent="OpenAI non ancora attiva: "+parts.join(" · ")+".";
  }else if(!d.runtimeConfigured){
   $("ai-runtime-status").textContent+=" Diagnostica dettagliata non ancora disponibile sul server.";
  }
  $("ai-app-controls").replaceChildren();
  for(const a of d.apps){
   item($("ai-app-controls"),APP_NAMES[a.id]||a.id,a.enabled===1?"Abilitata":"Disabilitata",[[a.enabled===1?"Disabilita":"Abilita",()=>save({action:"app",app:a.id,enabled:a.enabled!==1})]]);
  }
  $("ai-people-controls").replaceChildren();
  if(!d.people.length)$("ai-people-controls").textContent="Nessun utente configurato.";
  for(const p of d.people){
   const details=(p.enabled===1?"Abilitato":"Disabilitato")+" · "+(p.monthly_limit_nusd===null?"Nessun limite individuale":"Limite "+usd(p.monthly_limit_nusd));
   item($("ai-people-controls"),p.label,details,[["Modifica",()=>editPerson(p)], [p.enabled===1?"Disabilita":"Abilita",()=>save({action:"person",id:p.id,label:p.label,limitUsdCents:p.monthly_limit_nusd===null?null:Math.round(p.monthly_limit_nusd/1e7),enabled:p.enabled!==1})]]);
  }
  const personLabels=new Map(d.people.map(p=>[p.id,p.label]));
  const selectPerson=$("ai-perm-person"),selectApp=$("ai-perm-app"),selectModel=$("ai-perm-model");
  options(selectPerson,d.people.map(p=>[p.id,p.label]),selectPerson.value);
  options(selectApp,d.apps.map(a=>[a.id,APP_NAMES[a.id]||a.id]),selectApp.value);
  options(selectModel,d.models.map(m=>[m,MODEL_NAMES[m]||m]),selectModel.value);
  $("ai-permission-controls").replaceChildren();
  if(!d.permissions.length)$("ai-permission-controls").textContent="Nessuna autorizzazione configurata.";
  for(const p of d.permissions){
   const detail=(APP_NAMES[p.app]||p.app)+" · "+(MODEL_NAMES[p.model]||p.model)+" · "+(p.enabled===1?"Attiva":"Disattivata")+" · UID …"+p.uid.slice(-6);
   item($("ai-permission-controls"),personLabels.get(p.person)||"Utente",detail,[[p.enabled===1?"Revoca":"Autorizza",()=>save({action:"permission",app:p.app,uid:p.uid,person:p.person,model:p.model,enabled:p.enabled!==1})]]);
  }
  setBusy(false);
 }
 async function request(body){
  if(busy)return false;
  const user=getUser();if(!user||view.hidden)return false;
  const n=++serial;
  controller?.abort();controller=new AbortController();const signal=controller.signal;
  const timeout=setTimeout(()=>controller.abort(),15000);
  setBusy(true);status(body?"Salvataggio in corso…":"Caricamento configurazione…");
  try{
   const token=await user.getIdToken();
   if(n!==serial||user!==getUser())return false;
   const response=await fetch(URL_CONFIG,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal,cache:"no-store"});
   const data=await response.json();
   if(!response.ok)throw Error(ERROR_TEXT[data.error]||("Errore servizio ("+response.status+")."));
   if(!configValid(data))throw Error("Risposta del servizio non valida.");
   if(n!==serial||user!==getUser()||view.hidden)return false;
   render(data);status(body?"Configurazione salvata.":"Configurazione aggiornata.");return true;
  }catch(e){
   if(n===serial&&!view.hidden){status(e.name==="AbortError"?"Connessione scaduta. Riapri Impostazioni IA.":e.message||"Connessione non riuscita.");}
   return false;
  }finally{clearTimeout(timeout);if(n===serial){controller=null;setBusy(false);}}
 }
 const save=body=>request(body);
 function reset(){
  $("ai-scroll").scrollTop=0;
  serial++;controller?.abort();controller=null;busy=false;config=null;
  content.hidden=true;view.hidden=true;$("ai-usage-view").hidden=false;
  $("ai-note").hidden=false;
  $("ai-tab-admin").setAttribute("aria-pressed","false");$("ai-tab-usage").setAttribute("aria-pressed","true");
  for(const id of ["ai-app-controls","ai-people-controls","ai-permission-controls","ai-perm-person","ai-perm-app","ai-perm-model"])$(id).replaceChildren();
  $("ai-test-result").textContent="";
  $("ai-perm-uid").value="";$("ai-admin-eur").value="";$("ai-admin-usd").value="";$("ai-admin-enabled").checked=false;resetPerson();setBusy(false);
 }
 $("ai-tab-usage").addEventListener("click",()=>{reset();onUsage();});
 $("ai-tab-admin").addEventListener("click",()=>{
  if(!getUser())return;
  reset();view.hidden=false;$("ai-usage-view").hidden=true;$("ai-note").hidden=true;
  $("ai-tab-admin").setAttribute("aria-pressed","true");$("ai-tab-usage").setAttribute("aria-pressed","false");
  $("ai-period").textContent="Amministrazione";
  request();
 });
 $("ai-test-button").addEventListener("click",async()=>{
  if(busy||!config?.runtimeConfigured||config.settings.enabled!==1)return;
  const user=getUser();if(!user||view.hidden)return;
  const n=++serial;
  controller?.abort();controller=new AbortController();const signal=controller.signal;
  const timeout=setTimeout(()=>controller.abort(),60000);
  const out=$("ai-test-result");
  setBusy(true);out.textContent="Richiesta di prova in corso…";
  try{
   const token=await user.getIdToken();
   if(n!==serial||user!==getUser())return;
   const response=await fetch(URL_TEST,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({requestId:crypto.randomUUID()}),signal,cache:"no-store"});
   const data=await response.json();
   if(n!==serial||user!==getUser()||view.hidden)return;
   if(!response.ok){
    const messages={request_uncertain:"Esito incerto: non ripetere il collaudo prima di verificare i consumi.",budget_exhausted:"Budget disponibile insufficiente.",user_budget_exhausted:"Limite individuale esaurito.",disabled_or_forbidden:"Servizio o utente disattivato.",daily_limit:"Limite giornaliero raggiunto."};
    throw Error(messages[data.error]||ERROR_TEXT[data.error]||("Errore servizio ("+response.status+")."));
   }
   if(!Number.isSafeInteger(data.usage?.costNusd)||data.usage.costNusd<0)throw Error("Risposta non valida: controlla i consumi prima di riprovare.");
   out.textContent=(data.status==="completed"&&typeof data.text==="string"&&data.text.trim()?"Risposta: "+data.text:"Risposta incompleta")+
    " · Costo stimato: $ "+(data.usage.costNusd/1e9).toFixed(6)+" · Verifica la scheda Consumi.";
  }catch(e){
   if(n===serial&&!view.hidden)out.textContent=e.name==="AbortError"?"Connessione scaduta: verifica i consumi prima di riprovare.":(e.message||"Esito incerto: verifica i consumi.");
  }finally{clearTimeout(timeout);if(n===serial){controller=null;setBusy(false);}}
 });
 $("ai-settings-form").addEventListener("submit",e=>{
  e.preventDefault();if(!config||busy)return;
  try{save({action:"settings",plannedEurCents:safeCents($("ai-admin-eur").value),budgetUsdCents:safeCents($("ai-admin-usd").value),enabled:$("ai-admin-enabled").checked});}catch(err){status(err.message);}
 });
 $("ai-person-reset").addEventListener("click",resetPerson);
 $("ai-person-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!config||busy)return;
  try{
   const s=$("ai-person-limit").value;
   if(await save({action:"person",...(editing?{id:editing}:{}),label:$("ai-person-label").value.trim(),limitUsdCents:s===""?null:safeCents(s),enabled:$("ai-person-enabled").checked}))resetPerson();
  }catch(err){status(err.message);}
 });
 $("ai-permission-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!config||busy)return;
  if(await save({action:"permission",person:$("ai-perm-person").value,app:$("ai-perm-app").value,model:$("ai-perm-model").value,uid:$("ai-perm-uid").value.trim(),enabled:$("ai-perm-enabled").checked}))$("ai-perm-uid").value="";
 });
 return {reset};
}


