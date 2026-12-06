const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const types=['check','apply','stop'];
export function validateCommand(c,now=Date.now()){
 if(!c||!UUID.test(c.id)||!types.includes(c.action)||!Number.isFinite(c.createdAt)||Math.abs(now-c.createdAt)>15000)throw Error('Command expired or invalid; nothing was sent');
 if(c.action==='check'){
  if(!['speaking','singing','live','auto'].includes(c.mode)||!Array.isArray(c.channels)||!c.channels.length||c.channels.length>6||new Set(c.channels).size!==c.channels.length||c.channels.some(n=>![1,2,3,4,5,6,13,14,15,16].includes(n)))throw Error('Select up to six supported microphones');
  if(c.mode==='auto'&&c.confirmed!==true)throw Error('Automatic EQ requires confirmation');
  if(c.notes&&Object.values(c.notes).some(v=>typeof v!=='string'||v.length>500))throw Error('Invalid channel concern');
 }
 if(c.action==='apply'&&(!Number.isInteger(c.channel)||!UUID.test(c.resultToken)||!['instant','slow'].includes(c.speed)||c.confirmed!==true))throw Error('Confirm the selected result before applying');
 return c;
}
export class MobileRoom{
 constructor(ctx,env){this.ctx=ctx;this.env=env;ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS commands(id TEXT PRIMARY KEY,created INTEGER NOT NULL,status TEXT NOT NULL,desktop TEXT NOT NULL,result TEXT);');}
 peers(role){return this.ctx.getWebSockets().filter(ws=>{try{const a=ws.deserializeAttachment();return ws.readyState===1&&a.role===role&&a.expires>Date.now()}catch{return false}});}
 send(ws,msg){try{ws.send(JSON.stringify(msg))}catch{}}
 broadcast(msg){for(const p of this.peers('phone'))this.send(p,msg);}
 desktop(){return this.peers('desktop')[0];}
 async fetch(request){
  const u=new URL(request.url),role=u.searchParams.get('role');if(!['phone','desktop'].includes(role))return new Response('Invalid role',{status:400});
  if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
  for(const ws of this.ctx.getWebSockets()){const a=ws.deserializeAttachment();if(a?.expires<=Date.now())ws.close(4001,'Sign in again');}
  if(role==='desktop'&&this.desktop())return new Response('A desktop connector is already online. Close that connector before connecting another.',{status:409});
  if(this.peers('phone').length>=8&&role==='phone')return new Response('Too many controllers',{status:429});
  const pair=new WebSocketPair(),[client,server]=Object.values(pair),id=crypto.randomUUID();
  this.ctx.acceptWebSocket(server);server.serializeAttachment({role,id,expires:Number(request.headers.get('X-Remote-Expires')),count:0,windowAt:Date.now()});
  this.ctx.storage.sql.exec('DELETE FROM commands WHERE created < ?',Date.now()-86400000);
  this.send(server,{type:'connected',role,desktopOnline:!!this.desktop()});
  if(role==='desktop')this.broadcast({type:'desktop',online:true});
  else if(this.desktop())this.send(this.desktop(),{type:'poll'});
  await this.ctx.storage.setAlarm(Date.now()+30000);
  return new Response(null,{status:101,webSocket:client});
 }
 async webSocketMessage(ws,message){
  const a=ws.deserializeAttachment();if(!a||a.expires<=Date.now()){ws.close(4001,'Session expired; sign in again');return;}
  if(typeof message!=='string'||message.length>90000){ws.close(1009,'Message too large');return;}
  if(Date.now()-a.windowAt>10000){a.windowAt=Date.now();a.count=0;}if(++a.count>100){ws.close(4008,'Message rate exceeded');return;}ws.serializeAttachment(a);
  let v;try{v=JSON.parse(message)}catch{return;}
  if(v.type==='ping'){this.send(ws,{type:'pong',desktopOnline:!!this.desktop()});return;}
  if(v.type==='poll'&&a.role==='phone'){const d=this.desktop();if(d)this.send(d,{type:'poll'});else this.send(ws,{type:'desktop',online:false});return;}
  if(a.role==='desktop'){
   if(v.type==='snapshot'){
    if(!v.state||!Array.isArray(v.state.channels)||!Array.isArray(v.state.results))return;
    this.broadcast({type:'snapshot',state:v.state,receivedAt:Date.now()});return;
   }
   if(v.type==='result'&&UUID.test(v.id)){
    const row=this.ctx.storage.sql.exec('SELECT desktop,status FROM commands WHERE id=?',v.id).toArray()[0];
    if(!row||row.desktop!==a.id||row.status!=='dispatched')return;
    const result={type:'result',id:v.id,ok:v.ok===true,message:String(v.message||'').slice(0,1000)};
    this.ctx.storage.sql.exec('UPDATE commands SET status=?,result=? WHERE id=?','finished',JSON.stringify(result),v.id);this.broadcast(result);return;
   }
   return;
  }
  if(v.type!=='command')return;
  let c;try{c=validateCommand(v.command)}catch(e){this.send(ws,{type:'result',id:v.command?.id,ok:false,message:e.message});return;}
  const previous=this.ctx.storage.sql.exec('SELECT status,result FROM commands WHERE id=?',c.id).toArray()[0];
  if(previous){this.send(ws,previous.result?JSON.parse(previous.result):{type:'accepted',id:c.id,message:'Already dispatched; command will not be repeated.'});return;}
  const d=this.desktop();if(!d){this.send(ws,{type:'result',id:c.id,ok:false,message:'Sound-room desktop is offline. Nothing was sent.'});return;}
  // No queue/replay: persist a unique command before its single dispatch.
  const desktop=d.deserializeAttachment();this.ctx.storage.sql.exec('INSERT INTO commands(id,created,status,desktop) VALUES(?,?,?,?)',c.id,Date.now(),'dispatched',desktop.id);
  this.send(d,{type:'command',command:c});this.send(ws,{type:'accepted',id:c.id});
 }
 async webSocketClose(ws,code,reason){
  const a=ws.deserializeAttachment();if(a?.role==='desktop'){
   const rows=this.ctx.storage.sql.exec("SELECT id FROM commands WHERE desktop=? AND status='dispatched'",a.id).toArray();
   for(const r of rows){const result={type:'result',id:r.id,ok:false,message:'Desktop connection ended. A mixer action may have started; check the desktop before trying again.'};this.ctx.storage.sql.exec('UPDATE commands SET status=?,result=? WHERE id=?','interrupted',JSON.stringify(result),r.id);this.broadcast(result);}
   this.broadcast({type:'desktop',online:false});
  }
  if(code!==1006)try{ws.close(code>=1000&&code<5000&&![1004,1005,1015].includes(code)?code:1000,'Connection closed')}catch{}
 }
 async webSocketError(ws){await this.webSocketClose(ws,1006,'Disconnected');}
 async alarm(){
  for(const ws of this.ctx.getWebSockets()){const a=ws.deserializeAttachment();if(a?.expires<=Date.now())ws.close(4001,'Session expired');}
  const cutoff=Date.now()-360000;
  const rows=this.ctx.storage.sql.exec("SELECT id FROM commands WHERE status='dispatched' AND created<?",cutoff).toArray();
  for(const row of rows){const result={type:'result',id:row.id,ok:false,message:'Command outcome is unconfirmed. Check mixer status before retrying.'};this.ctx.storage.sql.exec('UPDATE commands SET status=?,result=? WHERE id=?','unconfirmed',JSON.stringify(result),row.id);this.broadcast(result);}
  this.ctx.storage.sql.exec('DELETE FROM commands WHERE created<?',Date.now()-86400000);
  if(this.ctx.getWebSockets().length)await this.ctx.storage.setAlarm(Date.now()+30000);
 }
}
