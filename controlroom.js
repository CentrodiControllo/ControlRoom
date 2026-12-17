import {initAiAdmin} from "./ai-admin.js?v=5";

const $ = id => document.getElementById(id);
const statusNames = {todo:"Da fare", doing:"In corso", test:"In test", done:"Fatto"};
const sourceNames = {todo:"ToDo", cases:"Problem Solving", links:"azioni collegate"};
const appUrls = {todo:"https://centrodicontrollo.github.io/ToDoApp/",cases:"https://centrodicontrollo.github.io/AppProblemSolving/"};
const statuses = ["doing","test","todo"];
function isoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value+"T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
const array = value => Array.isArray(value) ? value.filter(item => item && typeof item === "object") : [];
const text = value => typeof value === "string" ? value : "";
const todoKind = "ps_corrective_action_v1";
const allowedUser = "GnC0aNRUGIMyZDkoQ9lQtW0nQPh1";
const firebaseConfig = {
  apiKey: "AIzaSyBmhkKww3N-F4btREviYOcM2Z9mRuHLlcg",
  authDomain: "centrodicontrollo-388ee.firebaseapp.com",
  projectId: "centrodicontrollo-388ee",
  storageBucket: "centrodicontrollo-388ee.firebasestorage.app",
  messagingSenderId: "341704822886",
  appId: "1:341704822886:web:c99034aa0e6918517edda7"
};
const sources = {todo:"loading",cases:"loading",links:"loading"};
const data = {todo:null,cases:[],links:new Map()};
let unsubscribe = [];
let loginGeneration = 0;

function todayRome(now = new Date()) {
  const values = new Intl.DateTimeFormat("it-IT",{
    timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"
  }).formatToParts(now);
  return ["year","month","day"].map(type => values.find(part=>part.type===type).value).join("-");
}

function checkCases(value) {
  if (!value) return [];
  if (typeof value.payload !== "string") throw Error("Archivio non leggibile");
  const parsed = JSON.parse(value.payload);
  if (!Array.isArray(parsed?.cases)) throw Error("Archivio non leggibile");
  return array(parsed.cases);
}

function alarmTime(alarm, settings = {}) {
  const civil = date => Date.parse(date+'T00:00:00Z') / 86400000;
  const monday = date => { const n=civil(date); return n-((n+3)%7+7)%7; };
  let shift=settings.shift==='afternoon'?'afternoon':'morning';
  if(settings.autoShift && isoDate(settings.shiftAnchor) && isoDate(alarm.nextDate)) {
    const diff=Math.round((monday(alarm.nextDate)-monday(settings.shiftAnchor))/7);
    if(Math.abs(diff%2)===1) shift=shift==='morning'?'afternoon':'morning';
  }
  return (alarm.timeMode==='shift'?(shift==='morning'?alarm.morningTime:alarm.afternoonTime):null)||alarm.time||'08:30';
}
function overview(todo, cases, links) {
  const projects = new Map(array(todo?.projects).map(project => [project.id,{
    name:text(project.name),
    color:/^#[0-9a-f]{6}$/i.test(text(project.color))?project.color:""
  }]));
  const tasks = array(todo?.tasks)
    .filter(task => statuses.includes(task.status) && text(task.title).trim())
    .sort((a,b) => statuses.indexOf(a.status)-statuses.indexOf(b.status))
    .map(task => {
      const project = projects.get(task.projectId);
      const phases = array(task.checklist).filter(item=>text(item.id)&&text(item.title).trim()&&["todo","doing","done"].includes(item.status));
      const completed = phases.filter(item=>item.status==="done").length;
      const next = phases.find(item=>item.status==="doing") || phases.find(item=>item.status==="todo");
      return {title:task.title,label:project?.name||sourceNames.todo,color:project?.color,
        status:task.status, ...(phases.length ? {
          checklist:{completed,total:phases.length,phases:phases.map(item=>({title:item.title,status:item.status}))},
          details:next ? (next.status==="doing"?"In corso: ":"Prossima fase: ")+next.title : "",
          taskId:text(task.id)
        } : {})};
    });
  const items = cases.filter(item => item.status !== "Chiuso")
    .sort((a,b) => (b.priority === "Alta")-(a.priority === "Alta") || text(b.date).localeCompare(text(a.date)))
    .map(item => ({title:text(item.title)||"Fascicolo senza titolo",label:sourceNames.cases,
      details:[text(item.status)||"Aperto",text(item.code)].filter(Boolean).join(" · ")}));

  const due = new Map();
  for (const alarm of array(todo?.alerts)) {
    if (isoDate(alarm.nextDate) && text(alarm.title).trim()) {
      const project = projects.get(alarm.projectId);
      due.set("reminder:"+alarm.id,{app:"todo",title:alarm.title,date:alarm.nextDate,color:project?.color||"#7864cf",
        label:alarm.projectId==="__other__"?"Altro":(project?.name||sourceNames.todo),
        details:["Promemoria",alarmTime(alarm,todo?.settings)].filter(Boolean).join(" · ")});
    }
  }
  for (const item of cases) {
    if (item.status === "Chiuso") continue;
    for (const action of array(item.actions)) {
      if (!action.done && isoDate(action.date) && text(action.title).trim()) {
        due.set("ps_action_"+item.id+"_"+action.id,{app:"cases",color:"#279b9e",title:action.title,date:action.date,
          label:sourceNames.cases,details:text(item.title)});
      }
    }
  }
  // Azioni collegate: lo stato e la scadenza del documento dedicato hanno precedenza.
  for (const [id,action] of links) {
    if (action.archived) continue;
    due.delete(id);
    if (action.status !== "done" && isoDate(action.date) && text(action.title).trim()) {
      due.set(id,{app:"cases",color:"#279b9e",title:action.title,date:action.date,
        label:"Azione collegata",details:[text(action.caseTitle),statusNames[action.status]||"Da fare"].filter(Boolean).join(" · ")});
    }
  }
  return {tasks,cases:items,due:[...due.values()].sort((a,b) => a.date.localeCompare(b.date)||a.title.localeCompare(b.title,"it"))};
}

