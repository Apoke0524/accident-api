// Local UI fixtures only. No external API, production login, writes or database.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const snapshot=JSON.parse(fs.readFileSync(path.join(root,'docs/v2/route-probe-results.json')));
const user={id:'local-route-review',name:'路線測試',email:'review@example.invalid'};
const files=new Map([['/','index.html'],['/style.css','style.css'],['/route-fixture.js','tools/v2/route-fixture.js']]);
files.set('/ride-fixture.js','tools/v2/ride-fixture.js');
for(const dir of ['JS','data','assets/motorcycles','alert/audio']) {
 const visit=relative=>{for(const entry of fs.readdirSync(path.join(root,relative),{withFileTypes:true})){const file=relative+'/'+entry.name;if(entry.isDirectory())visit(file);else if(/\.(js|json|webp|png|jpg|svg|mp3|wav|ogg)$/.test(file))files.set('/'+file,file);}};
 visit(dir);
}
for(const file of ['alert.png','my-moto.png'])if(fs.existsSync(path.join(root,file)))files.set('/'+file,file);
function createServer(options={}){return http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 const read=async(limit)=>{let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>limit)throw {status:413,code:'request_too_large'};}try{return JSON.parse(body);}catch{throw {status:400,code:'invalid_request'};}};
 const localOrigin='http://'+req.headers.host;
 const allowedHost=/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host||'');
 if(!allowedHost){json(403,{error:'invalid_host'});return;}
 if(options.rides&&(url.pathname==='/api/rides'||url.pathname.startsWith('/api/rides/')||url.pathname==='/api/profile'||url.pathname==='/api/account/security')){
  try{const body=req.method==='POST'?await read(192*1024):undefined;
   const request=new Request(localOrigin+req.url,{method:req.method,headers:{...(req.headers.origin?{Origin:req.headers.origin}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
   const response=await options.rides(request);if(response.headers.get('Content-Type')==='application/pdf'){res.writeHead(response.status,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="riding-report.pdf"','Cache-Control':'no-store'});res.end(Buffer.from(await response.arrayBuffer()));}else json(response.status,await response.json());
  }catch(error){json(error.status||503,{error:error.code||'local_ride_unavailable'});}return;
 }
 if(options.live&&req.method==='POST'&&req.headers.origin!==localOrigin){json(403,{error:'invalid_origin'});return;}
 if(options.live&&url.pathname==='/local/places-key') {
  if(req.method==='POST'){try{const input=await read(2048);if(typeof input.key!=='string'||input.key.length<10||input.key.length>256||/\s/.test(input.key))throw {status:400,code:'invalid_key'};options.setKey(input.key);json(200,{configured:true});}catch(error){json(error.status||400,{error:error.code||'invalid_key'});}return;}
  if(req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'});res.end(`<!doctype html><html lang="zh-Hant"><meta name="viewport" content="width=device-width,initial-scale=1"><title>本機 TomTom 設定</title><style>body{font:16px system-ui;background:#f3f6f8;color:#203a4d;margin:0;padding:24px}main{max-width:480px;margin:8vh auto;background:white;padding:28px;border-radius:24px}input,button{box-sizing:border-box;width:100%;padding:15px;margin:12px 0;border-radius:12px;border:1px solid #ccd7df;font:inherit}button{background:#203a4d;color:white}p{line-height:1.7}a{color:#1769af}</style><main><h1>TomTom 免費搜尋試用</h1><p>請從 TomTom「API & SDK Keys」複製金鑰，貼在這裡。只存於本機測試程式記憶體，關閉程式即清除。搜尋時只傳送給 TomTom，不寫入檔案、GitHub 或聊天。</p><form><label for="key">API 金鑰</label><input id="key" type="password" autocomplete="off" required><button>啟用本機試用</button></form><p id="message" role="status"></p><a href="/?theme=light">回到地圖測試</a></main><script>document.querySelector('form').onsubmit=async e=>{e.preventDefault();const input=document.querySelector('input'),message=document.querySelector('#message');try{const response=await fetch('/local/places-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:input.value.trim()})});input.value='';message.textContent=response.ok?'設定完成，可以回地圖測試搜尋。':'設定失敗，請重新複製金鑰。';}catch{input.value='';message.textContent='本機程式無法連線。';}};</script></html>`);return;}
 }
 if(options.live&&url.pathname==='/api/places/config'&&req.method==='GET'){json(200,options.config());return;}
 if(options.live&&url.pathname==='/api/places/search'&&req.method==='POST'){try{json(200,await options.places(await read(1024)));}catch(error){json(error.status||503,{error:error.code||'places_unavailable'});}return;}
 if(url.pathname==='/api/routes/candidates'&&req.method==='POST') {
  if(options.live){try{json(200,await options.route(await read(4096)));}catch(error){json(error.status||503,{error:error.code||'routing_unavailable'});}return;}
  let body='';for await(const chunk of req){body+=chunk;if(body.length>4096){json(413,{});return;}}
  let input;try{input=JSON.parse(body);}catch{json(400,{});return;}
  if(!Array.isArray(input.excluded)||input.excluded.length>8){json(400,{});return;}
  const item=snapshot.results.find(row=>row.id==='kaohsiung-chengcing');
  // Refuse arbitrary locations: this UI preview only reproduces a public fixture.
  if(![input.origin?.lat,input.origin?.lng,input.destination?.lat,input.destination?.lng].every(Number.isFinite)||Math.abs(input.origin.lat-22.639)>.00001||Math.abs(input.origin.lng-120.3028)>.00001||Math.abs(input.destination.lat-22.6512)>.00001||Math.abs(input.destination.lng-120.3494)>.00001){json(422,{error:'outside_fixture'});return;}
  const candidates=item.candidates.filter(row=>row.id.startsWith(input.excluded.length?'avoid-':'baseline-')).slice(0,3).map(row=>({...row}));
  if(options.routeFixture){json(200,await options.routeFixture(input));return;}
  if(url.searchParams.get('scenario')==='cap'&&input.excluded.length)for(const row of candidates)row.duration=item.selection.fastest.duration*1.7;
  json(200,{candidates});return;
 }
 if(req.method==='GET'&&url.pathname.startsWith('/api/')) {
  if(url.pathname==='/api/auth/get-session'&&url.searchParams.get('preview')==='signed-out'){json(200,null);return;}
  const fixtures={'/api/auth/config':{emailEnabled:true,googleEnabled:false},'/api/auth/get-session':{user,session:{id:'local-only'}},'/api/reports':[],
   '/api/profile':{nickname:user.name,commuteDeparture:'',commuteReturn:'',motorcycleBrand:'',motorcycleModel:'',motorcycleAge:null,hasAvatar:false},'/api/moderation/access':{canModerate:false}};
  if(Object.hasOwn(fixtures,url.pathname)){json(200,fixtures[url.pathname]);return;}
 }
 const file=files.get(url.pathname);if(!file||!['GET','HEAD'].includes(req.method)){json(404,{});return;}
 try {
  let bytes=fs.readFileSync(path.join(root,file));
  if(file==='index.html')bytes=Buffer.from(bytes.toString().replace('<head>','<head>'+(options.live?'<script>window.LOCAL_ROUTE_PREVIEW="live";</script>':'')+'<script src="/route-fixture.js"></script>'+(options.rides?'<script src="/ride-fixture.js"></script>':'')));
  if(file==='style.css'&&['light','dark'].includes(url.searchParams.get('theme')))bytes=Buffer.from(bytes.toString().replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g,url.searchParams.get('theme')==='dark'?'@media all':'@media not all'));
  const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav'}[path.extname(file)];
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{json(500,{error:'fixture_unavailable'});}
});}
if(require.main===module)createServer().listen(8794,'127.0.0.1',()=>console.log('Local app fixtures: http://127.0.0.1:8794/?theme=light'));
module.exports={createServer};
