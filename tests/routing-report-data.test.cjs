const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const risk=require('../JS/routeRisk.js');
function app(reply,now=()=>Date.now()) {
 const events={},intervals=[],element={dataset:{},style:{visibility:'hidden'},addEventListener(){},value:'all'},layer={entries:[],getLayers(){return this.entries;},removeLayer(marker){this.entries=this.entries.filter(m=>m!==marker);},addTo(){return this;}};
 const presentation=require('../JS/reportPresentation.js');
 const window={ReportPresentation:{...presentation,expired:report=>presentation.expired(report,now()),historical:report=>presentation.historical(report,now())},createReportLayer:()=>layer,replaceMapMarkers(){layer.entries=[];},reportMarkerIcon:report=>({historical:presentation.historical(report,now())}),createBeautifulPopup(){const details={open:false};return {details,querySelector:()=>details};},dispatchEvent(event){events[event.type]?.();}};
 window.ReportDialog={bind(marker,card){marker.reportCard=card;},open(marker){marker.open=true;},close(marker){marker.open=false;},isOpen:marker=>Boolean(marker.open)};
 const context={window,document:{visibilityState:'visible',getElementById:()=>element,addEventListener(key,fn){events[key]=fn;}},map:{on(){}},L:{divIcon(){},marker:(_,options)=>({options,bindTooltip(){return this;},setIcon(icon){this.options.icon=icon;},addTo(group){group.entries.push(this);return this;}})},API_BASE_URL:'https://fixture.invalid',AbortSignal,Event,setInterval:fn=>intervals.push(fn),console:{warn(){}},fetch:async()=>{const value=typeof reply==='function'?await reply():reply;if(value instanceof Error)throw value;return Response.json(value);}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/accidentData.js','utf8'),context);
 return {window,layer,element,events,intervals,load:()=>vm.runInContext('loadUserReports()',context)};
}
test('report ingestion retains malformed coordinates for routing validation, never silent zero risk',async()=>{
 const scene=app([{id:1,latitude:null,longitude:120.3}]);await scene.load();
 assert.equal(scene.window.routingReportsReady,true);assert.equal(scene.window.routingReports.length,1);
 assert.equal(risk.sources([],scene.window.routingReports).quality.invalid,1);
 const good=app([{id:2,lat:22.73,lng:120.3}]);await good.load();assert.equal(risk.sources([],good.window.routingReports).points.length,1);
});
test('malformed report collection leaves routing unavailable instead of an empty success',async()=>{
 const scene=app({unexpected:[]});await scene.load();assert.equal(scene.window.routingReportsReady,false);assert.equal(scene.window.routingReports,null);
});

test('expired reports stay on the map as history, excluded from routing and live alerts even across an open-page expiry',async()=>{
 let now=Date.now();const createdAt=new Date(now-1000).toISOString();const scene=app([{id:1,latitude:22.73,longitude:120.3,createdAt,expiresAt:new Date(now+1000).toISOString()},{id:2,latitude:22.74,longitude:120.3,createdAt,expiresAt:new Date(now-1).toISOString()}],()=>now);await scene.load();
 assert.equal(scene.window.routingReports.length,1);assert.equal(scene.window.userReportedData.length,2);assert.equal(scene.layer.entries.length,2);
 assert.equal(scene.window.userReportedData[1].active,false);assert.equal(scene.layer.entries[1].options.icon.historical,true);
 now+=2000;scene.window.pruneExpiredReports();assert.equal(scene.window.routingReports.length,0);assert.ok(scene.window.userReportedData.every(r=>r.active===false));assert.equal(scene.layer.entries.length,2);assert.equal(scene.layer.entries[0].options.icon.historical,true);
});

test('unknown-time and server-labelled history remain visible but never become current; pending and resolved stay hidden',async()=>{
 const scene=app([{id:1,latitude:22.73,longitude:120.3,createdAt:null},{id:2,latitude:22.74,longitude:120.3,freshness:'historical'},{id:3,status:'pending'},{id:4,status:'resolved'}]);await scene.load();
 assert.equal(scene.window.routingReports.length,0);assert.equal(scene.layer.entries.length,2);assert.ok(scene.window.userReportedData.every(r=>r.active===false));
});

test('refresh removes closed reports from pins and live risk; unchanged markers and historical pins survive',async()=>{
 let reply=[{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()},{id:2,latitude:22.74,longitude:120.3,createdAt:null}];
 const scene=app(()=>reply);await scene.load();const retained=scene.layer.entries[1];
 reply=[reply[1]];await scene.load();assert.equal(scene.layer.entries.length,1);assert.equal(scene.layer.entries[0],retained);assert.equal(scene.window.routingReports.length,0);assert.equal(scene.window.userReportedData.length,1);
 reply=[];await scene.load();assert.equal(scene.layer.entries.length,0);assert.equal(scene.window.userReportedData.length,0);
});
test('refresh failure preserves last successful map instead of false zero and concurrent refreshes deduplicate',async()=>{
 let pending,requests=0,reply=[{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()}];
 const scene=app(async()=>{requests++;return pending?await pending:reply;});await scene.load();const original=scene.layer.entries[0];
 reply=new Error('offline');await scene.load();assert.equal(scene.layer.entries[0],original);assert.equal(scene.window.userReportedData.length,1);assert.equal(scene.window.routingReportsReady,false);assert.ok(scene.window.reportsLastSyncedAt);
 let resolve;pending=new Promise(r=>{resolve=r;});const first=scene.load(),second=scene.load();resolve([]);await Promise.all([first,second]);assert.equal(requests,3);assert.equal(scene.window.routingReportsReady,true);assert.equal(scene.layer.entries.length,0);
});

test('progress refresh preserves an open map card and its expanded comments',async()=>{
 let reply=[{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString(),progress:{stage:'accepted'}}];
 const scene=app(()=>reply);await scene.load();const marker=scene.layer.entries[0],oldCard=marker.reportCard;scene.window.ReportDialog.open(marker);oldCard.details.open=true;
 reply=[{...reply[0],progress:{stage:'processing'}}];await scene.load();assert.equal(scene.layer.entries[0],marker);assert.equal(scene.window.ReportDialog.isOpen(marker),true);assert.notEqual(marker.reportCard,oldCard);assert.equal(marker.reportCard.details.open,true);
 reply=[];await scene.load();assert.equal(scene.window.ReportDialog.isOpen(marker),false);
});
test('one-minute report polling stays off on login and refreshes on return to a visible map',async()=>{
 let requests=0;const scene=app(()=>{requests++;return [];});scene.intervals[0]();assert.equal(requests,0);
 scene.element.style.visibility='visible';scene.intervals[0]();await new Promise(r=>setImmediate(r));assert.equal(requests,1);
 scene.events.visibilitychange();await new Promise(r=>setImmediate(r));assert.equal(requests,2);
});

test('a slow snapshot cannot resurrect a report removed while that snapshot was in flight',async()=>{
 let hold,reply=[{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()}];const scene=app(async()=>hold?await hold:reply);await scene.load();
 let resolve;hold=new Promise(r=>{resolve=r;});const loading=scene.load();
 scene.window.userReportedData=[];scene.window.routingReports=[];scene.layer.entries=[];
 scene.window.invalidatePublicReports?.();hold=null;reply=[];resolve([{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()}]);await loading;await new Promise(r=>setImmediate(r));
 assert.equal(scene.window.userReportedData.length,0);assert.equal(scene.layer.entries.length,0);assert.equal(scene.window.routingReports.length,0);
});

test('a successful local mutation waits for its fresh inventory instead of the earlier snapshot',async()=>{
 let hold,reply=[{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()}];const scene=app(async()=>hold?await hold:reply);await scene.load();
 let resolve;hold=new Promise(r=>{resolve=r;});const snapshot=scene.load(),refresh=scene.window.invalidatePublicReports();
 hold=null;reply=[{id:2,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()}];resolve([{id:1,latitude:22.73,longitude:120.3,createdAt:new Date().toISOString()}]);await refresh;await snapshot;
 assert.equal(scene.window.userReportedData[0].id,2);assert.equal(scene.layer.entries[0].reportId,2);
});
