// Offline TDX TPE accident master adapter. Never reads participant (T2) files or API keys.
// Produces a reviewed candidate; it does not mutate a database or publish on its own.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const source='https://tdx.transportdata.tw/data-service/historical';
function sourceDate(row,month) {
    const value=String(row.CaseTimeAD||'');
    if(!/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value))throw Error('Invalid TDX event date');
    const iso=value.replace(' ','T')+'+08:00',time=Date.parse(iso);
    if(!Number.isFinite(time)||new Date(time+8*3600000).toISOString().slice(0,19)!==iso.slice(0,19)||value.slice(0,7)!==month)throw Error('Inconsistent TDX event date/month');
    const roc=String(row.CaseTime||'');
    if(!/^\d{11}$/.test(roc)||Number(roc.slice(0,3))+1911!==Number(value.slice(0,4))||roc.slice(3)!==value.slice(5,16).replace(/[- :]/g,''))throw Error('Inconsistent TDX ROC event date');
    return iso;
}
function normalize(row,type,month) {
    if(!row||typeof row!=='object'||Array.isArray(row)||row.CityCode!=='TPE'||row.AccdTp!==Number(type.slice(1)))throw Error('Unexpected TDX city or accident class');
    if(!Number.isSafeInteger(row.AccKeyID)||row.AccKeyID<=0)throw Error('Missing official TDX master identifier');
    const occurredAt=sourceDate(row,month);
    if(typeof row.CaseSite!=='string'||!row.CaseSite.trim()||row.CaseSite.length>800||/[\x00-\x1f<>]/.test(row.CaseSite))throw Error('Invalid TDX location description');
    // Publish an opaque key, rather than the original police case number or unrelated fields.
    const eventId='tdx-tpe-'+digest('TPE:'+row.AccKeyID),site=row.CaseSite.trim();
    const lat=typeof row.Lat==='number'&&Number.isFinite(row.Lat)?row.Lat:null;
    const lng=typeof row.Lon==='number'&&Number.isFinite(row.Lon)?row.Lon:null;
    const coordinateIssue=lat===null||lng===null||lat===0||lng===0?'missingCoordinate':
        lat<24.95||lat>25.25||lng<121.45||lng>121.68?'outsideCoordinateBounds':null;
    const record={eventId,type,city:'TPE',lat,lng,site,occurredAt,weather:''};
    return {record,coordinateIssue,weatherCode:Number.isInteger(row.WeatherCode)?row.WeatherCode:null};
}
function importDirectories(directories,output,capturedAt=new Date().toISOString()) {
    if(!Array.isArray(directories)||!directories.length||!Number.isFinite(Date.parse(capturedAt)))throw Error('Invalid import configuration');
    if(path.resolve(output)===path.resolve(__dirname,'../data'))throw Error('Candidate must not overwrite published data');
    const records=[],masters=[],seen=new Map(),months=new Set(),sources=[];
    const stats={inputRows:0,retained:0,missingCoordinate:0,outsideCoordinateBounds:0,duplicateIdentifiers:0};
    for(const directory of directories)for(const file of fs.readdirSync(directory).sort().reverse()) {
        const match=/^臺北市交通事故資料(A[12])類表一\(事故主檔\)(20\d{2}-\d{2})\.JSON$/i.exec(file);
        if(!match)throw Error('Unexpected source file; only Taipei accident master JSON is accepted');
        const [,type,month]=match;
        if(month<'2016-01'||month>'2022-12')throw Error('Source month outside requested period');
        const monthKey=type+':'+month;if(months.has(monthKey))throw Error('Duplicate source month');months.add(monthKey);
        const bytes=fs.readFileSync(path.join(directory,file)),rows=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
        if(!Array.isArray(rows))throw Error('Unexpected TDX JSON envelope');
        sources.push({file,sha256:digest(bytes),rows:rows.length,type,month});
        for(const row of rows) {
            stats.inputRows++;
            const {record,coordinateIssue,weatherCode}=normalize(row,type,month),signature=JSON.stringify({record,coordinateIssue,weatherCode});
            if(seen.has(record.eventId)) {
                if(seen.get(record.eventId)!==signature)throw Error('Conflicting official identifiers; review before import');
                stats.duplicateIdentifiers++;continue;
            }
            seen.set(record.eventId,signature);
            masters.push({...record,coordinateIssue,weatherCode});
            if(coordinateIssue){stats[coordinateIssue]++;continue;}
            records.push(record);stats.retained++;
        }
    }
    const missingMonths=[];
    for(const type of ['A1','A2'])for(let year=2016;year<=2022;year++)for(let month=1;month<=12;month++) {
        const key=type+':'+year+'-'+String(month).padStart(2,'0');if(!months.has(key))missingMonths.push(key);
    }
    records.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)||a.eventId.localeCompare(b.eventId));
    masters.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)||a.eventId.localeCompare(b.eventId));
    const body=JSON.stringify(records),sha256=digest(body),version=capturedAt.slice(0,10).replaceAll('-','')+'-'+sha256.slice(0,12);
    const years={};for(let year=2022;year>=2016;year--){const rows=masters.filter(r=>r.occurredAt.startsWith(String(year)));years[year]={A1:rows.filter(r=>r.type==='A1').length,A2:rows.filter(r=>r.type==='A2').length,mapped:rows.filter(r=>!r.coordinateIssue).length};}
    const report={schemaVersion:1,city:'TPE',period:{start:'2016-01-01',end:'2022-12-31'},capturedAt,source,sources,stats,years,
        masterCount:masters.length,mappedCount:records.length,missingMonths,publishBlockers:missingMonths.length?['incomplete-month-coverage']:[],
        note:'TDX 臺北市 A1/A2 事故主檔；保留官方事件識別的雜湊、發生日期與來源。缺少或超出城市檢查範圍的座標保留在資料庫候選中，不繪製於地圖。不載入當事人資料檔。'};
    fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(output,`taipei-${version}.json`),body);
    fs.writeFileSync(path.join(output,'database-candidate.json'),JSON.stringify(masters));
    fs.writeFileSync(path.join(output,'quality-report.json'),JSON.stringify(report,null,2)+'\n');
    fs.writeFileSync(path.join(output,'dataset.json'),JSON.stringify({schemaVersion:1,city:'TPE',version,file:`taipei-${version}.json`,sha256,count:records.length,
        period:report.period,capturedAt,source,countUnit:'source-identified-master-records',officialEventId:true,qualityReport:'quality-report.json'},null,2)+'\n');
    return report;
}
if(require.main===module) {
    const [output,...directories]=process.argv.slice(2);
    if(!output||!directories.length)throw Error('Usage: node tools/import-tdx.cjs STAGING_DIR A1_DIR A2_DIR');
    try{const report=importDirectories(directories,output);console.log(JSON.stringify({masters:report.masterCount,mapped:report.mappedCount,stats:report.stats,years:report.years,blockers:report.publishBlockers}));}
    catch{console.error('TDX import failed; check schema, requested months and source identifiers. No publication performed.');process.exitCode=1;}
}
module.exports={sourceDate,normalize,importDirectories};
