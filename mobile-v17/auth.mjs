const ISSUER='https://muddy-glitter-d4b7.cloudflareaccess.com';
let cachedKeys=[],cachedAt=0;
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export async function identity(request,env){
 try{
  const token=request.headers.get('Cf-Access-Jwt-Assertion')||'',parts=token.split('.');if(parts.length!==3)return null;
  const h=JSON.parse(new TextDecoder().decode(decode(parts[0]))),c=JSON.parse(new TextDecoder().decode(decode(parts[1]))),now=Date.now()/1000;
  if(h.alg!=='RS256'||!h.kid||c.iss!==ISSUER||!Number.isFinite(c.exp)||c.exp<=now||(c.nbf&&c.nbf>now)||!(Array.isArray(c.aud)?c.aud:[c.aud]).includes(env.ACCESS_AUD))return null;
  if(Date.now()-cachedAt>3600000||!cachedKeys.some(k=>k.kid===h.kid)){const r=await fetch(ISSUER+'/cdn-cgi/access/certs');if(!r.ok)return null;cachedKeys=(await r.json()).keys||[];cachedAt=Date.now();}
  const jwk=cachedKeys.find(k=>k.kid===h.kid);if(!jwk)return null;
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1])))return null;
  const owner=String(c.email||c.sub||c.common_name||'').toLowerCase();if(!owner)return null;
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner));
  return {owner:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),expires:c.exp*1000};
 }catch{return null;}
}
