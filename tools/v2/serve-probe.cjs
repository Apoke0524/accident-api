const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const routes=new Map([['/','sensor-probe.html'],['/sensor-quality.js','sensor-quality.js'],['/sensor-probe.js','sensor-probe.js']]);
const server=http.createServer(async(req,res)=>{
 const file=routes.get(new URL(req.url,'http://127.0.0.1').pathname);
 if(!file||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return;}
 try{const bytes=await fs.readFile(path.join(__dirname,file));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:bytes);}catch{res.writeHead(500);res.end();}
});
const port=Number(process.argv[2]||8790);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('invalid_port');
server.on('error',()=>{console.error('Cannot start isolated probe; choose an unused local port.');process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>console.log('Isolated sensor probe: http://127.0.0.1:'+port+'/'));
