const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIO_FIELDS={wavBase64:'direct',roomWavBase64:'room',postEqWavBase64:'output'};
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export const eqEndpoint=path=>/^\/api\/ai\/(voice-eq|direct-output-compare|playback-eq|quick-eq|assess)$/.test(path);
export async function boundedJson(request,max=5000000){
 if(Number(request.headers.get('content-length'))>max)throw Error('Payload too large');
 const reader=request.body?.getReader();if(!reader)throw Error('JSON body required');
 let count=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>max){await reader.cancel();throw Error('Payload too large');}chunks.push(value);}
 const bytes=new Uint8Array(count);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function validWav(encoded){
 if(typeof encoded!=='string'||encoded.length>2000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Invalid audio encoding');
 const bytes=Uint8Array.from(atob(encoded),x=>x.charCodeAt(0));
 if(bytes.length<44)throw Error('Invalid WAV');
 const d=new DataView(bytes.buffer),tag=i=>String.fromCharCode(...bytes.slice(i,i+4));
 if(tag(0)!=='RIFF'||tag(8)!=='WAVE'||tag(12)!=='fmt '||tag(36)!=='data'||d.getUint16(20,true)!==1||d.getUint16(22,true)!==1||d.getUint16(34,true)!==16||d.getUint32(40,true)+44!==bytes.length)throw Error('Expected mono PCM16 WAV');
 const rate=d.getUint32(24,true),seconds=(bytes.length-44)/2/rate;
 if(![16000,44100,48000].includes(rate)||seconds<0.1||seconds>30)throw Error('Invalid WAV duration');
 return {bytes,seconds,sampleRate:rate};
}
export async function saveRun(env,run){
 if(!UUID.test(run?.id)||!UUID.test(run?.groupId)||!Number.isInteger(run.channel)||run.channel<1||run.channel>32||![1,2].includes(run.revision)||!Number.isFinite(Date.parse(run.capturedAt)))throw Error('Invalid recording metadata');
 const input=run.input;if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Recording input required');
 const audios=[];for(const [field,role] of Object.entries(AUDIO_FIELDS)){if(input[field])audios.push({field,role,...validWav(input[field])});}
 const cleanInput={...input};delete cleanInput._history;
 const audio={};
 // Validate every recording before writing any object. Stable keys make retries idempotent.
 for(const a of audios){const key=`runs/${run.id}/${a.role}.wav`;await env.AUDIO.put(key,a.bytes,{httpMetadata:{contentType:'audio/wav'}});audio[a.role]={key,seconds:a.seconds,sampleRate:a.sampleRate};delete cleanInput[a.field];}
 const record={id:run.id,groupId:run.groupId,capturedAt:run.capturedAt,channel:run.channel,channelName:String(run.channelName||'').slice(0,100),mode:String(run.mode||'speaking').slice(0,30),concern:String(run.concern||'').slice(0,500),endpoint:String(run.endpoint||'').slice(0,100),revision:run.revision,status:String(run.status||'captured').slice(0,40),input:cleanInput,result:run.result??null,httpStatus:run.httpStatus??null,audio,build:'V17',tapPosition:'unverified'};
 const serialized=JSON.stringify(record);if(serialized.length>200000)throw Error('Metadata too large');
 await env.HISTORY.prepare(`INSERT INTO eq_runs(id,group_id,captured_at,channel,channel_name,mode,concern,endpoint,revision,status,record_json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,status=excluded.status,record_json=excluded.record_json,updated_at=excluded.updated_at WHERE excluded.revision>=eq_runs.revision`).bind(record.id,record.groupId,record.capturedAt,record.channel,record.channelName,record.mode,record.concern,record.endpoint,record.revision,record.status,serialized,new Date().toISOString()).run();
 return record;
}
export async function historyApi(request,env){
 const u=new URL(request.url),p=u.pathname;
 if(request.method==='GET'&&p==='/api/history/runs'){
  const limit=50,before=u.searchParams.get('before')||'9999',ch=Number(u.searchParams.get('channel'));
  const query=ch?'SELECT id,group_id,captured_at,channel,channel_name,mode,concern,status FROM eq_runs WHERE captured_at < ? AND channel=? ORDER BY captured_at DESC LIMIT ?':'SELECT id,group_id,captured_at,channel,channel_name,mode,concern,status FROM eq_runs WHERE captured_at < ? ORDER BY captured_at DESC LIMIT ?';
  const stmt=env.HISTORY.prepare(query),r=await(ch?stmt.bind(before,ch,limit):stmt.bind(before,limit)).all();
  return json({runs:r.results,nextBefore:r.results.length===limit?r.results.at(-1).captured_at:null});
 }
 if(request.method==='POST'&&p==='/api/history/runs'){
  const r=await saveRun(env,await boundedJson(request));return json({saved:true,id:r.id,revision:r.revision});
 }
 if(request.method==='POST'&&p==='/api/history/events'){
  const e=await boundedJson(request,30000);if(!UUID.test(e?.id)||!UUID.test(e?.runId)||!['started','verified','failed','stopped'].includes(e.status)||!Number.isFinite(Date.parse(e.createdAt)))return json({error:'Invalid mixer event'},422);
  // These are bridge-reported observations, not server-verified mixer writes.
  e.provenance='Windows bridge reported; server does not connect to mixer';
  await env.HISTORY.prepare('INSERT OR IGNORE INTO eq_events(id,run_id,created_at,status,event_json) VALUES(?,?,?,?,?)').bind(e.id,e.runId,e.createdAt,e.status,JSON.stringify(e)).run();return json({saved:true,id:e.id});
 }
 const match=p.match(/^\/api\/history\/runs\/([a-f0-9-]+)(?:\/(direct|room|output)\.wav)?$/i);
 if(request.method==='GET'&&match&&UUID.test(match[1])){
  const row=await env.HISTORY.prepare('SELECT record_json FROM eq_runs WHERE id=?').bind(match[1]).first();if(!row)return json({error:'Recording not found'},404);
  const record=JSON.parse(row.record_json);
  if(match[2]){const key=record.audio?.[match[2]]?.key;if(!key)return json({error:'Audio not recorded for this source'},404);const audio=await env.AUDIO.get(key);if(!audio)return json({error:'Audio unavailable'},404);return new Response(audio.body,{headers:{'content-type':'audio/wav','content-length':String(audio.size),'cache-control':'private, no-store','x-content-type-options':'nosniff'}});}
  const events=await env.HISTORY.prepare('SELECT event_json FROM eq_events WHERE run_id=? ORDER BY created_at').bind(record.id).all();return json({...record,events:events.results.map(x=>JSON.parse(x.event_json))});
 }
 return json({error:'Not found'},404);
}
