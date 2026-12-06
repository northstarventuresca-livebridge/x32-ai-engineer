(()=>{'use strict';
const DESKTOP='https://x32-ai-engineer-v17.globalconnectionschurch.workers.dev';
const $=id=>document.getElementById(id),setup=['/setup','/desktop'].includes(location.pathname),desktop=location.pathname==='/desktop'&&!!window.opener;
let socket,latest=null,lastSeen=0,retry,stopped=false,selectionEdited=false,online=false;
const selected=new Set(),notes={},dirtyNotes=new Set(),pending=new Map(),channelNodes=new Map(),resultNodes=new Map();
const UUID=()=>crypto.randomUUID();
$('desktop-setup').hidden=!setup;$('phone-controls').hidden=setup;$('phone-url').textContent=location.origin+'/';
fetch('/bookmarklet').then(r=>r.json()).then(v=>{$('bookmark').href=v.href}).catch(()=>{$('setup-copy').textContent='Sign in again to load the connection bookmark.'});
const status=(text,detail,good=false)=>{$('connection').textContent=text;$('detail').textContent=detail;$('dot').classList.toggle('online',good)};
function fresh(){return online&&latest&&Date.now()-lastSeen<12000;}
function controls(){const ready=fresh(),busy=latest?.busy===true||pending.size>0;for(const b of document.querySelectorAll('[data-mode]'))b.disabled=!ready||busy||!selected.size||!latest.connected;$('stop').disabled=!online;for(const [n,item] of channelNodes){item.button.disabled=!ready||busy;item.input.disabled=!ready||busy;item.applySelection();}for(const item of resultNodes.values())for(const b of item.buttons)b.disabled=!ready||busy||!item.result.canApply;}
function render(state){
 latest=state;lastSeen=Date.now();online=true;
 if(!selectionEdited){selected.clear();for(const n of state.selected||[])selected.add(n);}
 status(state.connected?'Sound room connected':'Desktop online · mixer disconnected',state.busy?'Desktop is recording, analysing or applying.':state.connected?'Using the desktop’s audio and verified mixer controls.':'Connect the existing mixer bridge on the desktop.',state.connected);
 $('count').textContent=selected.size+' selected';$('room').textContent='Room mic: '+(state.room?'on':'off')+' · follows your desktop setting';$('work').textContent=state.status||'Ready for a test.';
 for(const ch of state.channels){let item=channelNodes.get(ch.channel);if(!item){const cell=document.createElement('div'),b=document.createElement('button'),small=document.createElement('small'),name=document.createElement('span'),input=document.createElement('textarea');cell.className='channel';b.type='button';small.textContent='CH '+ch.channel;b.append(small,name);input.rows=2;input.maxLength=500;input.placeholder='Optional concern…';input.setAttribute('aria-label','Concern for CH'+ch.channel);cell.append(b,input);if(!channelNodes.size)$('channels').replaceChildren();$('channels').append(cell);
   item={cell,button:b,name,input,applySelection(){const chosen=selected.has(ch.channel);cell.classList.toggle('selected',chosen);b.setAttribute('aria-pressed',String(chosen));input.hidden=!chosen;}};channelNodes.set(ch.channel,item);
   b.onclick=()=>{selectionEdited=true;if(selected.has(ch.channel))selected.delete(ch.channel);else if(selected.size<6)selected.add(ch.channel);else{$('work').textContent='Choose up to six microphones.';return;}for(const n of channelNodes.values())n.applySelection();$('count').textContent=selected.size+' selected';controls();};
   input.oninput=()=>{notes[ch.channel]=input.value;dirtyNotes.add(ch.channel)};
  }
  item.name.textContent=ch.name;if(!dirtyNotes.has(ch.channel)){notes[ch.channel]=ch.note||'';if(document.activeElement!==item.input)item.input.value=notes[ch.channel];}item.applySelection();
 }
 const liveTokens=new Set(state.results.map(r=>r.resultToken));for(const [id,item] of resultNodes)if(!liveTokens.has(id)){item.card.remove();resultNodes.delete(id);}
 for(const result of state.results){let item=resultNodes.get(result.resultToken);if(!item){if(!resultNodes.size)$('results').replaceChildren();const card=document.createElement('article'),title=document.createElement('h3'),meter=document.createElement('div'),fill=document.createElement('div'),text=document.createElement('pre'),actions=document.createElement('div'),fast=document.createElement('button'),slow=document.createElement('button');card.className='result';meter.className='meter';meter.append(fill);actions.className='actions';fast.textContent='Fast Apply';fast.className='primary';slow.textContent='Gradual Apply';actions.append(fast,slow);card.append(title,meter,text,actions);$('results').append(card);item={card,title,fill,text,buttons:[fast,slow],result};resultNodes.set(result.resultToken,item);
   fast.onclick=()=>askApply(item.result,'instant');slow.onclick=()=>askApply(item.result,'slow');
  }item.result=result;item.title.textContent=result.title;if(item.text.textContent!==result.text)item.text.textContent=result.text;item.fill.style.width=Math.max(0,Math.min(100,(Number(result.peak)+80)/80*100))+'%';
 }
 if(!resultNodes.size)$('results').innerHTML='<div class="empty">Your next EQ results will appear here.</div>';controls();
}
function confirmAction(title,text){return new Promise(resolve=>{const d=$('confirm');$('confirm-title').textContent=title;$('confirm-text').textContent=text;d.returnValue='';d.addEventListener('close',()=>resolve(d.returnValue==='apply'),{once:true});d.showModal();});}
function sendCommand(c){if(!fresh()){$('work').textContent='Desktop connection is stale or offline. Nothing was sent.';return;}const command={id:UUID(),createdAt:Date.now(),...c};pending.set(command.id,command);socket.send(JSON.stringify({type:'command',command}));$('work').textContent='Sending to the sound-room desktop…';controls();}
async function askApply(result,speed){if(!fresh()||!result.canApply)return;const agreed=await confirmAction('Apply to '+result.title+'?',(speed==='slow'?'Gradually apply':'Quickly apply')+' the EQ and dynamics shown for this result to the physical X32. The desktop will recheck the mixer settings and verify the change.');if(agreed)sendCommand({action:'apply',channel:result.channel,resultToken:result.resultToken,speed,confirmed:true});}
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=async()=>{const mode=b.dataset.mode;if(mode==='auto'&&!await confirmAction('Start automatic EQ?','Allow the existing desktop V17 session to listen and adjust the selected microphones automatically until you press Stop?'))return;sendCommand({action:'check',mode,channels:[...selected].sort((a,b)=>a-b),notes:Object.fromEntries([...selected].map(n=>[n,notes[n]||''])),confirmed:mode==='auto'});};
$('stop').onclick=()=>{if(!online||socket?.readyState!==1)return;const c={id:UUID(),createdAt:Date.now(),action:'stop'};pending.set(c.id,c);socket.send(JSON.stringify({type:'command',command:c}));$('work').textContent='Sending Stop…';};
function connect(){
 if(stopped)return;clearTimeout(retry);if(socket&&[0,1].includes(socket.readyState))return;
 if(setup&&!desktop){status('Desktop connection setup','Use the bookmark on the running V17 page.');return;}
 status('Connecting…','Using your private church sign-in.');socket=new WebSocket(location.origin.replace(/^http/,'ws')+'/ws?role='+(desktop?'desktop':'phone'));
 socket.onopen=()=>{if(desktop){status('Connecting to V17…','Waiting for the running desktop tab.');window.opener.postMessage({source:'x32-v17-mobile',type:'hello'},DESKTOP);$('disconnect').hidden=false;}else socket.send(JSON.stringify({type:'poll'}));};
 socket.onmessage=event=>{let v;try{v=JSON.parse(event.data)}catch{return;}
  if(desktop){if(v.type==='command'||v.type==='poll')window.opener?.postMessage({source:'x32-v17-mobile',...v},DESKTOP);return;}
  if(v.type==='snapshot'){render(v.state);return;}
  if(v.type==='desktop'&&!v.online){online=false;status('Sound room offline','Keep the desktop V17 tab and its connection window open.');controls();return;}
  if(v.type==='connected'&&!v.desktopOnline){status('Waiting for sound room','Connect the existing V17 page on your desktop.');online=false;controls();return;}
  if(v.type==='accepted'){$('work').textContent='Desktop received the command. Waiting for its result…';return;}
  if(v.type==='result'){pending.delete(v.id);$('work').textContent=v.message;controls();}
 };
 socket.onclose=event=>{online=false;if(pending.size){pending.clear();$('work').textContent='Connection lost. An action may have started; check desktop status before retrying.';}status('Disconnected',event.code===4001?'Session expired. Reload this page to sign in.':'Reconnecting; commands are never replayed.');controls();if(!stopped&&event.code!==4001)retry=setTimeout(connect,2500);};
 socket.onerror=()=>status('Connection unavailable','Check your sign-in and internet connection.');
}
if(desktop){$('bookmark').hidden=true;$('setup-copy').textContent='This window links your running V17 tab to your phone. Keep both open. Closing this window disconnects mobile control and leaves V17 running.';window.addEventListener('message',event=>{if(event.origin!==DESKTOP||event.source!==window.opener||event.data?.source!=='x32-v17-desktop')return;const v=event.data;if(socket?.readyState!==1)return;if(v.type==='snapshot'){status('V17 connected','Your phone can now control this desktop session.',true);socket.send(JSON.stringify({type:'snapshot',state:v.state}));}else if(v.type==='result')socket.send(JSON.stringify({type:'result',id:v.id,ok:v.ok,message:v.message}));});}
$('disconnect').onclick=()=>{stopped=true;window.opener?.postMessage({source:'x32-v17-mobile',type:'disconnect'},DESKTOP);socket?.close(1000,'Operator disconnected');status('Mobile disconnected','Your desktop V17 session continues normally.');};
$('reconnect').onclick=()=>{stopped=false;if(socket?.readyState===1){socket.send(JSON.stringify({type:'poll'}));return;}connect();};
setInterval(()=>{if(socket?.readyState===1){socket.send(JSON.stringify({type:desktop?'ping':'poll'}));if(desktop)window.opener?.postMessage({source:'x32-v17-mobile',type:'poll'},DESKTOP);}if(!setup){if(latest&&Date.now()-lastSeen>12000){status('Desktop status is stale','Waiting for a fresh update. Controls are paused.');}controls();}},3000);
controls();connect();
})();
