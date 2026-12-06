/* Runs only when the sound-room operator clicks their connection bookmark. */
function connectV17(){
 'use strict';
 const REMOTE='https://x32-v17-mobile.globalconnectionschurch.workers.dev';
 const DESKTOP='https://x32-ai-engineer-v17.globalconnectionschurch.workers.dev';
 if(location.origin!==DESKTOP||!window.X32UnifiedEngine){alert('Open the running X32 AI Engineer V17 page, then click Connect V17 Mobile.');return;}
 if(window.X32MobileConnector){window.X32MobileConnector.focus();return;}
 const popup=window.open(REMOTE+'/desktop','x32-v17-mobile','popup,width=520,height=620');
 if(!popup){alert('Allow this connection window to open, then click the bookmark again.');return;}
 const tokens=new WeakMap(),seen=new Map();let activeApply=false,grant=null,disconnected=false;
 const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],engine=window.X32UnifiedEngine;
 function number(button){return Number(button.textContent.match(/CH(\d+)\s*·/)?.[1]);}
 function choices(){return all('#x32-multi-options button').filter(b=>number(b));}
 function cards(){return all('#x32-multi-results > section');}
 function cardChannel(card){return Number(card.querySelector('strong')?.textContent.match(/^CH(\d+)\s*·/)?.[1]);}
 function token(card){if(!tokens.has(card))tokens.set(card,crypto.randomUUID());return tokens.get(card);}
 function snapshot(){
  const selected=engine.selected(),busy=engine.busy()||activeApply;
  return {version:'V17',connected:window.X32StageReadback?.()?.connected===true,busy,mode:engine.active(),selected,
   room:$('#x32-one-room')?.checked===true,status:$('#x32-multi-state')?.textContent||$('#x32-one-work')?.textContent||'',
   channels:choices().map(b=>({channel:number(b),name:b.textContent.replace(/^[✓□]\s*/,'').replace(/^CH\d+\s*·\s*/,''),selected:selected.includes(number(b)),note:window.X32History?.note(number(b))||''})),
   results:cards().map(card=>{const channel=cardChannel(card),button=card.querySelector('button'),meter=card.querySelector('meter');return {channel,title:card.querySelector('strong')?.textContent||'',resultToken:token(card),text:card.innerText.slice(0,10000),peak:meter?meter.value:null,canApply:!busy&&button?.disabled===false&&/^Apply suggested settings/.test(button.textContent)};})};
 }
 function send(data){if(!disconnected&&!popup.closed)popup.postMessage({source:'x32-v17-desktop',...data},REMOTE);}
 function select(ids,notes){
  if(!ids.length||ids.length>6||new Set(ids).size!==ids.length||ids.some(n=>!choices().some(b=>number(b)===n)))throw Error('Invalid microphone selection');
  for(const n of [...engine.selected()])if(!ids.includes(n))choices().find(b=>number(b)===n)?.click();
  for(const n of ids)if(!engine.selected().includes(n))choices().find(b=>number(b)===n)?.click();
  for(const n of ids){if(notes&&typeof notes[n]==='string'){window.X32History?.setNote(n,notes[n]);const box=$('textarea[aria-label^="Optional concern for CH'+n+' "]');if(box){box.value=notes[n];box.dispatchEvent(new Event('input',{bubbles:true}));}}}
 }
 async function execute(c){
  if(!c||typeof c.id!=='string'||Math.abs(Date.now()-c.createdAt)>15000)throw Error('Command expired; nothing started');
  if(seen.has(c.id))return seen.get(c.id);
  seen.set(c.id,'Command already received; it will not be repeated.');if(seen.size>300)seen.delete(seen.keys().next().value);
  if(c.action==='stop'){const button=$('#x32-one-stop');if(typeof button?.onclick==='function')button.onclick();else engine.stop();return 'Stop sent to the existing desktop controls. Check the displayed mixer status.';}
  if(engine.busy()||activeApply)throw Error('Desktop is recording, analysing or applying. Wait, or press Stop.');
  if(c.action==='check'){
   if(!['speaking','singing','live','auto'].includes(c.mode)||(c.mode==='auto'&&c.confirmed!==true))throw Error('Invalid or unconfirmed mode');
   if(window.X32StageReadback?.()?.connected!==true)throw Error('The desktop mixer bridge is not connected');
   select(c.channels,c.notes);const mode=$('[data-one-mode="'+c.mode+'"]');if(!mode||mode.disabled)throw Error('That desktop mode is unavailable');mode.click();return 'Started '+c.mode+' on CH'+c.channels.join(', CH')+'. Watch the results below.';
  }
  if(c.action==='apply'){
   if(c.confirmed!==true||!['instant','slow'].includes(c.speed))throw Error('Apply was not confirmed');
   const card=cards().find(e=>cardChannel(e)===c.channel&&token(e)===c.resultToken),button=card?.querySelector('button');
   if(!card||!button||button.disabled||!/^Apply suggested settings/.test(button.textContent))throw Error('That result is no longer available. Run a fresh test.');
   const target=[...card.querySelectorAll('.x32-eq-apply-choice button')].find(b=>b.textContent===(c.speed==='slow'?'Gradual Apply EQ':'Fast Apply EQ'));
   if(!target||target.disabled||typeof target.onclick!=='function')throw Error('Desktop Apply is unavailable');
   const original=window.confirm,prefix=(c.speed==='slow'?'GRADUAL':'FAST')+' EQ APPLY\n\nAPPLY THE FOUR SUGGESTED EQ BANDS TO PHYSICAL X32 CH'+c.channel+' (';
   let used=false;activeApply=true;const until=Date.now()+20000;
   const replacement=message=>{if(!used&&Date.now()<until&&String(message).startsWith(prefix)){used=true;window.confirm=original;return true;}return original.call(window,message);};
   grant=()=>{if(window.confirm===replacement)window.confirm=original;};window.confirm=replacement;
   const timer=setTimeout(grant,20000);
   try{await target.onclick();if(!used)throw Error('The desktop did not reach the expected Apply confirmation; check its result.');const text=card.innerText;if(!/applied and VERIFIED by mixer/.test(text))throw Error(text.slice(-1800)||'Mixer application was not verified');return 'Applied and VERIFIED by mixer on CH'+c.channel+'.';}
   finally{clearTimeout(timer);grant();grant=null;activeApply=false;}
  }
  throw Error('Unknown remote command');
 }
 async function receive(event){
  if(event.origin!==REMOTE||event.source!==popup||event.data?.source!=='x32-v17-mobile')return;
  const v=event.data;
  if(v.type==='poll'||v.type==='hello'){send({type:'snapshot',state:snapshot()});return;}
  if(v.type==='disconnect'){disconnect();return;}
  if(v.type!=='command')return;
  const c=v.command;try{const message=await execute(c);send({type:'result',id:c.id,ok:true,message});}catch(e){send({type:'result',id:c?.id,ok:false,message:String(e.message||e)});}send({type:'snapshot',state:snapshot()});
 }
 function disconnect(){disconnected=true;window.removeEventListener('message',receive);clearInterval(timer);grant?.();delete window.X32MobileConnector;}
 window.addEventListener('message',receive);const timer=setInterval(()=>{if(popup.closed){disconnect();return;}send({type:'snapshot',state:snapshot()})},1500);
 window.X32MobileConnector={focus:()=>popup.focus(),disconnect};
}
