/* V17 adds optional concerns and an independent durable outbox. No mixer-write logic here. */
(()=>{
'use strict';
const originalFetch=window.fetch.bind(window),memory=new Map(),lastRun=new Map(),writes=new Map();
let flushing=false,storageError='',cloudError='',pending=0;
let savedNotes={};try{savedNotes=JSON.parse(localStorage.getItem('x32-v17-concerns')||'{}')}catch{}
const note=n=>String(savedNotes[n]||'').trim().slice(0,500);
function renderStatus(){const e=document.getElementById('x32-history-status');if(e)e.textContent=storageError||cloudError||(pending?pending+' history item(s) saved locally · uploading…':'History and audio saving active');}
let dbPromise;
function db(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('x32-eq-history-v17',1);req.onupgradeneeded=()=>req.result.createObjectStore('outbox',{keyPath:'key'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Recording storage blocked'));}));}
async function transaction(mode,fn){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('outbox',mode),r=fn(tx.objectStore('outbox'));let value;r.onsuccess=()=>{value=r.result};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Local storage interrupted'));});}
async function enqueue(kind,record){const key=kind==='run'?record.id+':'+record.revision:record.id;const item={key,kind,record};memory.set(key,item);try{await transaction('readwrite',s=>s.put(item));memory.delete(key)}catch{storageError='Local recording storage unavailable · keep this page open until cloud saving succeeds.';}renderStatus();}
async function items(){try{const a=await transaction('readonly',s=>s.getAll());return [...new Map([...a,...memory.values()].map(x=>[x.key,x])).values()]}catch{return [...memory.values()]}}
async function flush(){if(flushing)return;flushing=true;try{const queue=await items();pending=queue.length;renderStatus();for(const item of queue){try{const r=await originalFetch('/api/history/'+(item.kind==='run'?'runs':'events'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(item.record),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Cloud history HTTP '+r.status);const receipt=await r.json();if(receipt.saved!==true||receipt.id!==(item.record.id))throw Error('Cloud save not confirmed');try{await transaction('readwrite',s=>s.delete(item.key))}catch{}memory.delete(item.key);pending--;cloudError='';}catch{cloudError='History upload paused · recordings retained locally; retries automatically while this page is open.';break;}}}finally{flushing=false;renderStatus();}}
function label(n){const options=[...document.querySelectorAll('#x32-multi-options button')];const b=options.find(e=>new RegExp('CH'+n+'\\s*·').test(e.textContent));return b?.textContent.replace(/^[✓□]\s*/, '').replace(/^CH\d+\s*·\s*/,'')||'CH '+n;}
function runRecord(input,url){const h=input._history||{};return {id:h.id||crypto.randomUUID(),groupId:h.groupId||crypto.randomUUID(),capturedAt:h.capturedAt||new Date().toISOString(),channel:input.channel||input.readback?.channel,channelName:h.channelName||label(input.channel),mode:input.analysisMode||'speaking',concern:input.operatorConcern||'',endpoint:url.pathname,input,revision:1,status:'captured',result:null};}
async function event(runId,status,details){if(!runId)return;await enqueue('event',{id:crypto.randomUUID(),runId,createdAt:new Date().toISOString(),status,...details});void flush();}
window.X32History={note,setNote(n,value){savedNotes[n]=value.slice(0,500);try{localStorage.setItem('x32-v17-concerns',JSON.stringify(savedNotes))}catch{}},flush};
window.fetch=async function(resource,options){
 const url=new URL(resource instanceof Request?resource.url:String(resource),location.href),method=options?.method||'GET';
 const isEq=url.origin===location.origin&&/^\/api\/ai\/(voice-eq|direct-output-compare|playback-eq|quick-eq|assess)$/.test(url.pathname)&&method==='POST';
 if(isEq&&typeof options.body==='string'){
  let input;try{input=JSON.parse(options.body)}catch{return originalFetch(resource,options)}
  const ch=input.channel||input.readback?.channel;if(!Number.isInteger(ch))return originalFetch(resource,options);
  if(input.operatorConcern===undefined){const concern=note(ch);if(concern)input.operatorConcern=concern;}
  const run=runRecord(input,url);input._history={id:run.id,groupId:run.groupId,capturedAt:run.capturedAt,channelName:run.channelName};
  // Keep the recording even if the AI call fails or the cloud is unavailable.
  await enqueue('run',run);void flush();lastRun.set(ch,run.id);
  try{
   const response=await originalFetch(resource,{...options,body:JSON.stringify(input)});
   let result;try{result=await response.clone().json()}catch{result={error:'Non-JSON analysis response'}}
   await enqueue('run',{...run,revision:2,status:response.ok?'reviewed':'analysis_failed',httpStatus:response.status,result});void flush();return response;
  }catch(error){await enqueue('run',{...run,revision:2,status:error.name==='AbortError'?'cancelled':'analysis_failed',result:{error:String(error.message||error)}});void flush();throw error;}
 }
 const response=await originalFetch(resource,options);
 if(url.hostname==='127.0.0.1'&&url.pathname==='/api/eq/apply'&&method==='POST'&&response.ok){try{const b=JSON.parse(options.body),runId=lastRun.get(b.channel);writes.set(b.channel,{runId,targets:b.recommendations,dynamics:b.dynamics,speed:b.speed});void event(runId,'started',{channel:b.channel,targets:b.recommendations,dynamics:b.dynamics,speed:b.speed});}catch{}}
 if(url.hostname==='127.0.0.1'&&url.pathname==='/api/eq/status'&&response.ok&&writes.size){try{const data=await response.clone().json(),j=data.job,w=writes.get(j?.channel);if(w&&['verified','failed','stopped'].includes(j.status)){writes.delete(j.channel);void event(w.runId,j.status,{channel:j.channel,targets:w.targets,dynamics:w.dynamics,speed:w.speed,mixerReadback:j.verified||null,verifiedDynamics:j.verifiedDynamics||[],error:j.error||null});}}catch{}}
 return response;
};
function download(name,data){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function get(path){const r=await originalFetch(path,{cache:'no-store'});if(!r.ok)throw Error('History HTTP '+r.status);return r.json();}
async function showRun(id,container){container.textContent='Loading recording…';try{const run=await get('/api/history/runs/'+id);container.replaceChildren();const description=document.createElement('p');description.textContent=(run.concern?'Engineer note: '+run.concern+' · ':'')+(run.result?.summary||run.result?.error||run.status);container.append(description);for(const role of Object.keys(run.audio||{})){const l=document.createElement('p');l.textContent=role+' recording';const a=document.createElement('audio');a.controls=true;a.preload='none';a.src='/api/history/runs/'+id+'/'+role+'.wav';a.style.width='100%';l.append(a);container.append(l);}const events=document.createElement('p');events.textContent=run.events?.length?run.events.map(e=>e.status+' '+new Date(e.createdAt).toLocaleString()).join(' · '):'No mixer application recorded for this run.';container.append(events);const b=document.createElement('button');b.textContent='Download analysis JSON';b.onclick=()=>download('X32-CH'+run.channel+'-'+id+'.json',run);container.append(b);}catch(e){container.textContent=e.message;}}
document.addEventListener('DOMContentLoaded',()=>{
 const panel=document.createElement('details');panel.className='card';panel.id='x32-history';panel.innerHTML='<summary style="cursor:pointer;font-weight:700">Recording history · V17</summary><p id="x32-history-status" role="status"></p><button type="button" id="x32-history-refresh">Refresh history</button> <button type="button" id="x32-history-backup">Download pending recordings</button><div id="x32-history-list"></div><button type="button" id="x32-history-more" hidden>Load older runs</button>';
 (document.getElementById('x32-one-ui')||document.querySelector('main'))?.after(panel);
 const list=panel.querySelector('#x32-history-list'),more=panel.querySelector('#x32-history-more');let before=null;
 async function load(append=false){if(!append)list.replaceChildren();try{const d=await get('/api/history/runs'+(append&&before?'?before='+encodeURIComponent(before):''));if(!d.runs.length&&!append)list.textContent='Recordings will appear after your first EQ run.';for(const r of d.runs){const row=document.createElement('details'),s=document.createElement('summary'),c=document.createElement('div');s.textContent=new Date(r.captured_at).toLocaleString()+' · CH'+r.channel+' '+r.channel_name+' · '+r.mode+' · '+r.status;row.append(s,c);row.addEventListener('toggle',()=>{if(row.open&&!c.dataset.loaded){c.dataset.loaded='1';void showRun(r.id,c)}});list.append(row);}before=d.nextBefore;more.hidden=!before;}catch(e){list.textContent=e.message;}}
 panel.querySelector('#x32-history-refresh').onclick=()=>{void flush();void load()};more.onclick=()=>void load(true);panel.querySelector('#x32-history-backup').onclick=async()=>download('X32-V17-pending-recordings.json',await items());panel.addEventListener('toggle',()=>{if(panel.open)void load()});
 renderStatus();void flush();
});
setInterval(()=>void flush(),30000);window.addEventListener('online',()=>void flush());
})();
