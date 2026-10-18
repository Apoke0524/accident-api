// Disposable localhost review only: no Neon, production users, mail or external API writes.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {drizzle} from 'drizzle-orm/pglite';
import {prepareDatabase} from '../tests/fixtures';
import {createApp,type Database,type Env} from '../src/index';
import {createAuthWithDatabase,passwordFunctions} from '../src/auth';
import * as schema from '../src/auth-schema';

async function main(){
 const pg=await prepareDatabase(),store:Database={query:async(t,v)=>(await pg.query<Record<string,unknown>>(t,v)).rows};
 const hash=await passwordFunctions(store).hash('local-review-only');
 await pg.exec("INSERT INTO auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('review-admin','隔離測試管理員','review-admin@example.invalid',true,now(),now())");
 await pg.query("INSERT INTO auth_account(id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES('review-account','review-admin','credential','review-admin',$1,now(),now())",[hash]);
 await pg.exec("INSERT INTO government_demo_admin(user_id,login_name) VALUES('review-admin','admin')");
 await pg.exec("INSERT INTO auth_reports(accident_type,location_name,situation,description,latitude,longitude,user_id) VALUES ('施工','高雄市楠梓區大學路與藍田路口','單線通行','隔離測試通報，非真實路況。',22.735,120.286,'test-user'),('障礙物','臺北市中正區忠孝西路一段','部分受阻','本機測試：路面障礙物。',25.047,121.517,'test-user'),('車禍','高雄市三民區博愛一路','請減速通行','本機測試：較早紀錄。',22.653,120.302,'test-user'),('其他','位置未確認','','本機測試：待審核，不進入示範管理。',22.73,120.28,'test-user')");
 await pg.exec("UPDATE auth_reports SET created_at=now()-interval '7 days' WHERE id=3;INSERT INTO report_moderation(report_id,status) VALUES(1,'active'),(2,'active'),(3,'active'),(4,'pending') ON CONFLICT DO NOTHING;INSERT INTO government_report_progress(report_id,stage,revision,updated_at) VALUES(1,'accepted',1,now());INSERT INTO government_report_events(report_id,action,old_stage,new_stage,actor_id,internal_note,public_message) VALUES(1,'update','none','accepted','review-admin','內部測試：不應公開','已收到示範通報，正在確認處理方式。')");
 const db=drizzle(pg,{schema}),port=Number(process.argv.find(a=>a.startsWith('--port='))?.slice(7)||8840),origin='http://127.0.0.1:'+port;
 const env:Env={GOVERNMENT_DEMO_ENABLED:'1',AUTH_SECRET:'localhost-disposable-review-secret-at-least-32',DATABASE_URL:'local-isolated',ALLOWED_ORIGINS:origin};
 const app=createApp(()=>store,(e,r,s,o)=>o?.government?createAuthWithDatabase(e,r,s,db,fetch,o):{handler:async()=>new Response(JSON.stringify(new URL(r.url).pathname==='/api/auth/get-session'?{user:{id:'test-user',email:'fixture@example.invalid',name:'本機測試者'},session:{id:'isolated-public'}}:null),{headers:{'Content-Type':'application/json'}}),api:{getSession:async()=>({user:{id:'test-user',email:'fixture@example.invalid',name:'本機測試者'},session:{id:'isolated-public'}})}});
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public-preview');
 const server=createServer(async(req,res)=>{try{
  if(req.headers.host!=='127.0.0.1:'+port){res.writeHead(403);res.end();return;}
  const url=new URL(req.url||'/',origin);
  if(url.pathname.startsWith('/api/')){
   let body=Buffer.alloc(0);for await(const chunk of req){body=Buffer.concat([body,chunk]);if(body.length>200000){res.writeHead(413);res.end();return;}}
   const response=await app.fetch(new Request(url,{method:req.method,headers:req.headers as Record<string,string>,...(body.length?{body}: {})}),env);
   const headers:Record<string,string|string[]>=Object.fromEntries(response.headers);const cookies=response.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;
   res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  let name=decodeURIComponent(url.pathname).replace(/^\//,'')||'index.html';
  if(name.split('/').some(p=>p.startsWith('.'))||!['GET','HEAD'].includes(req.method||'')){res.writeHead(404);res.end();return;}
  const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)||(await stat(file)).isDirectory()){res.writeHead(404);res.end();return;}
  let bytes=await readFile(file);
  // Prevent the review page from requesting a tester's real location.
  if(name==='index.html')bytes=Buffer.from(bytes.toString().replace('<head>',`<head><script>Object.defineProperty(navigator,'geolocation',{value:{watchPosition(_ok,fail){queueMicrotask(()=>fail?.({code:1}));return 0;},getCurrentPosition(_ok,fail){queueMicrotask(()=>fail?.({code:1}));},clearWatch(){}}});</script>`));
  if(name.endsWith('.css')&&['light','dark'].includes(url.searchParams.get('theme')||''))bytes=Buffer.from(bytes.toString().replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g,url.searchParams.get('theme')==='dark'?'@media all':'@media not all'));
  if(name==='index.html'&&['light','dark'].includes(url.searchParams.get('theme')||''))bytes=Buffer.from(bytes.toString().replace('href="style.css"','href="style.css?theme='+url.searchParams.get('theme')+'"'));
  if(name==='admin.html'&&url.searchParams.has('theme'))bytes=Buffer.from(bytes.toString().replace('href="government.css"','href="government.css?theme='+url.searchParams.get('theme')+'"'));
  const type=({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'} as Record<string,string>)[path.extname(file)]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end();}});
 server.listen(port,'127.0.0.1',()=>console.log('Disposable government UI review: '+origin+'/admin.html (admin / local-review-only, test data only)'));
 process.on('SIGTERM',()=>server.close(()=>void pg.close()));
}
void main().catch(()=>{console.error('Isolated government review could not start');process.exitCode=1;});
