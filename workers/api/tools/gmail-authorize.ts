// One-time, loopback-only setup. Credentials remain in memory and Cloudflare Secrets.
// Does not ship in the preview bundle. Requires explicit owner authorization.
import {createServer} from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const origin='http://127.0.0.1:8770',redirect=origin+'/callback',sender='accidentapi.notify@gmail.com';
const scope='https://www.googleapis.com/auth/gmail.send';
const csrf=randomBytes(32).toString('base64url');
let client:{id:string;secret:string}|null=null,pending:{state:string;verifier:string;expires:number}|null=null;
let refresh='',stage='等待設定專用 OAuth 用戶端。',busy=false,completed=false;
function same(a:string,b:string){const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb);}
async function token(body:URLSearchParams){
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('token_failed');
 return await response.json() as {refresh_token?:string;access_token?:string;scope?:string};
}
async function saveSecrets(){
 if(!client||!refresh)throw Error('not_authorized');
 const access=await token(new URLSearchParams({client_id:client.id,client_secret:client.secret,refresh_token:refresh,grant_type:'refresh_token'}));
 if(!access.access_token)throw Error('missing_access');
 const mime=`From: ${sender}\r\nTo: ${sender}\r\nSubject: accident-api Gmail delivery test\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from('專用 Gmail 寄信測試成功。這不是密碼重設或 Email 驗證信，沒有使用者密碼、騎乘資料或登入連結。').toString('base64')}`;
 const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/'+encodeURIComponent(sender)+'/messages/send',{method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+access.access_token,'Content-Type':'application/json'},body:JSON.stringify({raw:Buffer.from(mime).toString('base64url')}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('self_test_failed');await response.body?.cancel();
 const secrets=JSON.stringify({GMAIL_CLIENT_ID:client.id,GMAIL_CLIENT_SECRET:client.secret,GMAIL_REFRESH_TOKEN:refresh});
 await new Promise<void>((resolve,reject)=>{
  const child=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url)),'secret','bulk'],{cwd:fileURLToPath(new URL('../',import.meta.url)),windowsHide:true,stdio:['pipe','pipe','pipe']});
  // Drain without printing CLI responses or credentials.
  child.stdout.resume();child.stderr.resume();child.stdin.on('error',()=>{});child.stdin.end(secrets);
  child.on('error',()=>reject(Error('secret_upload_failed')));child.on('exit',code=>code===0?resolve():reject(Error('secret_upload_failed')));
 });
 client=null;refresh='';pending=null;completed=true;stage='Google 已接受寄送到專用信箱的測試信；三項憑證已存入 Cloudflare 加密 Secret。請到 Gmail 確認收件。';
}
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
 const respond=(status:number,message:string)=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(message);};
 try{
  if(req.headers.host!=='127.0.0.1:8770')return respond(403,'Invalid host');
  const url=new URL(req.url||'/',origin);
  if(req.method==='POST'){
   if(req.headers.origin!==origin)return respond(403,'Invalid origin');
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>16384)return respond(413,'Too large');}
   const input=JSON.parse(body);if(!same(String(input.csrf||''),csrf))return respond(403,'Invalid request');
   if(busy)return respond(409,'Please wait');
   if(url.pathname==='/configure'){
    if(completed||pending||refresh)return respond(409,'Authorization in progress or completed');
    if(typeof input.id!=='string'||!/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(input.id)||typeof input.secret!=='string'||!/^GOCSPX-[A-Za-z0-9_-]{20,}$/.test(input.secret))return respond(400,'Invalid client');
    client={id:input.id,secret:input.secret};stage='用戶端已存在本機記憶體；下一步只申請 gmail.send。';return respond(200,'Configured');
   }
   if(url.pathname==='/store'){
    busy=true;try{await saveSecrets();respond(200,stage);}catch{stage='寄信測試或加密 Secret 儲存未完成；請核對專用帳戶與 Gmail API 設定，再重試。';respond(503,stage);}finally{busy=false;}return;
   }
   return respond(404,'Not found');
  }
  if(url.pathname==='/authorize'&&req.method==='GET'){
   if(!client||refresh)return respond(409,'Not ready');
   // An owner can retry after Google denies a request. Starting again invalidates
   // the prior state; a stale callback can never redeem the new authorization.
   if(req.headers['sec-fetch-site']&& !['same-origin','none'].includes(String(req.headers['sec-fetch-site'])))return respond(403,'Invalid origin');
   pending={state:randomBytes(32).toString('base64url'),verifier:randomBytes(48).toString('base64url'),expires:Date.now()+15*60000};
   const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth');auth.search=new URLSearchParams({client_id:client.id,redirect_uri:redirect,response_type:'code',scope,access_type:'offline',prompt:'consent',login_hint:sender,state:pending.state,code_challenge:createHash('sha256').update(pending.verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
   res.writeHead(302,{Location:auth.href});res.end();return;
  }
  if(url.pathname==='/callback'&&req.method==='GET'){
   if(!client||!pending||pending.expires<Date.now()||!same(url.searchParams.get('state')||'',pending.state))return respond(400,'Invalid or expired authorization');
   const attempt=pending;pending=null;
   const code=url.searchParams.get('code');if(!code){stage='Google 授權未完成。';res.writeHead(303,{Location:origin});res.end();return;}
   const data=await token(new URLSearchParams({client_id:client.id,client_secret:client.secret,code,redirect_uri:redirect,grant_type:'authorization_code',code_verifier:attempt.verifier}));
   if(!data.refresh_token||!data.scope||data.scope.split(' ').some(s=>s!==scope))throw Error('Unexpected scopes');
   refresh=data.refresh_token;stage='gmail.send 授權已完成，準備寄一封測試信到同一信箱並保存加密 Secret。';
   res.writeHead(303,{Location:origin});res.end();return;
  }
  if(url.pathname!=='/'||req.method!=='GET')return respond(404,'Not found');
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(`<!doctype html><html lang="zh-Hant"><meta name="viewport" content="width=device-width,initial-scale=1"><title>專用 Gmail 寄信設定</title><style>body{font:16px system-ui;background:#eef3f7;color:#203a4d;margin:0;padding:24px}main{max-width:500px;margin:5vh auto;background:white;padding:28px;border-radius:24px}input,button,a{box-sizing:border-box;width:100%;padding:14px;margin:8px 0;font:inherit}input,button{border:1px solid #cad7e0;border-radius:12px}button{background:#203a4d;color:white}a{display:block}p{line-height:1.7}</style><main><h1>專用 Gmail 寄信設定</h1><p>${stage}</p><p>只使用 ${sender} 的 gmail.send；不讀取信箱。憑證只存本機記憶體與 Cloudflare Secret，不放 GitHub。</p>${completed?'<p>設定完成，可以關閉此頁。</p>':!client&&!refresh?'<form><label>OAuth Client ID<input id="id" autocomplete="off" required></label><label>OAuth Client Secret<input id="secret" type="password" autocomplete="off" required></label><button>存入本機記憶體</button></form>':client&&!refresh?'<a href="/authorize">前往 Google 授權</a>':refresh?'<button id="store">寄測試信並保存加密 Secret</button>':''}<p id="message" role="status"></p></main><script>const csrf=${JSON.stringify(csrf)};const send=async(path,body)=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,csrf})});if(!r.ok)throw Error(await r.text());location.replace('/');};document.querySelector('form')?.addEventListener('submit',async e=>{e.preventDefault();const id=document.querySelector('#id').value,secret=document.querySelector('#secret').value;document.querySelector('#secret').value='';try{await send('/configure',{id,secret});}catch{document.querySelector('#message').textContent='設定失敗，請核對用戶端。';}});document.querySelector('#store')?.addEventListener('click',async e=>{e.target.disabled=true;try{await send('/store',{});}catch{document.querySelector('#message').textContent='寄信或儲存未完成，請重新整理查看狀態。';e.target.disabled=false;}});</script></html>`);
 }catch{stage='設定未完成，請重新確認授權。';respond(503,stage);}
});
server.listen(8770,'127.0.0.1',()=>console.log('Gmail setup ready on loopback port 8770; no credential logging.'));
const stop=()=>{client=null;pending=null;refresh='';server.close();process.exit(0);};
process.on('SIGINT',stop);process.on('SIGTERM',stop);setTimeout(stop,60*60000).unref();