function visibleDate(value) {
  return new Intl.DateTimeFormat("it-IT",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})
    .format(new Date(value+"T12:00:00Z"));
}

const openChecklists = new Set();
function renderPanel(key, rows, dependencies, emptyText) {
  const list = $(key+"-list");
  list.replaceChildren();
  const waiting = dependencies.some(name => sources[name] === "loading");
  const missing = dependencies.filter(name => sources[name] === "error");
  const limited = (key.startsWith("due-") || key.startsWith("tasks-")) ? rows : rows.slice(0,8);
  $(key+"-count").textContent = dependencies.some(name=>sources[name]==="ready") ? String(rows.length) : "";
  $(key+"-message").textContent = [
    waiting ? "Caricamento in corso…" : "",
    missing.length ? "Dati non disponibili: "+missing.map(name=>sourceNames[name]).join(", ")+"." : "",
    !waiting && !missing.length && !rows.length ? emptyText : "",
    rows.length>limited.length ? "Prime "+limited.length+" di "+rows.length+" voci." : ""
  ].filter(Boolean).join(" ");
  const today = todayRome();
  for (const entry of limited) {
    const row = document.createElement("li");
    row.className = "overview-card";
    if (entry.color) {
      row.classList.add("project-colored");
      row.style.setProperty("--project-color",entry.color);
    }
    if (entry.label) {
      const badge = document.createElement("span");
      badge.className = "overview-label";
      badge.textContent = entry.label;
      row.append(badge);
    }
    const title = document.createElement("strong");
    if (entry.checklist && entry.taskId && !document.body.hasAttribute("data-preview")) {
      const link=document.createElement("a");
      const url=new URL(appUrls.todo);
      url.searchParams.set("task",entry.taskId);
      link.href=url.href;
      link.textContent=entry.title;
      link.style.color="inherit";
      title.append(link);
    } else title.textContent = entry.title;
    row.append(title);
    if (entry.checklist) {
      const {completed,total}=entry.checklist;
      const summary=document.createElement("div");
      summary.className="meta";
      summary.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap";
      const progress=document.createElement("progress");
      progress.max=total;progress.value=completed;progress.setAttribute("aria-label","Fasi completate");
      progress.style.cssText="flex:1;min-width:40px;height:7px;accent-color:#27894e";
      const caption=document.createElement("span");
      caption.textContent=completed+"/"+total+" · "+Math.round(completed/total*100)+"%";
      summary.append(progress,caption);row.append(summary);
      const details=document.createElement("details");
      details.className="overview-checklist";
      details.open=openChecklists.has(entry.taskId);
      const toggle=document.createElement("summary");
      toggle.textContent=details.open?"Nascondi checklist":"Mostra checklist";
      details.append(toggle);
      const phases=document.createElement("div");
      phases.className="overview-checklist-phases";
      phases.setAttribute("role","list");
      for(const phase of entry.checklist.phases) {
        const item=document.createElement("div");
        item.className="overview-checklist-phase phase-"+phase.status;
        item.setAttribute("role","listitem");
        const label=document.createElement("span");
        label.className="phase-label";
        label.textContent=phase.title;
        const status=document.createElement("span");
        status.className="phase-status";
        status.textContent={todo:"Da fare",doing:"In corso",done:"✓ Fatto"}[phase.status];
        item.append(label,status);
        phases.append(item);
      }
      details.append(phases);
      details.addEventListener("toggle",()=>{
        if (!details.isConnected) return;
        toggle.textContent=details.open?"Nascondi checklist":"Mostra checklist";
        if(details.open)openChecklists.add(entry.taskId);else openChecklists.delete(entry.taskId);
      });
      row.append(details);
    }
    if (entry.date) {
      const date = document.createElement("time");
      date.className = "date"+(entry.date<today?" overdue":"");
      date.dateTime = entry.date;
      date.textContent = entry.date<today ? "Scaduta · "+visibleDate(entry.date)
        : entry.date===today ? "Oggi" : visibleDate(entry.date);
      row.append(date);
    }
    if (entry.details) {
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = entry.details;
      row.append(meta);
    }
    if (entry.app && !document.body.hasAttribute("data-preview")) {
      const link = document.createElement("a");
      link.className = "source";
      link.href = appUrls[entry.app];
      link.textContent = "Apri " + sourceNames[entry.app] + " ?";
      row.append(link);
    }
    list.append(row);
  }
}

