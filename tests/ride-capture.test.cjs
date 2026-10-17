const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const flush=()=>new Promise(r=>setImmediate(r));
function harness(permission=async()=>'granted',trips=[]){
 let now=Date.now(),failChunk=false;const nodes={},listeners={},calls=[],stored=[],intervals=new Set();
 const node=()=>({hidden:false,disabled:false,children:[],textContent:'',onclick:null,showModal(){this.open=true;},close(){this.open=false;},focus(){},replaceChildren(){this.children=[];},append(...v){this.children.push(...v);},addEventListener(k,f){this[k]=f;}});
 const root={currentAccount:{id:'rider-a'},crypto:require('node:crypto').webcrypto,isSecureContext:true,DeviceMotionEvent:{requestPermission:permission},RideRecorder:require('../JS/rideRecorder.js'),SensorQualityProbe:require('../JS/sensorQuality.js'),addEventListener(k,f){listeners[k]=f;},removeEventListener(k){delete listeners[k];}};
 const document={visibilityState:'visible',getElementById(id){return nodes[id]||(nodes[id]=node());},createElement:node,addEventListener(k,f){listeners[k]=f;}};
 const fetch=async(url,options={})=>{const body=options.body?JSON.parse(options.body):undefined;calls.push({url,body,method:options.method});if(url.endsWith('/config'))return {ok:true,json:async()=>({enabled:true})};if(options.method==='POST'&&url.endsWith('/chunks')){if(failChunk){failChunk=false;throw Error('offline');}stored.push(body);}return {ok:true,json:async()=>options.method==='POST'?{saved:true}:{trips}};};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../JS/rideCapture.js','utf8'),{window:root,document,fetch,API_BASE_URL:'https://worker.test',AbortSignal,Date:class extends Date{static now(){return now;}},setInterval:f=>{intervals.add(f);return f;},clearInterval:f=>intervals.delete(f)});
 return {root,nodes,listeners,calls,stored,intervals,setNow:t=>now=t,now:()=>now,fail:()=>failChunk=true};
}
test('no trip or sensor permission is requested until consent; navigation-only transmits no track',async()=>{
 let requested=0;const a=harness(async()=>{requested++;return 'granted';});await flush();const p=a.root.RideCapture.requestStart({lat:22.65,lng:120.35});await flush();
 assert.equal(requested,0);a.nodes.rideSkip.onclick();assert.equal(await p,true);assert.equal(a.calls.filter(c=>c.method==='POST').length,0);assert.equal(a.listeners.devicemotion,undefined);
});

test('history presents saved distance, duration and a reference score without another report or AI request',async()=>{
 const now=Date.now(),a=harness(undefined,[{id:'test-trip',started_at:new Date(now-900000).toISOString(),ended_at:new Date(now).toISOString(),status:'complete',summary:{distanceKm:6.57,durationSeconds:900,scoreReady:true,score:82}}]);await flush();a.nodes.rideHistoryBtn.onclick();await flush();const card=a.nodes.rideHistoryList.children[0];assert.match(card.children.find(n=>n.className==='ride-history-summary').textContent,/6.57 公里 · 15 分鐘 · 參考分數 82/);assert.equal(a.calls.filter(c=>c.url.includes('/report')||c.url.includes('/coach')).length,0);
});
test('denied motion degrades to GPS, saves idempotent chunks then finishes without a score',async()=>{
 const a=harness(async()=>'denied');await flush();const p=a.root.RideCapture.requestStart({lat:22.65,lng:120.35});await flush();a.nodes.rideRecordMotion.onclick();assert.equal(await p,true);
 const create=a.calls.find(c=>c.method==='POST');assert.equal(create.body.permission,'denied');assert.equal(a.listeners.devicemotion,undefined);
 const t=a.now();a.root.RideCapture.position({timestamp:t,coords:{latitude:22.639,longitude:120.3028,accuracy:5,speed:0,heading:null}});
 a.fail();a.setNow(t+31000);for(const f of a.intervals)f();await flush();a.root.RideCapture.finish();await flush();
 assert.equal(a.calls.filter(c=>c.url.endsWith('/chunks')).length,1); // no retry storm per sensor callback
 a.nodes.rideRetry.onclick();await flush();await flush();const uploads=a.calls.filter(c=>c.url.endsWith('/chunks'));
 assert.ok(uploads.length>=2);assert.deepEqual(uploads[0].body,uploads[1].body);assert.equal(a.stored[0].motion.length,0);
 const finish=a.calls.find(c=>c.url.endsWith('/finish'));assert.ok(finish);assert.equal(finish.body.summary.score,null);assert.ok(finish.body.summary.reasons.includes('motion_fields_missing'));
});
test('pending permission after account reset cannot register a trip or attach a listener',async()=>{
 let grant;const a=harness(()=>new Promise(r=>grant=r));await flush();const p=a.root.RideCapture.requestStart({lat:22.65,lng:120.35});await flush();a.nodes.rideRecordMotion.onclick();a.root.RideCapture.reset();a.root.currentAccount={id:'rider-b'};grant('granted');await flush();
 assert.equal(await p,false);assert.equal(a.calls.filter(c=>c.method==='POST').length,0);assert.equal(a.listeners.devicemotion,undefined);
});
test('rerouting reuses the same recorder; visibility and logout stop private data collection',async()=>{
 const a=harness();await flush();const p=a.root.RideCapture.requestStart({lat:22.65,lng:120.35});await flush();a.nodes.rideRecordMotion.onclick();await p;
 assert.equal(await a.root.RideCapture.requestStart({lat:22.65,lng:120.35}),true);assert.equal(a.calls.filter(c=>c.method==='POST').length,1);
 a.listeners.devicemotion({acceleration:{x:0,y:0,z:0},rotationRate:{alpha:0,beta:0,gamma:0}});
 a.setNow(a.now()+1);a.listeners.visibilitychange();a.root.RideCapture.reset();assert.equal(a.listeners.devicemotion,undefined);assert.equal(a.intervals.size,0);
});

test('riding status shows current recovery; the periodic check detects new outages without another GPS callback',async()=>{
 const a=harness();await flush();const pending=a.root.RideCapture.requestStart({lat:22.65,lng:120.35});await flush();a.nodes.rideRecordMotion.onclick();await pending;const start=a.now();
 const feed=(from,to)=>{for(let ms=from;ms<=to;ms+=40){a.setNow(start+ms);a.listeners.devicemotion({acceleration:{x:0,y:0,z:0},rotationRate:{alpha:0,beta:0,gamma:0}});if(ms%1000===0)a.root.RideCapture.position({timestamp:start+ms,coords:{latitude:22.639+ms*.00000002,longitude:120.3028,accuracy:5,speed:5,heading:0}});}};
 feed(0,4000);assert.match(a.nodes.rideStatus.textContent,/騎乘中 · GPS 與動作記錄/);
 a.setNow(start+8000);for(const check of a.intervals)check();assert.match(a.nodes.rideStatus.textContent,/等待穩定定位/);
 feed(10000,14000);assert.match(a.nodes.rideStatus.textContent,/騎乘中 · GPS 與動作記錄/);assert.doesNotMatch(a.nodes.rideStatus.textContent,/有缺口/);
 a.setNow(start+15000);a.root.RideCapture.position({timestamp:a.now(),coords:{latitude:22.6393,longitude:120.3028,accuracy:5,speed:5,heading:0}});assert.match(a.nodes.rideStatus.textContent,/動作感測暫時不足/);a.root.RideCapture.reset();
});
