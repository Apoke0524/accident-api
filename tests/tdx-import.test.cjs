const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {normalize,importDirectories}=require('../tools/import-tdx.cjs');
const row={AccKeyID:123,CityCode:'TPE',AccdTp:1,CaseTimeAD:'2016-01-19 08:15:00',CaseTime:'10501190815',CaseSite:'臺北市中山區八德路2段復興北路路口',Lat:25.04763,Lon:121.54404,WeatherCode:109};
test('TDX date comes from consistent Gregorian and ROC event dates, not metadata dates',()=>{
    assert.equal(normalize({...row,InfoDate:'2022-12-01'},'A1','2016-01').record.occurredAt,'2016-01-19T08:15:00+08:00');
    for(const bad of [{CaseTime:'11101190815'},{CaseTimeAD:'2016-02-30 08:15:00'},{CaseTimeAD:null},{CityCode:'NWT'},{AccdTp:2},{AccKeyID:null}])assert.throws(()=>normalize({...row,...bad},'A1','2016-01'));
    assert.throws(()=>normalize(row,'A1','2017-01'));
});
test('only minimal master fields are retained; invalid coordinates are counted rather than guessed',()=>{
    const result=normalize({...row,CaseNo:'original-police-number',Email:'private',Death:1},'A1','2016-01');
    assert.match(result.record.eventId,/^tdx-tpe-[a-f0-9]{64}$/);
    assert.equal(result.coordinateIssue,null);assert.equal(result.record.weather,''); // Unknown official code must not be invented.
    assert.equal(JSON.stringify(result).includes('private'),false);assert.equal(JSON.stringify(result).includes('original-police'),false);
    for(const position of [{Lat:0,Lon:0},{Lat:null},{Lon:'121.54'}])assert.equal(normalize({...row,...position},'A1','2016-01').coordinateIssue,'missingCoordinate');
    assert.equal(normalize({...row,Lat:22.7,Lon:120.3},'A1','2016-01').coordinateIssue,'outsideCoordinateBounds');
});
test('official IDs preserve co-located accidents and reject conflicts, partial months block publication',()=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tdx-import-'));
    try{
        const input=path.join(dir,'input'),output=path.join(dir,'output');fs.mkdirSync(input);
        const file=path.join(input,'臺北市交通事故資料A1類表一(事故主檔)2016-01.JSON');
        fs.writeFileSync(file,JSON.stringify([row,{...row,AccKeyID:124},{...row,AccKeyID:125,Lat:0,Lon:0},row]));
        const report=importDirectories([input],output,'2026-10-12T00:00:00Z');
        assert.equal(report.masterCount,3);assert.equal(report.mappedCount,2);assert.equal(report.stats.duplicateIdentifiers,1);
        assert.equal(report.missingMonths.length,167);assert.deepEqual(report.publishBlockers,['incomplete-month-coverage']);
        assert.equal(JSON.parse(fs.readFileSync(path.join(output,'database-candidate.json'))).length,3);
        fs.writeFileSync(file,JSON.stringify([row,{...row,CaseSite:'臺北市另一處'}]));
        assert.throws(()=>importDirectories([input],output),/Conflicting official identifiers/);
        fs.unlinkSync(file);fs.writeFileSync(path.join(input,'臺北市交通事故資料A1類表二(當事人資料檔)2016-01.JSON'),'[]');
        assert.throws(()=>importDirectories([input],output),/only Taipei accident master/);
    }finally{
        const target=path.resolve(dir),temporaryRoot=path.resolve(os.tmpdir());
        if(path.dirname(target)!==temporaryRoot||!path.basename(target).startsWith('tdx-import-'))throw Error('Unsafe test cleanup path');
        fs.rmSync(target,{recursive:true,force:true});
    }
});
