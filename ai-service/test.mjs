import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {verifyFirebase,normalize,reserve,createWorker} from './worker.mjs';
function dbFake(){
 const raw=new DatabaseSync(':memory:');
 raw.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const bind=(sql,args)=>({
   async first(){return raw.prepare(sql).get(...args)||null},
   async run(){return {meta:{changes:Number(raw.prepare(sql).run(...args).changes)}}},
   async all(){return {results:raw.prepare(sql).all(...args)}}
 });
 return {raw,prepare(sql){return {bind:(...args)=>bind(sql,args)}},async batch(queries){return Promise.all(queries.map(q=>q.all()))}};
}
const db=dbFake(),u={project:'fitnessroom-aae40',uid:'test-user'},u2={project:'qualitylibrary-d26fc',uid:'test-user-2'};
const data=(requestId='test-request-0001',app='fitness')=>({app,requestId,text:'Spiega un esercizio in breve'});
const req=normalize(data(),u);
assert.equal(req.reserved,3876800);
await assert.rejects(reserve(db,u,req),e=>e.code==='disabled_or_forbidden');
db.raw.exec(`INSERT INTO people VALUES('p1','Utente 1',1,NULL),('p2','Utente 2',1,NULL);
 UPDATE apps SET enabled=1;
 INSERT INTO permissions VALUES('fitnessroom-aae40','test-user','fitness','gpt-6-luna','p1',1),('qualitylibrary-d26fc','test-user-2','library','gpt-6-luna','p2',1);
 UPDATE settings SET enabled=1,budget_nusd=5000000;`);