function renderDashboard() {
  const result = overview(data.todo,data.cases,data.links);
  $("tasks-count").textContent = sources.todo === "ready" ? String(result.tasks.length) : "";
  for (const status of statuses) {
    renderPanel("tasks-"+status,result.tasks.filter(task=>task.status===status),["todo"],"Nessuna attività.");
  }
  renderPanel("cases",result.cases,["cases"],"Nessun fascicolo aperto.");
  const today = todayRome();
  const end = new Date(today + "T12:00:00Z");
  end.setUTCDate(end.getUTCDate() + 7);
  const lastDay = end.toISOString().slice(0,10);
  const dependencies = ["links","cases","todo"];
  renderPanel("due-overdue",result.due.filter(entry => entry.date < today),dependencies,"Nessuna scadenza arretrata.");
  renderPanel("due-today",result.due.filter(entry => entry.date === today),dependencies,"Nessuna scadenza oggi.");
  renderPanel("due-week",result.due.filter(entry => entry.date > today && entry.date <= lastDay),dependencies,"Nessuna scadenza nei prossimi 7 giorni.");
}

function stopReading() {
  for (const stop of unsubscribe) stop();
  unsubscribe = [];
  data.todo = null;
  data.cases = [];
  data.links = new Map();
  for (const name of Object.keys(sources)) sources[name] = "loading";
}

