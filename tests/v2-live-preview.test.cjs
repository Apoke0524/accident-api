const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createServer}=require('../tools/v2/serve-route-app.cjs');
function request(port,path,body,headers={}){return new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path,method:body===undefined?'GET':'POST',headers:{Origin:'http://127.0.0.1:'+port,'Content-Type':'application/json',...headers}},res=>{let text='';res.on('data',d=>text+=d);res.on('end',()=>resolve({status:res.statusCode,body:text}));});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));});}
test('live preview supports nonfixture routes but rejects foreign origins and never returns a key or repo files',async()=>{
 let key='',point;const server=createServer({live:true,config:()=>({provider:'tomtom',enabled:Boolean(key)}),setKey:value=>key=value,places:async()=>({provider:'tomtom',items:[]}),route:async input=>{point=input.origin;return {candidates:[]};}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;
 try{
  assert.equal((await request(port,'/local/places-key',{key:'synthetic-test-key-not-real'},{Origin:'https://evil.test'})).status,403);assert.equal(key,'');
  assert.equal((await request(port,'/local/places-key',{key:'synthetic-test-key-not-real'})).status,200);
  assert.equal(key,'synthetic-test-key-not-real');const config=await request(port,'/api/places/config');assert.equal(config.body.includes(key),false);assert.equal(JSON.parse(config.body).enabled,true);
  assert.equal((await request(port,'/api/routes/candidates',{origin:{lat:22.64,lng:120.31},destination:{lat:22.731,lng:120.346},excluded:[]})).status,200);assert.deepEqual(point,{lat:22.64,lng:120.31});
  assert.equal((await request(port,'/api/places/search',{query:'銀行'},{Host:'evil.test'})).status,403);
  for(const path of ['/.env','/.git/config','/tools/v2/save-worker-key.cjs','/local/places-key/../README.md','/api/profile']){
   const response=await request(port,path,path==='/api/profile'?{}:undefined);assert.equal(response.status,404);assert.equal(response.body.includes(key),false);
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
});
