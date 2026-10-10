const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createServer}=require('../tools/v2/serve-v2.cjs');
function request(port,path,method='GET'){return new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path,method},res=>{let body='';res.on('data',d=>body+=d);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));});req.on('error',reject);req.end();});}
test('local review serves frozen evidence but never repo files, secrets, API writes or traversal',async()=>{
 const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;
 try{
  const page=await request(port,'/');assert.equal(page.status,200);assert.match(page.headers['content-type'],/text\/html/);assert.match(page.headers['content-security-policy'],/connect-src 'self'/);assert.equal(page.headers['cache-control'],'no-store');
  const data=await request(port,'/route-snapshot.json');assert.equal(data.status,200);assert.equal(JSON.parse(data.body).results.length,3);
  assert.equal((await request(port,'/sensors')).status,200);assert.equal((await request(port,'/route-review.js','HEAD')).body,'');
  for(const p of ['/docs/v2/PRD.md','/.env','/.git/config','/api/auth/session','/../README.md','/%2e%2e/README.md','/route-review.css/..%2f..%2f.env'])assert.equal((await request(port,p)).status,404,p);
  assert.equal((await request(port,'/route-snapshot.json','POST')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