async function startControlRoom() {
  $("today-label").textContent = new Intl.DateTimeFormat("it-IT",{
    timeZone:"Europe/Rome",weekday:"long",day:"numeric",month:"long"
  }).format(new Date());

  const [appSdk,authSdk,dbSdk] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js"),
    import("https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js")
  ]);
  const app = appSdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  const db = dbSdk.getFirestore(app);
  const login = $("login");
  login.hidden = false;
  $("account-status").textContent = "Verifica dell’accesso Firebase…";

  authSdk.onAuthStateChanged(auth, user => {
    window.dispatchEvent(new Event("controlroom-ready"));
    const generation = ++loginGeneration;
    stopReading();
    const allowed = user?.uid === allowedUser;
    $("dashboard").hidden = !allowed;
    setAiAccess(allowed, user);
    $("logout").hidden = !user;
    login.hidden = Boolean(user);
    $("account-status").textContent = allowed ? "Accesso effettuato · "+(user.email || "Account Firebase")
      : user ? "Questo account non è autorizzato a leggere il cruscotto."
      : "Accedi con lo stesso account Firebase delle due app.";
    renderDashboard();
    if (!allowed) return;
    const watch = (name,ref,convert) => {
      const fail = () => {
        if (generation !== loginGeneration) return;
        sources[name] = "error";
        renderDashboard();
      };
      unsubscribe.push(dbSdk.onSnapshot(ref,{includeMetadataChanges:true}, snapshot => {
        if (generation !== loginGeneration || snapshot.metadata.fromCache) return;
        try {
          data[name] = convert(snapshot);
          sources[name] = "ready";
          renderDashboard();
        } catch { fail(); }
      },fail));
    };
    watch("todo",dbSdk.doc(db,"control_room","main_data"),s => s.exists()?s.data():null);
    watch("cases",dbSdk.doc(db,"problem_solving",allowedUser),s => checkCases(s.exists()?s.data():null));
    const links = dbSdk.query(dbSdk.collection(db,"control_room"),dbSdk.where("kind","==",todoKind));
    watch("links",links,s => new Map(s.docs.map(doc => [doc.id,doc.data()])));
  }, () => {
    stopReading();
    setAiAccess(false);
    $("dashboard").hidden = true;
    renderDashboard();
    $("retry-connection").hidden = false;
    $("account-status").textContent = "Sessione Firebase non disponibile. Premi Riprova.";
    window.dispatchEvent(new Event("controlroom-unavailable"));
  });

  login.addEventListener("submit",async event => {
    event.preventDefault();
    const {email,password} = login.elements;
    const button = login.querySelector("button");
    button.disabled = true;
    try {
      await authSdk.signInWithEmailAndPassword(auth,email.value.trim(),password.value);
    } catch {
      $("account-status").textContent = "Accesso non riuscito. Controlla email, password e connessione.";
    } finally {
      password.value = "";
      button.disabled = false;
    }
  });
  $("logout").addEventListener("click", async () => {
    try { await authSdk.signOut(auth); }
    catch { $("account-status").textContent = "Uscita non riuscita. Riprova."; }
  });
}


const appearanceKey = "controlroom_appearance_v1";
const appLabels = {todo:"ToDo",cases:"Problem Solving",library:"Quality Library",finance:"FinanceRoom",fitness:"Fitness Room",ai:"Gestione IA"};
const appOrder = Object.keys(appLabels);
const dashboardLabels = {
  dueTitle: ["due-title","Da seguire oggi"],
  overdueTitle: ["due-overdue-title","Scaduti"],
  todayTitle: ["due-today-title","Oggi"],
  weekTitle: ["due-week-title","Prossimi 7 giorni"],
  tasksTitle: ["tasks-title-label","Attività"],
  todoTitle: ["tasks-todo-title","Da fare"],
  doingTitle: ["tasks-doing-title","In corso"],
  testTitle: ["tasks-test-title","In test"],
  casesTitle: ["cases-title","Fascicoli aperti"]
};
const appearanceDefaults = {
  name:"ControlRoom", ...appLabels,
  ...Object.fromEntries(Object.entries(dashboardLabels).map(([key,[,label]]) => [key,label])),
  appOrder, panelOrder:"tasks", accent:"#91dfac", transparency:50, theme:"system"
};
const labelLimits = {
  name:36,
  ...Object.fromEntries(appOrder.map(key => [key,30])),
  ...Object.fromEntries(Object.keys(dashboardLabels).map(key => [key,40]))
};

