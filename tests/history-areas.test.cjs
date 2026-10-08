const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {group,isPriority,inPilotBounds}=require('../JS/historyAreas.js');
test('history grouping keeps all raw records and is independent of input order',()=>{
    const manifest=require('../data/manifest.json');
    const records=JSON.parse(fs.readFileSync(path.join(__dirname,'../data',manifest.file)));
    const areas=group(records);
    assert.equal(areas.reduce((n,a)=>n+a.count,0)+records.filter(row=>!inPilotBounds(row)).length,records.length);
    assert.equal(JSON.stringify(group([...records].reverse())),JSON.stringify(areas));
    assert.equal(areas.every(a=>a.eligible===(a.a1>=1||a.a2>=3)),true);
    assert.ok(areas.filter(a=>a.eligible).length>0);
});
test('out-of-scope coordinates cannot become Kaohsiung warning areas',()=>{
    const valid={lat:22.73,lng:120.28,type:'A1'};
    const suspicious={lat:25.1,lng:121.7,type:'A1',site:'高雄市'};
    const areas=group([...Array(5).fill(valid),...Array(100).fill(suspicious)]);
    assert.equal(areas.length,1);
    assert.equal(areas[0].count,5);
});
test('nearby records merge without merging a chain of distant locations',()=>{
    const records=[0,20,40,80].map(m=>({lat:22.7+m/111320,lng:120.3,type:'A2'}));
    const areas=group(records);
    assert.deepEqual(areas.map(a=>a.count),[3,1]);
    assert.deepEqual(areas.map(a=>a.eligible),[true,false]);
});
test('A1 and A2 thresholds are independent; unknown records do not inflate eligibility and rules apply across the full dataset',()=>{
    for(const [types,eligible]of [[['A1'],true],[['A2','A2'],false],[['A2','A2','A2'],true],[['A2','A2','unknown','unknown','unknown'],false]]){
        const areas=group(types.map(type=>({lat:23.1,lng:120.6,type,site:'高雄市山區'})));
        assert.equal(areas[0].eligible,eligible);assert.equal(areas[0].count,types.length);
    }
    const all=group([{lat:22.73,lng:120.28,type:'A1'},{lat:23.1,lng:120.6,type:'A1'}]);
    assert.equal(all.filter(a=>a.eligible).length,2);
});