assert.throws(()=>normalize(data('xx','library'),u),e=>e.code==='app_forbidden');
assert.throws(()=>normalize({...data(),model:'fake'},u),e=>e.code==='model_not_supported');
assert.throws(()=>normalize({...data(),text:'x'.repeat(12001)},u),e=>e.code==='invalid_text');
const attempt=await Promise.allSettled([reserve(db,u,req),reserve(db,u2,normalize(data('test-request-0002','library'),u2))]);
assert.equal(attempt.filter(x=>x.status==='fulfilled').length,1);
assert.equal(attempt.find(x=>x.status==='rejected').reason.code,'budget_exhausted');
const first=attempt.find(x=>x.status==='fulfilled').value;
db.raw.prepare("UPDATE requests SET actual_nusd=1000,status='completed' WHERE id=?").run(first);
await assert.rejects(reserve(db,u,req),e=>e.code==='duplicate_request');
db.raw.exec("UPDATE people SET monthly_limit_nusd=1000 WHERE id='p2'");
await assert.rejects(reserve(db,u2,normalize(data('test-request-0003','library'),u2)),e=>e.code==='user_budget_exhausted');
db.raw.exec("UPDATE people SET monthly_limit_nusd=NULL WHERE id='p2'; UPDATE settings SET budget_nusd=100000000");
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});const now=Date.now()/1000|0;
const header={alg:'RS256',kid:'test'};
const claims={aud:u.project,iss:'https://securetoken.google.com/'+u.project,sub:u.uid,iat:now-5,exp:now+600,auth_time:now-10};
const b64=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
function token(c=claims,h=header){const t=b64(h)+'.'+b64(c);return t+'.'+sign('RSA-SHA256',Buffer.from(t),privateKey).toString('base64url')}
assert.deepEqual(await verifyFirebase(token(),async()=>publicKey,now),u);
await assert.rejects(verifyFirebase(token({...claims,exp:now}),async()=>publicKey,now),e=>e.code==='invalid_token');
await assert.rejects(verifyFirebase(token({...claims,iss:'https://evil.invalid'}),async()=>publicKey,now),e=>e.code==='invalid_token');
await assert.rejects(verifyFirebase(token(claims,{...header,alg:'none'}),async()=>publicKey,now),e=>e.code==='invalid_token');
const forged=token().split('.');forged[1]=b64({...claims,sub:'attacker'});
await assert.rejects(verifyFirebase(forged.join('.'),async()=>publicKey,now),e=>e.code==='invalid_token');
let calls=0;
const worker=createWorker({auth:async key=>key==='admin'?{project:'centrodicontrollo-388ee',uid:'admin'}:u,fetcher:async(url,init)=>{
 calls++;assert.equal(url,'https://api.openai.com/v1/responses');
 const body=JSON.parse(init.body);assert.equal(body.store,false);assert.equal(body.max_output_tokens,1200);assert.deepEqual(body.tools,[]);
 return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:50},output:[{type:'message',content:[{type:'output_text',text:'Test'}]}]})
}});
const env={DB:db,ADMIN_UID_CONFIG:'admin',AI_LIVE:'false',OPENAI_API_KEY:'fake-only-in-test'};
const post=(id)=>new Request('https://worker.invalid/v1/text',{method:'POST',headers:{Authorization:'Bearer user','Content-Type':'application/json'},body:JSON.stringify(data(id))});
assert.equal((await worker.fetch(post('test-request-0004'),env)).status,503);assert.equal(calls,0);
env.AI_LIVE='true';
let response=await worker.fetch(post('test-request-0004'),env);assert.equal(response.status,200);assert.equal((await response.json()).usage.costNusd,35000);
response=await worker.fetch(post('test-request-0004'),env);assert.equal(response.status,409);assert.equal(calls,1);
const stats=(auth)=>new Request('https://worker.invalid/v1/admin/usage',{headers:{Authorization:'Bearer '+auth}});
assert.equal((await worker.fetch(stats('user'),env)).status,403);
assert.equal((await worker.fetch(stats('admin'),{...env,ADMIN_UID_CONFIG:undefined})).status,403);
assert.equal((await worker.fetch(stats('admin'),{...env,ADMIN_UID_CONFIG:'other'})).status,403);
response=await worker.fetch(stats('admin'),env);assert.equal(response.status,200);assert.equal((await response.json()).total.spent_nusd,36000);
const broken=createWorker({auth:async()=>u,fetcher:async()=>{throw Error('timeout')}});
response=await broken.fetch(post('test-request-0005'),env);assert.equal(response.status,502);
assert.equal(db.raw.prepare("SELECT status FROM requests WHERE request_key='test-request-0005'").get().status,'uncertain');
assert.equal((await broken.fetch(post('test-request-0005'),env)).status,409);
const held=db.raw.prepare("SELECT reserved_nusd FROM requests WHERE request_key='test-request-0005'").get().reserved_nusd;
db.raw.prepare("UPDATE settings SET budget_nusd=?").run(held);
await assert.rejects(reserve(db,u,normalize(data('test-request-0006'),u),'2099-01'),e=>e.code==='budget_exhausted');
db.raw.exec("UPDATE settings SET budget_nusd=100000000");
const over=await reserve(db,u,normalize(data('test-request-over1'),u));
db.raw.prepare("UPDATE requests SET actual_nusd=reserved_nusd+1,status='completed' WHERE id=?").run(over);
assert.equal(db.raw.prepare('SELECT enabled FROM settings').get().enabled,0);
console.log('PASS: ledger disabled by default, project/model checks, simultaneous budget reservation, duplicate, individual cap, JWT verification and forgery rejection, no paid calls when disabled, simulated accounting, admin-only stats, timeout hold, carryover, emergency stop.');

