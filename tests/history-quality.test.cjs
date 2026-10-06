const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {inspect}=require('../JS/historyQuality.js');
const {group}=require('../JS/historyAreas.js');
const {csvRows,occurredAt,normalize,importDirectory}=require('../tools/import-npa.cjs');
const sourceRow={發生年度:'2025',發生月份:'1',發生日期:'20250101',發生時間:'000500',事故類別名稱:'A2',處理單位名稱警局層:'高雄市政府警察局',發生地點:'高雄市楠梓區測試路口',天候名稱:'晴',當事者順位:'1',經度:'120.28',緯度:'22.73'};
test('blank coordinates and unknown classes cannot masquerade as valid A2 records',()=>{
    const q=inspect([{lat:null,lng:120.2,type:''},{lat:22.7,lng:' ',type:'A3'}]);
    assert.equal(q.invalidCoordinates,2);assert.equal(q.unknownTypes,2);
    const areas=group([{lat:22.7,lng:120.2,type:'A3'}]);
    assert.equal(areas[0].a2,0);assert.equal(areas[0].unknown,1);
});
test('legacy duplicates are reported without claiming or deleting distinct events',()=>{
    const record={lat:22.7,lng:120.2,type:'A2'};
    const q=inspect([record,{...record}]);
    assert.equal(q.records,2);assert.equal(q.exactDuplicateRows,1);assert.equal(q.missingDates,2);assert.equal(q.missingEventIds,2);
});
test('CSV handles escaped quotes, CRLF across chunks, multiline fields and official literal inch marks',async()=>{
    const rows=[];let literalQuotes=0;
    for await(const row of csvRows(['a,"b"','"c",d\r','\n"line\nnext",23°32\'21.7"N,end\n'],()=>literalQuotes++))rows.push(row);
    assert.deepEqual(rows,[['a','b"c','d'],['line\nnext','23°32\'21.7"N','end']]);assert.equal(literalQuotes,1);
    await assert.rejects(async()=>{for await(const row of csvRows(['"unfinished']))void row;},/Truncated/);
});
test('date parsing preserves Taiwan midnight and rejects impossible or inconsistent dates',()=>{
    assert.equal(occurredAt('20250101','500',2025,'1'),'2025-01-01T00:05:00+08:00');
    assert.throws(()=>occurredAt('20250230','000000',2025,'2'));
    assert.throws(()=>occurredAt('20250101','250000',2025,'1'));
    assert.throws(()=>occurredAt('20250101','000000',2025,'2'));
});
test('official party rows are filtered before counts and derived keys stay distinct across time',()=>{
    assert.equal(normalize({...sourceRow,當事者順位:'2'},2025).skip,'otherParty');
    assert.equal(normalize({...sourceRow,處理單位名稱警局層:'臺北市政府警察局'},2025).skip,'otherAgency');
    const first=normalize(sourceRow,2025).record,second=normalize({...sourceRow,發生時間:'000501'},2025).record;
    assert.notEqual(first.recordKey,second.recordKey);assert.equal(first.eventId,undefined);
    assert.deepEqual(Object.keys(first).sort(),['lat','lng','occurredAt','recordKey','site','type','weather']);
});
test('invalid source coordinates and non-city addresses are quarantined, never relocated',()=>{
    assert.equal(normalize({...sourceRow,經度:'0',緯度:'0'},2025).skip,'invalidCoordinate');
    assert.equal(normalize({...sourceRow,發生地點:'屏東縣測試'},2025).skip,'outsideCityAddress');
    assert.throws(()=>normalize({...sourceRow,事故類別名稱:'A3'},2025));
});
test('candidate import blocks derived-key collisions and incomplete coverage, strips party details',async()=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'accident-history-'));
    try {
        const input=path.join(directory,'input'),output=path.join(directory,'candidate');fs.mkdirSync(input);
        const header=[...Object.keys(sourceRow),'當事者事故發生時年齡'];
        const row=[...Object.values(sourceRow),'99'].join(',');
        fs.writeFileSync(path.join(input,'source-1.csv'),header.join(',')+'\r\n'+row+'\r\n'+row+'\r\n資料提供日期：115年07月01日\r\n事故類別：A2類\r\n');
        const report=await importDirectory(input,output,2025,'2026-10-07T00:00:00Z');
        assert.equal(report.retained,2);assert.equal(report.stats.duplicateKeys,1);assert.equal(report.reviewRequired,true);
        assert.ok(report.publishBlockers.includes('colliding-derived-record-keys'));assert.ok(report.publishBlockers.includes('incomplete-month-coverage'));
        const manifest=JSON.parse(fs.readFileSync(path.join(output,'manifest.json')));
        const candidate=fs.readFileSync(path.join(output,manifest.file),'utf8');
        assert.equal(candidate.includes('年齡'),false);assert.equal(fs.existsSync(path.join(directory,'manifest.json')),false);
        fs.writeFileSync(path.join(input,'source-1.csv'),'wrong,header\n1,2\n');
        await assert.rejects(importDirectory(input,output,2025,'2026-10-07T00:00:00Z'),/schema/);
        assert.equal(fs.readFileSync(path.join(output,manifest.file),'utf8'),candidate);
    } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
