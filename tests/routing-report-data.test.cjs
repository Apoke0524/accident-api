const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const risk=require('../JS/routeRisk.js');
function app(reply) {
 const element={dataset:{},addEventListener(){},value:'all'},layer={addTo(){return this;}},marker={bindPopup(){return this;},addTo(){return this;}};
 const window={createReportLayer:()=>layer,replaceMapMarkers(){},reportMarkerIcon(){},createBeautifulPopup(){}};
 const context={window,document:{getElementById:()=>element},map:{on(){}},L:{divIcon(){},marker:()=>marker},API_BASE_URL:'https://fixture.invalid',AbortSignal,console:{warn(){}},fetch:async()=>Response.json(reply)};
 vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/accidentData.js','utf8'),context);
 return {window,load:()=>vm.runInContext('loadUserReports()',context)};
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
