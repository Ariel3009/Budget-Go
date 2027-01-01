(()=>{const C=window.BG_CONFIG||{},on=!!(C.url&&C.cle);
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},put=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
async function api(path,{method='GET',body,token,prefer}={}){const h={apikey:C.cle,'Content-Type':'application/json'};if(token)h.Authorization='Bearer '+token;if(prefer)h.Prefer=prefer;
const r=await fetch(C.url+path,{method,headers:h,body:body&&JSON.stringify(body),cache:'no-store'}),t=await r.text(),j=t?JSON.parse(t):null;
if(!r.ok)throw Object.assign(new Error(j?.msg||j?.error_description||j?.message||j?.error||'Erreur '+r.status),{status:r.status});return j}
const keep=j=>{put('bg_session',{access_token:j.access_token,refresh_token:j.refresh_token,expires_at:j.expires_at||Date.now()/1000+j.expires_in,user:{id:j.user.id,email:j.user.email}})};
async function token(){const s=get('bg_session');if(!s)throw new Error('Non connecté');if(s.expires_at-60>Date.now()/1000)return s.access_token;
try{const j=await api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:s.refresh_token}});keep(j);return j.access_token}catch(e){if(e.status==400||e.status==401)localStorage.removeItem('bg_session');throw e}}
const auth=async(path,body,method='POST')=>api(path,{method,body,token:await token()});
const back=()=>encodeURIComponent(location.origin+location.pathname);
const canon=o=>Array.isArray(o)?'['+o.map(canon)+']':o&&typeof o=='object'?'{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canon(o[k]))+'}':JSON.stringify(o);
const hash=s=>{let h=5381;for(let i=0;i<s.length;i++)h=h*33+s.charCodeAt(i)|0;return h+':'+s.length};
const filled=d=>!!d&&(['ops','rec','stock','hist','ai','extra'].some(k=>d[k]?.length)||!!d.solde||Object.keys(d.plan||{}).length>0);
async function premium(){const [a]=await auth('/rest/v1/abonnements?select=statut,fin',undefined,'GET');return !!a&&['active','trialing'].includes(a.statut)&&Date.parse(a.fin)+2592e5>Date.now()}
let busy=false;
/* choix : undefined (automatique), 'local' (garder cet appareil) ou 'distant' (garder le compte) */
async function sync(choix){const s=get('bg_session');if(!on||!s||busy)return 'inactif';busy=true;
try{const uid=s.user.id,prem=await premium();if(!prem&&choix!='distant')return 'gratuit';
const [row]=await auth('/rest/v1/sauvegardes?select=data,version',undefined,'GET'),raw=localStorage.getItem('bg1');let local=null;
if(raw!==null){try{local=JSON.parse(raw)}catch(e){return 'illisible'}}
const m=get('bg_sync'),mine=m?.u===uid,mark=(v,d)=>put('bg_sync',{u:uid,v,h:hash(canon(d)),le:Date.now()});
const push=async()=>{const r=await api('/rest/v1/sauvegardes'+(row?`?user_id=eq.${uid}&version=eq.${row.version}`:''),{method:row?'PATCH':'POST',token:await token(),prefer:'return=representation',body:row?{data:local,version:row.version+1}:{user_id:uid,data:local,version:1}});if(!r.length)return 'conflit';mark(r[0].version,local);return 'envoye'};
if(!row){if(!filled(local))return 'ok';if(m&&!mine&&choix!='local')return 'conflit';return await push()}
if(local&&canon(local)==canon(row.data)){mark(row.version,local);return 'ok'}
const apply=()=>{if(!Array.isArray(row.data?.ops))return 'illisible';if(localStorage.getItem('bg1')!==raw)return 'attente';if(raw!==null)localStorage.setItem('bg1_avant',raw);localStorage.setItem('bg1',JSON.stringify(row.data));mark(row.version,row.data);return 'recu'};
if(choix=='distant')return apply();if(choix=='local')return await push();
if(raw===null||!mine&&!filled(local))return apply();
if(mine&&row.version===m.v)return await push();
if(mine&&hash(canon(local))===m.h)return apply();
return 'conflit'}finally{busy=false}}
window.BG={on,C,sync,premium,session:()=>get('bg_session'),meta:()=>get('bg_sync'),
async inscription(email,password){const j=await api('/auth/v1/signup?redirect_to='+back(),{method:'POST',body:{email,password}});if(j.access_token){keep(j);return true}return false},
async connexion(email,password){keep(await api('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}))},
oubli:email=>api('/auth/v1/recover?redirect_to='+back(),{method:'POST',body:{email}}),
motDePasse:password=>auth('/auth/v1/user',{password},'PUT'),
async retourEmail(){const p=new URLSearchParams(location.hash.slice(1));if(!on||!p.get('access_token'))return '';history.replaceState(null,'',location.pathname);const user=await api('/auth/v1/user',{token:p.get('access_token')});keep({access_token:p.get('access_token'),refresh_token:p.get('refresh_token'),expires_in:+p.get('expires_in'),user});return p.get('type')},
async deconnexion(){try{await auth('/auth/v1/logout?scope=local')}catch(e){}localStorage.removeItem('bg_session')},
async paiement(offre){const j=await auth('/functions/v1/paiement',{offre});location.href=j.url},
async supprimer(){await auth('/rest/v1/rpc/supprimer_compte',{});localStorage.removeItem('bg_session');localStorage.removeItem('bg_sync')}};
/* synchronisation automatique dans l'application */
if(on&&document.getElementById('app')){const typing=()=>['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||[...document.querySelectorAll('#app input,#app textarea')].some(e=>!['checkbox','file'].includes(e.type)&&!e.readOnly&&e.value!==e.defaultValue);
const run=async()=>{if(document.hidden||typing())return;try{const r=await sync();if(r=='recu')location.reload();if(r=='conflit'&&!document.getElementById('bg-conflit'))document.body.insertAdjacentHTML('afterbegin','<a id="bg-conflit" href="compte.html" style="display:block;padding:14px;background:#a25a12;color:#fff;text-align:center">Deux versions de vos données : choisir laquelle garder</a>')}catch(e){}};
run();setInterval(run,20000);addEventListener('online',run);document.addEventListener('visibilitychange',run)}})();