function normalizeAppearance(value) {
  const clean = Object.fromEntries(Object.entries(labelLimits).map(([key,limit]) => {
    const label = typeof value?.[key] === "string" ? value[key].trim().slice(0,limit) : "";
    return [key,label||appearanceDefaults[key]];
  }));
  const level = Number(value?.transparency);
  const savedOrder = Array.isArray(value?.appOrder) ? value.appOrder.filter(key => appOrder.includes(key)) : [];
  return {...clean,
    appOrder:[...new Set([...savedOrder,...appOrder])],
    panelOrder:value?.panelOrder === "cases" ? "cases" : "tasks",
    accent: typeof value?.accent === "string" && /^#[a-f0-9]{6}$/i.test(value.accent) ? value.accent : appearanceDefaults.accent,
    transparency:Number.isFinite(level)&&level>=0&&level<=100?level:appearanceDefaults.transparency,
    theme:["system","light","dark"].includes(value?.theme)?value.theme:appearanceDefaults.theme
  };
}

function initAppearance() {
  const modal = $("appearance-dialog"), form = $("appearance-form");
  const list = $("app-order");
  const tabs = document.querySelector(".app-tabs");
  const dashboard = $("dashboard");
  const panels = {
    tasks:$("tasks-title").closest(".panel"),
    cases:$("cases-title").closest(".panel")
  };
  const editorRows = new Map([...list.children].map(row => [row.dataset.app,row]));
  const tabLinks = new Map([...tabs.children].map(link => [link.querySelector("[data-app-label]").dataset.appLabel,link]));
  const updateOrderButtons = () => {
    const rows = [...list.children];
    rows.forEach((row,index) => {
      row.querySelector('[data-move="-1"]').setAttribute("aria-disabled",index === 0);
      row.querySelector('[data-move="1"]').setAttribute("aria-disabled",index === rows.length-1);
    });
  };
  list.addEventListener("click",event => {
    const button = event.target.closest("button[data-move]");
    if (!button || button.getAttribute("aria-disabled") === "true") return;
    const row = button.closest("li");
    if (button.dataset.move === "-1") row.previousElementSibling.before(row);
    else row.nextElementSibling.after(row);
    updateOrderButtons();
    button.focus();
  });
  let current = appearanceDefaults;
  try { current = normalizeAppearance(JSON.parse(localStorage.getItem(appearanceKey))); } catch {}
  const apply = values => {
    $("controlroom-name").textContent = values.name;
    document.title = values.name;
    document.documentElement.dataset.theme = values.theme;
    document.documentElement.style.setProperty("--mint",values.accent);
    document.documentElement.style.setProperty("--transparency",values.transparency/100);
    document.querySelectorAll("[data-app-label]").forEach(node => {
      const key = node.dataset.appLabel;
      const label = values[key];
      const stacked = {cases:"Problem\nSolving",library:"Quality\nLibrary",finance:"Finance\nRoom",fitness:"Fitness\nRoom",ai:"Gestione\nIA"};
      node.textContent = node.closest(".app-tabs") && stacked[key] &&
        (label === appLabels[key] || (key === "finance" && label === "Finance Room")) ? stacked[key] : label;
    });
    for (const [key,[id]] of Object.entries(dashboardLabels)) $(id).textContent = values[key];
    tabs.append(...values.appOrder.map(key => tabLinks.get(key)));
    dashboard.prepend(panels[values.panelOrder]);
    sourceNames.todo = values.todo;
    sourceNames.cases = values.cases;
    if (!$("dashboard").hidden) renderDashboard();
  };
  const fill = values => {
    const {appOrder: order,...fields} = values;
    for (const [key,value] of Object.entries(fields)) form.elements.namedItem(key).value = value;
    list.append(...order.map(key => editorRows.get(key)));
    updateOrderButtons();
    $("appearance-message").textContent = "";
  };
  apply(current);
  $("customize-controlroom").addEventListener("click",() => { fill(current); modal.showModal(); });
  $("appearance-reset").addEventListener("click",() => fill(appearanceDefaults));
  $("appearance-close").addEventListener("click",() => modal.close());
  form.addEventListener("submit",event => {
    event.preventDefault();
    const next = normalizeAppearance({
      ...Object.fromEntries(new FormData(form)),
      appOrder:[...list.children].map(row => row.dataset.app)
    });
    try {
      localStorage.setItem(appearanceKey,JSON.stringify(next));
    } catch {
      $("appearance-message").textContent = "Questo browser non ha salvato le preferenze.";
      return;
    }
    current = next;
    apply(current);
    modal.close();
  });
}

