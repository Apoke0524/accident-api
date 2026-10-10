// Isolated UI review: all accounts/reports live only in this process's PostgreSQL.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {drizzle} from 'drizzle-orm/pglite';
import {prepareDatabase} from '../tests/fixtures';
import {createApp,type Database} from '../src/index';
import {createAuthWithDatabase} from '../src/auth';
import * as schema from '../src/auth-schema';

const pg=await prepareDatabase(),db=drizzle(pg,{schema});
const store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows};
const reviewMail=process.argv.includes('--mail-review'),mailLinks:string[]=[],mailCodes:string[]=[];
const fakeMail:typeof fetch=async(url,options)=>{
    if(String(url)==='https://oauth2.googleapis.com/token')return Response.json({access_token:'isolated-mail-access',token_type:'Bearer'});
    const mime=Buffer.from(JSON.parse(String(options?.body)).raw,'base64url').toString(),text=Buffer.from(mime.split('\r\n\r\n')[1].replace(/\r\n/g,''),'base64').toString();
    const link=text.match(/http:\/\/127\.0\.0\.1:8765\/#[^\s]+/)?.[0];if(link)mailLinks.push(link);
    const code=text.match(/驗證碼是：([0-9]{6})/)?.[1];if(code)mailCodes.push(code);
    return Response.json({id:'isolated-mail'});
};
const app=createApp(()=>store,(env,request,store,options)=>createAuthWithDatabase(env,request,store,db,reviewMail?fakeMail:fetch,options),reviewMail?fakeMail:fetch);
const photos=new Map<string,ArrayBuffer>();
const env={AUTH_SECRET:randomBytes(48).toString('base64url'),DATABASE_URL:'isolated',ALLOWED_ORIGINS:'http://127.0.0.1:8765',...(reviewMail?{AUTH_MAIL_ENABLED:'1',GMAIL_CLIENT_ID:'isolated-client',GMAIL_CLIENT_SECRET:'isolated-secret',GMAIL_REFRESH_TOKEN:'isolated-refresh',RIDES_ENABLED:'1'}:{}),IMAGES:{put:async(key:string,value:ArrayBuffer|ArrayBufferView)=>{photos.set(key,new Uint8Array(value as ArrayBuffer).buffer);},get:async(key:string)=>photos.get(key)||null}};
if(process.argv.includes('--moderation-fixtures')){
    for(const name of ['review-1','review-2','review-3','review-admin']){
        const response=await createAuthWithDatabase(env,new Request('http://127.0.0.1:8765/'),store,db,fakeMail).handler(new Request('http://127.0.0.1:8765/api/auth/sign-up/email',{method:'POST',headers:{Origin:'http://127.0.0.1:8765','Content-Type':'application/json'},body:JSON.stringify({email:name+'@example.invalid',password:'isolated-review-password',name})}));
        if(!response.ok)throw Error('Isolated fixture creation failed');
    }
    await pg.exec("INSERT INTO report_moderators(user_id) SELECT id FROM auth_user WHERE email='review-admin@example.invalid'");
    await pg.exec("INSERT INTO user_reports(accident_type,description,latitude,longitude,image_url) VALUES('隔離測試障礙物','只存在本機記憶體，供三帳號解除與恢復驗證。',22.7333,120.2855,'')");
}
if(process.argv.includes('--riding-fixtures')||reviewMail){
    const response=await createAuthWithDatabase(env,new Request('http://127.0.0.1:8765/'),store,db,fakeMail).handler(new Request('http://127.0.0.1:8765/api/auth/sign-up/email',{method:'POST',headers:{Origin:'http://127.0.0.1:8765','Content-Type':'application/json'},body:JSON.stringify({email:'review-rider@example.invalid',password:'isolated-review-password',name:'定位測試'})}));
    if(!response.ok)throw Error('Isolated riding fixture creation failed');
}
const root=resolve(fileURLToPath(new URL('../public-preview/',import.meta.url)));
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.mp3':'audio/mpeg','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp'};
const server=createServer(async(req,res)=>{
    try{
        const url=new URL(req.url||'/','http://127.0.0.1:8765');
        if(url.pathname==='/mobile-review'){
            const width=url.searchParams.get('width')==='320'?320:390,theme=url.searchParams.get('theme')==='dark'?'dark':'light';
            res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');
            res.end(`<html><head><title>隔離手機 UI 驗收</title><style>body{margin:0;background:#e7edf2;font:14px system-ui}nav{padding:8px}iframe{display:block;border:0;width:${width}px;height:844px;margin:0 auto}</style></head><body><nav>隔離預覽 · ${width}px · ${theme} · 不寄出真實郵件</nav><iframe title="手機帳號預覽" src="/?theme=${theme}"></iframe></body></html>`);return;
        }
        if(reviewMail&&url.pathname==='/mail-review'){
            res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');
            res.end('<h1>隔離測試信箱：沒有寄出真實郵件</h1>'+mailCodes.map(code=>'<p>隔離註冊驗證碼：'+code+'</p>').join('')+mailLinks.map((link,i)=>`<p><a href="${link}">測試信件 ${i+1}：${link.includes('verify-email')?'確認 Email':'重設密碼'}</a></p>`).join(''));return;
        }
        if(process.argv.includes('--riding-fixtures')&&url.pathname==='/__riding-fixture.js'){
            res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(await readFile(new URL('./riding-review-fixture.js',import.meta.url)));return;
        }
        if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/health')){
            const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
            const headers=new Headers();for(const [key,value]of Object.entries(req.headers))if(value)headers.set(key,Array.isArray(value)?value.join(','):value);
            const body=Buffer.concat(chunks);
            const response=await app.fetch(new Request(url,{method:req.method,headers,...(body.length?{body}:{}),duplex:'half'} as RequestInit),env);
            if(process.argv.includes('--avatar-diagnostics')&&url.pathname==='/api/profile/avatar'&&req.method==='POST'&&!response.ok){
                const markers=[];let pos=2;
                while(pos<body.length-2&&body[pos]===255){const marker=body[pos+1],length=body.readUInt16BE(pos+2);markers.push(marker.toString(16));if(marker===0xda||length<2)break;pos+=2+length;}
                console.log('Isolated avatar validation',response.status,await response.clone().text(),'JPEG marker types:',markers.join(','));
            }
            res.statusCode=response.status;response.headers.forEach((value,key)=>res.setHeader(key,value));res.end(Buffer.from(await response.arrayBuffer()));
        }else{
            const file=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
            if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
            res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');let data=await readFile(file);
            const theme=url.searchParams.get('theme');
            if(['light','dark'].includes(theme||'')){
                if(extname(file)==='.html')data=Buffer.from(data.toString().replace('href="style.css"','href="style.css?theme='+theme+'"'));
                if(extname(file)==='.css')data=Buffer.from(data.toString().replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g,theme==='dark'?'@media all':'@media not all'));
            }
            res.end(process.argv.includes('--riding-fixtures')&&extname(file)==='.html'?data.toString().replace('<head>','<head><script src="/__riding-fixture.js"></script>'):data);
        }
    }catch{res.writeHead(404).end('Unavailable');}
});
server.listen(8765,'127.0.0.1',()=>console.log('Isolated auth review: http://127.0.0.1:8765/ (no production credentials or writes)'));
async function stop(){server.close();await pg.close();process.exit(0);}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
