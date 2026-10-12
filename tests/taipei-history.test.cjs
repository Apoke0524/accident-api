const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const codec=require('../JS/historyCodec'),areas=require('../JS/historyAreas'),{audit}=require('../tools/audit-history.cjs');
const manifest=require('../data/manifest.json'),dataset=manifest.additionalDatasets[0];
test('Taipei public snapshot is complete, minimal and retains all valid identified events',()=>{
 const result=audit(__dirname+'/../data');assert.equal(result.quality.records,5238);assert.equal(result.additional[0].quality.records,157962);
 assert.equal(dataset.sourceCount,164487);assert.equal(dataset.excludedCoordinates,6525);
 assert.deepEqual(dataset.period,{start:'2016-01-01',end:'2022-12-31'});
 const bytes=fs.readFileSync(__dirname+'/../data/'+dataset.file,'utf8');assert.ok(bytes.length<20*1024*1024);
 assert.equal(/CaseNo|NtfSeqNo|AccKeyID|ClientSecret|ClientId/.test(bytes),false);
 const records=codec.decode(JSON.parse(bytes));assert.equal(new Set(records.map(r=>r.eventId)).size,records.length);
 const groups=areas.group(records);assert.equal(groups.reduce((n,a)=>n+a.count,0),records.length);
 assert.ok(groups.some(a=>a.a1>0));assert.ok(groups.some(a=>a.a2>0));
});
test('city-aware loading fetches one requested city, rejects corruption and keeps Kaohsiung default',async()=>{
 let corrupted=false;const requests=[];
 const context={window:{},location:{href:'https://app.test/'},crypto:crypto.webcrypto,TextEncoder,URL,AbortSignal,
  fetch:async url=>{requests.push(String(url));return String(url).includes('manifest')?{ok:true,json:async()=>manifest}:{ok:true,text:async()=>corrupted?'[]':fs.readFileSync(__dirname+'/../data/'+String(url).split('/').at(-1),'utf8')};}};
 vm.createContext(context);for(const file of ['historyQuality','historyCodec','dataSource'])vm.runInContext(fs.readFileSync(__dirname+'/../JS/'+file+'.js','utf8'),context);
 assert.equal((await context.window.loadHistoricalRecords()).records.length,5238);assert.equal(requests.some(u=>u.includes('taipei-')),false);
 requests.length=0;assert.equal((await context.window.loadHistoricalRecords('TPE')).records.length,157962);assert.equal(requests.some(u=>u.includes('kaohsiung-')),false);
 requests.length=0;const together=await context.window.loadAllHistoricalRecords();assert.equal(together.records.length,163200);assert.equal(together.metadata.datasets.length,2);assert.equal(together.metadata.excludedCoordinates,6525);
 assert.equal(requests.filter(u=>u.includes('kaohsiung-')).length,1);assert.equal(requests.filter(u=>u.includes('taipei-')).length,1);
 assert.equal(context.window.historyCityForPoint({lat:25.03,lng:121.56}),'TPE');
 corrupted=true;await assert.rejects(context.window.loadHistoricalRecords('TPE'));
});
test('compact decoding rejects out-of-city coordinates, dates and identifier collisions',()=>{
 const record={type:'A2',lat:25.03,lng:121.56,site:'公開路口',occurredAt:'2022-12-01T12:00:00+08:00',eventId:'tdx-tpe-'+'a'.repeat(64)};
 const encoded=codec.encode([record]);assert.equal(codec.decode(encoded)[0].eventId,'tdx-tpe-'+'a'.repeat(24));
 assert.throws(()=>codec.encode([record,record]),/collision/);
 for(const index of [0,1,2,3,4,5]){const copy=structuredClone(encoded);copy.rows[0][index]=-1;assert.throws(()=>codec.decode(copy));}
 assert.equal(areas.inPilotBounds({lat:25.03,lng:121.56}),false);assert.equal(areas.inPilotBounds({...record,city:'TPE'}),true);
});
