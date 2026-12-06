import {identity} from './auth.mjs';
import {HTML,CSS,JS,BOOKMARK,ICON,QR} from './assets.mjs';
export {MobileRoom} from './relay.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','cross-origin-opener-policy':'unsafe-none','content-security-policy':"default-src 'self'; connect-src 'self' wss://x32-v17-mobile.globalconnectionschurch.workers.dev; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"};
export default{async fetch(request,env){
 try{
  const who=await identity(request,env);if(!who)return Response.json({error:'Church sign-in required'},{status:401,headers});
  const u=new URL(request.url),p=u.pathname;
  if(p==='/ws'){
   if(request.headers.get('Origin')!==u.origin)return new Response('Origin denied',{status:403,headers});
   const stub=env.ROOM.getByName(who.owner),h=new Headers(request.headers);h.set('X-Remote-Expires',String(who.expires));return stub.fetch(new Request(request,{headers:h}));
  }
  if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
  const routes={'/':[HTML,'text/html; charset=utf-8'],'/setup':[HTML,'text/html; charset=utf-8'],'/desktop':[HTML,'text/html; charset=utf-8'],'/app.js':[JS,'application/javascript; charset=utf-8'],'/style.css':[CSS,'text/css; charset=utf-8'],'/icon.svg':[ICON,'image/svg+xml'],'/bookmarklet':[JSON.stringify({href:BOOKMARK}),'application/json'],'/manifest.webmanifest':[JSON.stringify({name:'X32 Mobile V17',short_name:'X32 Mobile',start_url:'/',display:'standalone',background_color:'#07171f',theme_color:'#07171f',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]}),'application/manifest+json']};
  if(p==='/phone-qr.svg')return new Response(QR,{headers:{...headers,'content-type':'image/svg+xml'}});
  const r=routes[p];return r?new Response(r[0],{headers:{...headers,'content-type':r[1]}}):new Response('Not found',{status:404,headers});
 }catch{console.error('mobile_request_failed');return Response.json({error:'Mobile connection unavailable'},{status:503,headers});}
}};