// Admin configuration is separate from authentication and cannot activate a
// provider that is not configured. Existing test data stays in memory.
const adminReq=(body,who='admin')=>new Request('https://worker.invalid/v1/admin/config',{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const adminEnv={...env,AI_LIVE:'false'};
const change=async(body,who='admin')=>worker.fetch(adminReq(body,who),adminEnv);
assert.equal((await change(undefined,'user')).status,403);
assert.equal((await change({action:'settings',enabled:false,plannedEurCents:500,budgetUsdCents:400},'user')).status,403);
assert.equal((await change({action:'settings',enabled:true,plannedEurCents:500,budgetUsdCents:400})).status,409);
assert.equal((await change({action:'settings',enabled:false,plannedEurCents:500,budgetUsdCents:-1})).status,400);
let rr=await change({action:'settings',enabled:false,plannedEurCents:500,budgetUsdCents:400});assert.equal(rr.status,200);
let cfg=await rr.json();assert.equal(cfg.settings.budget_nusd,4000000000);assert.equal(cfg.settings.enabled,0);assert.equal(cfg.runtimeConfigured,false);
rr=await change({action:'person',label:'Persona test',enabled:true,limitUsdCents:100});assert.equal(rr.status,200);
cfg=await rr.json();const person=cfg.people.find(p=>p.label==='Persona test');assert.equal(person.monthly_limit_nusd,1000000000);
rr=await change({action:'permission',app:'fitness',uid:'new-test-user',model:'gpt-6-luna',person:person.id,enabled:true});assert.equal(rr.status,200);
cfg=await rr.json();assert.equal(cfg.permissions.find(p=>p.uid==='new-test-user').project,'fitnessroom-aae40');
assert.equal((await change({action:'permission',app:'fitness',uid:'new-test-user',model:'gpt-6-luna',person:'p1',enabled:true})).status,409);
assert.equal((await change({action:'permission',app:'fitness',uid:'new-test-user',model:'gpt-6.2-sol',person:'p1',enabled:true})).status,409);
assert.equal((await change({action:'permission',app:'fitness',uid:'new-test-user',model:'arbitrary',person:person.id,enabled:true})).status,400);
assert.equal((await change({action:'app',app:'fitness',enabled:false})).status,200);
assert.equal((await change({action:'person',id:person.id,label:'Persona test',enabled:false,limitUsdCents:null})).status,200);
rr=await change({action:'permission',app:'fitness',uid:'new-test-user',model:'gpt-6-luna',person:person.id,enabled:false});assert.equal(rr.status,200);
cfg=await rr.json();assert.equal(cfg.permissions.find(p=>p.uid==='new-test-user').enabled,0);
assert.equal(calls,1); // only the previous mocked text request, no admin provider calls
console.log('PASS: administrator config, no-provider activation block, bounded budgets, person/app/model permissions, UID conflict, revocation, unauthorized writes denied.');

// Verify both Cloudflare binding representations, without exposing keys.
for(const [flag,key,ready,enabled,present] of [
 ['true','test-key',true,true,true],[true,'test-key',true,true,true],
 [false,'test-key',false,false,true],['false','test-key',false,false,true],
 ['true',undefined,false,true,false],['true','  ',false,true,false],
 [1,'test-key',false,false,true]
]){
 const r=await worker.fetch(adminReq(undefined),{...env,AI_LIVE:flag,OPENAI_API_KEY:key});
 assert.equal(r.status,200);
 const snapshot=await r.json();
 assert.equal(snapshot.runtimeConfigured,ready);
 assert.deepEqual(snapshot.runtimeStatus,{enabled,keyPresent:present});
 assert.equal(JSON.stringify(snapshot).includes('test-key'),false);
}
assert.equal(calls,1);
console.log('PASS: text/boolean runtime switch, missing secret diagnostics, no key disclosure or provider calls.');

const smoke=(id,who='admin')=>new Request('https://worker.invalid/v1/admin/test',{method:'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:JSON.stringify({requestId:id})});
const smokeId='smoke-request-0001';
assert.equal((await worker.fetch(smoke(smokeId,'user'),env)).status,403);
assert.equal((await worker.fetch(smoke(smokeId),env)).status,403); // global off
db.raw.exec('UPDATE settings SET enabled=1,budget_nusd=4000000000');
assert.equal((await worker.fetch(smoke(smokeId),{...env,AI_LIVE:false})).status,503);
assert.equal(calls,1);
rr=await worker.fetch(smoke(smokeId),env);
assert.equal(rr.status,200);assert.equal((await rr.json()).usage.costNusd,35000);
const entry=db.raw.prepare("SELECT app,uid,person,model,status FROM requests WHERE request_key=?").get(smokeId);
assert.equal(entry.app,'controlroom-test');assert.equal(entry.uid,'admin');assert.equal(entry.model,'gpt-6-luna');assert.equal(entry.status,'completed');
assert.equal((await worker.fetch(smoke(smokeId),env)).status,409);
db.raw.prepare('UPDATE people SET enabled=0 WHERE id=?').run(entry.person);
assert.equal((await worker.fetch(smoke('smoke-request-0002'),env)).status,403);
assert.equal(calls,2);
assert.throws(()=>normalize({...data(),app:'controlroom-test'},u),e=>e.code==='app_forbidden');
console.log('PASS: administrator smoke test, fixed app/account ledger, global and person block, duplicate and direct-app rejection; no real calls.');


// Fitness Rosy is a separate project, not a bypass of Fitness Room permissions.
const rosy={project:'fitnessrosy-f68cc',uid:'rosy-test'};
assert.deepEqual(await verifyFirebase(token({...claims,aud:rosy.project,iss:'https://securetoken.google.com/'+rosy.project,sub:rosy.uid}),async()=>publicKey,now),rosy);
assert.throws(()=>normalize(data('test-rosy-00000001','fitness'),rosy),e=>e.code==='app_forbidden');
assert.throws(()=>normalize(data('test-rosy-00000001','fitness-rosy'),u),e=>e.code==='app_forbidden');
const rosyInput=normalize(data('test-rosy-00000001','fitness-rosy'),rosy);
db.raw.exec("DELETE FROM apps WHERE id='fitness-rosy'");
assert.equal((await change(undefined,'user')).status,403);
assert.equal(db.raw.prepare("SELECT enabled FROM apps WHERE id='fitness-rosy'").get(),undefined);
const snapshot=await (await change(undefined)).json();
assert.equal(snapshot.apps.find(a=>a.id==='fitness-rosy').enabled,0);
await assert.rejects(reserve(db,rosy,rosyInput),e=>e.code==='disabled_or_forbidden');
assert.equal((await change({action:'person',id:person.id,label:'Persona test',enabled:true,limitUsdCents:null})).status,200);
assert.equal((await change({action:'permission',app:'fitness-rosy',uid:rosy.uid,model:'gpt-6-luna',person:person.id,enabled:true})).status,200);
await assert.rejects(reserve(db,rosy,rosyInput),e=>e.code==='disabled_or_forbidden');
assert.equal((await change({action:'app',app:'fitness-rosy',enabled:true})).status,200);
assert.equal((await (await change(undefined)).json()).apps.find(a=>a.id==='fitness-rosy').enabled,1);
db.raw.exec("UPDATE settings SET enabled=1,budget_nusd=4000000000");
let rosyCalls=0;
const rosyWorker=createWorker({auth:async()=>rosy,fetcher:async(url,init)=>{
 rosyCalls++;const body=JSON.parse(init.body);assert.match(body.instructions,/Non proporre restrizioni caloriche/);assert.equal(body.store,false);
 return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:50},output:[{type:'message',content:[{type:'output_text',text:'Prova'}]}]});
}});
const rosyResult=await rosyWorker.fetch(new Request('https://worker.invalid/v1/text',{method:'POST',headers:{Authorization:'Bearer rosy','Content-Type':'application/json'},body:JSON.stringify(data('test-rosy-00000001','fitness-rosy'))}),env);
assert.equal(rosyResult.status,200);assert.equal(rosyCalls,1);
assert.equal(db.raw.prepare("SELECT app,person FROM requests WHERE request_key='test-rosy-00000001'").get().person,person.id);
console.log('PASS: existing DB migration disabled by default, project separation, explicit permissions, safe provider instructions and shared ledger.');
