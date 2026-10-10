// Allowlist only: no repository directory listing, credentials, APIs or external requests.
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const files=new Map([
 ['/',path.join(__dirname,'route-review.html')],['/route-review.css',path.join(__dirname,'route-review.css')],['/route-review.js',path.join(__dirname,'route-review.js')],
 ['/sensors',path.join(__dirname,'sensor-probe.html')],['/sensor-quality.js',path.join(__dirname,'sensor-quality.js')],['/sensor-probe.js',path.join(__dirname,'sensor-probe.js')],
 ['/route-snapshot.json',path.join(root,'docs/v2/route-probe-results.json')],['/road-snapshot.json',path.join(root,'docs/v2/road-evidence.json')]
]);
function createServer(){return http.createServer(async(req,res)=>{
 let file;try{file=files.get(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400);res.end();return;}
 if(!file||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return;}
 try{const bytes=await fs.readFile(file),type={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'}[path.extname(file)];
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(500);res.end('Local snapshot unavailable');}
 });}
if(require.main===module){const port=Number(process.argv[2]||8792);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('invalid_port');const server=createServer();server.on('error',()=>{console.error('Cannot start V2 review; choose an unused local port.');process.exitCode=1;});server.listen(port,'127.0.0.1',()=>console.log('Local V2 review: http://127.0.0.1:'+port+'/'));}
module.exports={createServer};