function initGlass() {
  if (!/\b(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent) ||
      !CSS.supports("backdrop-filter", 'url("#controlroom-refraction")')) return;
  function edgeMap(element) {
    const {width, height} = element.getBoundingClientRect();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(width / 3));
    canvas.height = Math.max(1, Math.ceil(height / 3));
    const context = canvas.getContext("2d");
    if (!context) return null;
    const edge = context.createImageData(canvas.width, canvas.height);
    const radius = Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius) || 24, width / 2, height / 2);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const px = (x + .5) * width / canvas.width - width / 2;
        const py = (y + .5) * height / canvas.height - height / 2;
        const dx = Math.abs(px) - width / 2 + radius;
        const dy = Math.abs(py) - height / 2 + radius;
        const distance = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
        const strength = Math.max(0, 1 - Math.abs(distance + 6) / 18) ** 2;
        const nx = dx > 0 && dy > 0 ? dx / Math.hypot(dx, dy) : Number(dx >= dy);
        const ny = dx > 0 && dy > 0 ? dy / Math.hypot(dx, dy) : Number(dy > dx);
        const i = (y * canvas.width + x) * 4;
        edge.data[i] = 128 - Math.sign(px) * nx * strength * 113;
        edge.data[i + 1] = 128 - Math.sign(py) * ny * strength * 113;
        edge.data[i + 3] = 255;
      }
    }
    context.putImageData(edge, 0, 0);
    return canvas.toDataURL();
  }
  const header = document.querySelector(".masthead");
  const image = document.querySelector("#controlroom-refraction feImage");
  const observer = new ResizeObserver(() => {
    const {width,height} = header.getBoundingClientRect();
    const map = edgeMap(header);
    if (!map) return;
    image.setAttribute("width",width);
    image.setAttribute("height",height);
    image.setAttribute("href",map);
    header.dataset.glass = "true";
  });
  observer.observe(header);
}

