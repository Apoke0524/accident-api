const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const risk=require('../JS/routeRisk.js');
function app(reply,now=()=>Date.now()) {
 const element={dataset:{},addEventListener(){},value:'all'},layer={entries:[],getLayers(){return this.entries;},removeLayer(marker){this.entries=this.entries.filter(m=>m!==marker);},addTo(){return this;}};
 const presentation=require('../JS/reportPresentation.js');
 const window={ReportPresentation:{...presentation,expired:report=>presentation.expired(report,now()),historical:report=>presentation.historical(report,now())},createReportLayer:()=>layer,replaceMapMarkers(){layer.entries=[];},reportMarkerIcon:report=>({historical:presentation.historical(report,now())}),createBeautifulPopup(){}};
 const context={window,document:{getElementById:()=>element},map:{on(){}},L:{divIcon(){},marker:(_,options)=>({options,bindPopup(){return this;},bindTooltip(){return this;},setIcon(icon){this.options.icon=icon;},addTo(group){group.entries.push(this);return this;}})},API_BASE_URL:'https://fixture.invalid',AbortSignal,console:{warn(){}},fetch:async()=>Response.json(reply)};
 vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/accidentData.js','utf8'),context);
 return {window,layer,load:()=>vm.runInContext('loadUserReports()',context)};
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
