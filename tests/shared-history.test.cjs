const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const areas=require('../JS/historyAreas');
function app(loader){const context={window:{loadAllHistoricalRecords:loader,HistoryAreas:areas,historyCityForPoint:p=>p.lat>24?'TPE':'KHH'},document:{getElementById:()=>null},L:{divIcon:()=>({})},console:{error:()=>{}},setTimeout,clearTimeout};vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/accidentData.js','utf8'),context);return context.window;}
test('both cities coexist for map, routing and voice; concurrent callers share the same initial load',async()=>{
 let finish,calls=0;const w=app(()=>{calls++;return new Promise(resolve=>finish=resolve);});
 const first=w.ensureHistoryForPoint({lat:22.7,lng:120.3}),second=w.ensureHistoryForPoint({lat:25.03,lng:121.56});assert.equal(first,second);
 const records=[{lat:22.7,lng:120.3,type:'A1'},...Array.from({length:3},()=>({lat:25.03,lng:121.56,type:'A2',city:'TPE'}))];
 finish({records,metadata:{datasets:[],excludedCoordinates:6525}});await first;
 assert.equal(w.routingHistory.length,4);assert.equal(w.accidentPoints.length,2);assert.equal(w.voiceHistoryPoints.length,2);assert.equal(w.historyExcludedCount,6525);
 await w.ensureHistoryForPoint({lat:25.03,lng:121.56});await w.ensureHistoryForPoint({lat:22.7,lng:120.3});assert.equal(calls,1);assert.equal(w.routingHistory.length,4);
});
test('failed initial load cannot manufacture empty risk data and can be retried',async()=>{
 let calls=0;const w=app(async()=>{if(++calls===1)throw Error('incomplete source');return {records:[],metadata:{datasets:[],excludedCoordinates:0}};});
 await assert.rejects(w.ensureHistoryForPoint());assert.equal(w.routingHistory,null);
 await w.ensureHistoryForPoint();assert.equal(calls,2);assert.equal(w.routingHistory.length,0);
});
