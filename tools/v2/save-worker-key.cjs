// One-shot loopback credential transfer. Never writes, echoes, or returns the key.
const http=require('node:http'),path=require('node:path'),{spawn}=require('node:child_process');
const cwd=path.resolve(__dirname,'../../workers/api');let busy=false;
const server=http.createServer(async(req,res)=>{
 const origin='http://127.0.0.1:8795';
 const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
 if(req.headers.host!=='127.0.0.1:8795'){json(403,{});return;}
 if(req.method==='GET'&&req.url==='/'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
  res.end(`<!doctype html><html lang="zh-Hant"><meta name="viewport" content="width=device-width,initial-scale=1"><title>專案加密金鑰保存</title><style>body{font:16px system-ui;color:#203a4d;padding:24px}main{max-width:480px;margin:auto}input,button{width:100%;box-sizing:border-box;margin:12px 0;padding:16px;border-radius:12px}button{background:#203a4d;color:white}</style><main><h1>專案加密金鑰保存</h1><p>僅存到 Cloudflare accident-api-pilot 的 TOMTOM_API_KEY 加密 Secret。不寫入原始碼或本機檔案。完成後本頁停止接收。</p><form><label for="key">API 金鑰</label><input id="key" type="password" autocomplete="off" required><button>保存到專案加密 Secret</button></form><p id="status" role="status"></p></main><script>document.querySelector('form').onsubmit=async e=>{e.preventDefault();const input=document.querySelector('input'),status=document.querySelector('#status');status.textContent='正在加密保存…';const key=input.value;input.value='';try{const response=await fetch('/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});status.textContent=response.ok?'加密 Secret 已保存；沒有發布新版程式。':'保存失敗，金鑰未寫入本機檔案。';}catch{status.textContent='保存服務無法連線。';}};</script></html>`);return;
 }
 if(req.url!=='/save'||req.method!=='POST'||req.headers.origin!==origin||busy){json(403,{});return;}
 let body='',key;
 try{for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>1024)throw Error();}key=JSON.parse(body).key;if(typeof key!=='string'||key.length<20||key.length>256||/\s/.test(key))throw Error();}catch{json(400,{});return;}
 busy=true;
 const child=spawn(process.execPath,[path.join(cwd,'node_modules/wrangler/bin/wrangler.js'),'secret','put','TOMTOM_API_KEY','--name','accident-api-pilot','--config',path.join(cwd,'wrangler.jsonc')],{cwd,stdio:['pipe','pipe','pipe'],windowsHide:true,env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false',WRANGLER_LOG_SANITIZE:'true',WRANGLER_LOG:'error'}});
 // Consume output without logging it. Keep neither diagnostics nor credentials on disk here.
 child.stdout.on('data',()=>{});child.stderr.on('data',()=>{});child.stdin.on('error',()=>{});child.stdin.end(key+'\n');key='';body='';
 const timer=setTimeout(()=>child.kill(),60000);
 child.once('error',()=>{clearTimeout(timer);json(503,{saved:false});server.close();});
 child.once('exit',code=>{clearTimeout(timer);json(code===0?200:503,{saved:code===0});console.log(JSON.stringify({worker:'accident-api-pilot',secret:'TOMTOM_API_KEY',saved:code===0}));server.close();});
});
server.listen(8795,'127.0.0.1',()=>console.log('One-shot credential entry: http://127.0.0.1:8795/'));
setTimeout(()=>server.close(),10*60*1000).unref();