// The panel is informational until an authenticated backend is configured.
const AI_URL="https://controlroom-ai.pasquale-lmpsrl.workers.dev/v1/admin/usage";
const AI_APPS={"controlroom-test":"ControlRoom · Collaudo",fitness:"Fitness Room","fitness-rosy":"Fitness Rosy",library:"Quality Library","problem-solving":"Problem Solving"};
const aiMonthNow=()=>new Date().toISOString().slice(0,7);
let aiUser=null,aiGeneration=0,aiAbort=null;
const aiNumber=n=>Number.isSafeInteger(n)&&n>=0;
const aiCount=n=>new Intl.NumberFormat("it-IT").format(n);
const aiUsd=n=>new Intl.NumberFormat("it-IT",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:6}).format(n/1e9);
const aiEuro=n=>new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR"}).format(n/100);
function aiRows(id,rows,empty,cols){
  const body=$(id);
  body.replaceChildren();
  if(!rows.length){
    const row=document.createElement("tr"),cell=document.createElement("td");
    cell.colSpan=cols;cell.style.textAlign="left";cell.textContent=empty;row.append(cell);body.append(row);return;
  }
  for(const values of rows){
    const row=document.createElement("tr");
    for(const value of values){const cell=document.createElement("td");cell.textContent=String(value);row.append(cell);}
    body.append(row);
  }
}
function aiClear(message){
  for(const id of ["ai-planned","ai-spent","ai-remaining","ai-requests"])$(id).textContent="—";
  for(const id of ["ai-budget-caption","ai-pending","ai-remaining-caption","ai-tokens","ai-meter-text"])$(id).textContent=message;
  $("ai-meter-fill").style.width="0%";
  for(const [id,n] of [["ai-users-body",3],["ai-apps-body",3],["ai-models-body",5],["ai-days-body",3]])aiRows(id,[],message,n);
}
function aiValidate(data,month){
  const stat=x=>x&&["requests","input_tokens","output_tokens","spent_nusd","pending_nusd"].every(k=>aiNumber(x[k]));
  if(!data||data.month!==month||data.currency!=="USD"||data.unit!=="nanodollar"||!data.settings||
    ![0,1].includes(data.settings.enabled)||!aiNumber(data.settings.budget_nusd)||!aiNumber(data.settings.planned_eur_cents)||
    !stat(data.total)||!aiNumber(data.total.carried_pending_nusd)||
    !["users","apps","models","days"].every(k=>Array.isArray(data[k])&&data[k].every(stat)))throw Error("invalid_data");
}
function aiRender(data,month){
  const s=data.settings,t=data.total,current=month===aiMonthNow();
  const reserved=t.pending_nusd+t.carried_pending_nusd,used=t.spent_nusd+reserved;
  $("ai-state").textContent=s.enabled===0?"Database collegato · IA disattivata":"Database collegato · budget abilitato";
  $("ai-note").textContent="Consumi registrati dal servizio centrale. I costi sono stime in USD, non una fattura. La soglia in euro è il budget previsto; il limite effettivo in dollari va configurato separatamente.";
  $("ai-planned").textContent=aiEuro(s.planned_eur_cents);
  $("ai-budget-caption").textContent="Limite attuale: "+aiUsd(s.budget_nusd);
  $("ai-spent").textContent=aiUsd(t.spent_nusd);
  $("ai-pending").textContent="Riserve pendenti: "+aiUsd(reserved);
  $("ai-remaining").textContent=current?aiUsd(Math.max(0,s.budget_nusd-used)):"—";
  $("ai-remaining-caption").textContent=current?(s.budget_nusd?"Al netto delle riserve":"Limite non configurato"):"Solo mese corrente";
  $("ai-requests").textContent=aiCount(t.requests);
  $("ai-tokens").textContent=aiCount(t.input_tokens)+" input · "+aiCount(t.output_tokens)+" output";
  const percent=current&&s.budget_nusd?used/s.budget_nusd*100:null;
  $("ai-meter-fill").style.width=percent===null?"0%":Math.min(100,percent)+"%";
  $("ai-meter-fill").style.background=percent>=100?"#c54747":percent>=80?"#c38430":percent>=60?"#ba9b2e":"var(--accent)";
  $("ai-meter-text").textContent=percent===null?"Percentuale non disponibile":percent.toLocaleString("it-IT",{maximumFractionDigits:1})+"% del limite USD, incluse le riserve · "+(percent>=100?"Limite raggiunto":percent>=80?"Budget quasi esaurito":percent>=60?"Attenzione":"Regolare");
  const short=(name,x)=>[name,aiCount(x.requests),aiUsd(x.spent_nusd)];
  aiRows("ai-users-body",data.users.map(x=>short(x.label||x.id,x)),"Nessun consumo registrato",3);
  const apps=Object.entries(AI_APPS).map(([id,name])=>{
    const row=data.apps.find(a=>a.app===id);return row?short(name,row):[name,"0",aiUsd(0)];
  });
  aiRows("ai-apps-body",apps,"Nessuna applicazione",3);
  aiRows("ai-models-body",data.models.map(x=>[x.model,aiCount(x.requests),aiCount(x.input_tokens),aiCount(x.output_tokens),aiUsd(x.spent_nusd)]),"Nessun consumo per modello",5);
  aiRows("ai-days-body",data.days.map(x=>short(x.day,x)),"Nessun consumo nel periodo",3);
}
async function loadAiUsage(){
  if(!aiUser||!$("ai-dialog").open)return;
  const month=$("ai-month").value;
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month>aiMonthNow())return;
  const generation=++aiGeneration,user=aiUser;
  aiAbort?.abort();const controller=new AbortController();aiAbort=controller;
  const timeout=setTimeout(()=>controller.abort(),15000);
  $("ai-refresh").disabled=true;
  $("ai-period").textContent=month+" · UTC";
  $("ai-state").textContent="Caricamento consumi…";$("ai-note").textContent="Connessione protetta in corso.";aiClear("Caricamento…");
  try{
    const token=await user.getIdToken();
    if(generation!==aiGeneration)return;
    const r=await fetch(AI_URL+"?month="+encodeURIComponent(month),{headers:{Authorization:"Bearer "+token},signal:controller.signal,cache:"no-store"});
    if(!r.ok)throw Error(r.status===401?"Sessione non verificata.":r.status===403?"Account non autorizzato nel servizio IA.":"Servizio o database non disponibile.");
    const data=await r.json();aiValidate(data,month);
    if(generation===aiGeneration&&aiUser===user&&$("ai-dialog").open)aiRender(data,month);
  }catch(e){
    if(generation!==aiGeneration)return;
    $("ai-state").textContent="Consumi non disponibili";
    $("ai-note").textContent=e.name==="AbortError"?"Connessione scaduta. Riprova.":e.message==="invalid_data"?"Risposta del servizio non valida.":(["Sessione non verificata.","Account non autorizzato nel servizio IA.","Servizio o database non disponibile."].includes(e.message)?e.message:"Connessione non riuscita. Premi Aggiorna.");
    aiClear("Dato non disponibile");
  }finally{clearTimeout(timeout);if(generation===aiGeneration){$("ai-refresh").disabled=false;aiAbort=null;}}
}
function setAiAccess(allowed,user=null){
  aiAdmin.reset();
  aiGeneration++;aiAbort?.abort();aiAbort=null;aiUser=allowed?user:null;
  $("ai-open").hidden=!allowed;$("ai-refresh").disabled=false;
  if(!allowed&&$("ai-dialog").open)$("ai-dialog").close();
  if(!allowed)aiClear("Accesso richiesto");
}
function initAiPanel(){
  const button=$("ai-open"),modal=$("ai-dialog");
  button.addEventListener("click",()=>{
    if(button.hidden||modal.open)return;
    aiAdmin.reset();$("ai-month").max=aiMonthNow();$("ai-month").value=aiMonthNow();
    modal.showModal();
    if(aiUser)loadAiUsage();
    else {$("ai-state").textContent="Anteprima";$("ai-note").textContent="Nessun collegamento durante l'anteprima.";aiClear("Non disponibile");}
  });
  $("ai-close").addEventListener("click",()=>modal.close());
  $("ai-refresh").addEventListener("click",loadAiUsage);
  $("ai-month").addEventListener("change",loadAiUsage);
  modal.addEventListener("close",()=>{aiAdmin.reset();aiGeneration++;aiAbort?.abort();aiAbort=null;$("ai-refresh").disabled=false;aiClear("Dato non disponibile");});
}
const aiAdmin=initAiAdmin({getUser:()=>aiUser,onUsage:loadAiUsage});
initAiPanel();
initAppearance();
initGlass();
if (document.body.hasAttribute("data-preview")) {
  const relativeDay = days => {
    const date = new Date(todayRome() + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0,10);
  };
  data.todo = {
    projects:[{id:"site",name:"Sito I.O.",color:"#7864cf"},{id:"audit",name:"Audit System",color:"#a96118"}],
    tasks:[{title:"Rivedere la lista dei controlli",status:"doing",projectId:"audit"}],
    alerts:[{id:"a",title:"Verificare i collegamenti alle istruzioni",nextDate:relativeDay(-1),projectId:"site"},
      {id:"c",title:"Verificare il registro delle verifiche",nextDate:relativeDay(-2),projectId:"audit"},
      {id:"d",title:"Aggiornare le istruzioni della sede",nextDate:relativeDay(-1),projectId:"site"},
      {id:"e",title:"Rivedere il piano di controllo",nextDate:relativeDay(-1),projectId:"audit"},
      {id:"b",title:"Preparare i documenti per l?audit",nextDate:relativeDay(3),projectId:"audit"}]
  };
  data.cases = [{id:"p24",title:"Graffi sulle piastrine P24",status:"In analisi",code:"P24",
    actions:[{id:"a",title:"Controllare i graffi dopo l?imballaggio",date:relativeDay(0)}]}];
  data.links.set("ps_action_p24_a",{title:"Controllare i graffi dopo l?imballaggio",caseTitle:"Fascicolo P24",date:relativeDay(0),status:"todo"});
  Object.keys(sources).forEach(name => { sources[name] = "ready"; });
  $("account-status").textContent = "Anteprima con dati di esempio";
  $("dashboard").hidden = false;
  setAiAccess(true);
  renderDashboard();
} else startControlRoom().catch(() => {
  window.dispatchEvent(new Event("controlroom-unavailable"));
});


