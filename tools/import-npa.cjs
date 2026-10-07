// Prepare a candidate only. Publishing requires review of coverage, exclusions and alert counts.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {inspect,coordinate} = require('../JS/historyQuality.js');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const required = ['發生年度','發生月份','發生日期','發生時間','事故類別名稱','處理單位名稱警局層','發生地點','天候名稱','當事者順位','經度','緯度'];

async function* csvRows(chunks, onLiteralQuote=()=>{}) {
    let row=[], field='', quoted=false, closed=false, cr=false;
    for await(const chunk of chunks) for(const ch of chunk) {
        if(cr && ch === '\n'){cr=false;continue;} cr=false;
        if(quoted) {if(ch === '"'){quoted=false;closed=true;}else field+=ch;continue;}
        if(closed && ch === '"'){field+='"';quoted=true;closed=false;continue;}
        // The official file includes literal inch marks in unquoted coordinate-address text.
        if(ch === '"' && field && !closed){field+=ch;onLiteralQuote();continue;}
        if(ch === ',' || ch === '\n' || ch === '\r') {
            row.push(field);field='';closed=false;
            if(ch !== ','){yield row;row=[];cr=ch==='\r';}
        } else if(ch === '"' && !field && !closed) quoted=true;
        else {if(closed || ch === '"')throw Error(`Malformed CSV quoting (${closed?'after closing quote':'unquoted field'}, column ${row.length+1})`);field+=ch;}
    }
    if(quoted)throw Error('Truncated quoted CSV field');
    if(field || row.length || closed){row.push(field);yield row;}
}
function occurredAt(date, time, year, month) {
    if(!/^\d{8}$/.test(date) || !/^\d{1,6}$/.test(time)) throw Error('Invalid source date/time');
    time=time.padStart(6,'0');
    const iso=`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}T${time.slice(0,2)}:${time.slice(2,4)}:${time.slice(4,6)}+08:00`;
    const value=new Date(iso);
    const local=new Date(value.getTime()+8*3600000).toISOString();
    if(local.slice(0,19)!==iso.slice(0,19) || Number(date.slice(0,4))!==year || Number(date.slice(4,6))!==Number(month)) throw Error('Invalid or inconsistent source date/time');
    return iso;
}
function normalize(row, year) {
    if(row['處理單位名稱警局層'] !== '高雄市政府警察局')return {skip:'otherAgency'};
    if(!/^[1-9]\d*$/.test(row['當事者順位']))throw Error('Invalid party order');
    if(row['當事者順位'] !== '1')return {skip:'otherParty'};
    if(Number(row['發生年度'])!==year || !['A1','A2'].includes(row['事故類別名稱']))throw Error('Unexpected year or accident class');
    const date=occurredAt(row['發生日期'],row['發生時間'],year,row['發生月份']);
    const lat=coordinate(row['緯度'],90),lng=coordinate(row['經度'],180);
    if(lat===null || lng===null || lat<21.8 || lat>23.6 || lng<119.9 || lng>121.1)return {skip:'invalidCoordinate'};
    const site=row['發生地點'].trim();
    if(!/^(高雄市|臺灣省高雄市)/.test(site))return {skip:'outsideCityAddress'};
    const record={type:row['事故類別名稱'],lat,lng,site,weather:row['天候名稱'],occurredAt:date};
    // This reproducible source key is NOT a police incident ID. Never merge by coordinates alone.
    record.recordKey='npa-first-party-'+digest(JSON.stringify([year,date,record.type,lat,lng,site,row['處理單位名稱警局層']]));
    return {record};
}
async function importDirectory(directory, output, year, capturedAt) {
    if(year!==2025)throw Error('This adapter is verified only for the official 2025 dataset');
    if(!Number.isFinite(Date.parse(capturedAt)))throw Error('Invalid retrieval time');
    const files=fs.readdirSync(directory).filter(name=>/^source-\d+\.csv$/.test(name)).sort();
    if(!files.length)throw Error('No extracted source-N.csv files');
    const records=[],seen=new Map(),months=new Set(),sources=[],collisions=[];
    const stats={inputRows:0,otherAgency:0,otherParty:0,invalidCoordinate:0,outsideCityAddress:0,duplicateKeys:0,literalQuoteOccurrences:0};
    for(const file of files) {
        const hash=crypto.createHash('sha256'),decoder=new TextDecoder('utf-8',{fatal:true});
        async function* chunks(){for await(const bytes of fs.createReadStream(path.join(directory,file))){hash.update(bytes);yield decoder.decode(bytes,{stream:true});}yield decoder.decode();}
        let header=null,rows=0,providedDate=null;
        for await(const cells of csvRows(chunks(),()=>stats.literalQuoteOccurrences++)) {
            if(!header){header=cells.map(name=>name.replace(/^\uFEFF/,'').trim());if(required.some(name=>!header.includes(name)) || new Set(header).size!==header.length)throw Error(`Unexpected schema: ${file}`);continue;}
            if(cells.every(cell=>cell===''))continue;
            if(/^資料提供日期：[0-9]{3}年[0-9]{2}月[0-9]{2}日$/.test(cells[0]) && cells.slice(1).every(cell=>cell==='')){providedDate=cells[0].slice(7);continue;}
            if(providedDate && /^事故類別：A[12]類$/.test(cells[0]) && cells.slice(1).every(cell=>cell===''))continue;
            if(providedDate)throw Error(`Unexpected data after source footer: ${file}`);
            if(cells.length!==header.length)throw Error(`Wrong column count: ${file}`);
            stats.inputRows++;rows++;
            const result=normalize(Object.fromEntries(header.map((name,index)=>[name,cells[index]])),year);
            if(result.skip){stats[result.skip]++;continue;}
            const fingerprint=result.record.recordKey,previous=seen.get(fingerprint),rowDigest=digest(JSON.stringify(cells));
            if(previous){stats.duplicateKeys++;collisions.push({fingerprint,previous:{file:previous.file,dataRow:previous.dataRow},current:{file,dataRow:rows},identicalFullSourceRow:rowDigest===previous.rowDigest});result.record.recordKey+=`-collision-${file}-${rows}`;}
            else seen.set(fingerprint,{file,dataRow:rows,rowDigest});
            records.push(result.record);months.add(result.record.occurredAt.slice(5,7));
        }
        sources.push({file,sha256:hash.digest('hex'),rows,providedDate});
    }
    if(!records.length)throw Error('No usable Kaohsiung records');
    records.sort((a,b)=>a.recordKey.localeCompare(b.recordKey));
    const body=JSON.stringify(records),sha256=digest(body),version=`${capturedAt.slice(0,10).replaceAll('-','')}-${sha256.slice(0,12)}`;
    const report={schemaVersion:1,year,capturedAt,source:{provider:'警政署',dataset:'https://data.gov.tw/dataset/177136',resource:'https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/FCD9C2D4-CB71-4EAA-AA4C-B088E5FE3157/resource/EF9B9192-7E4D-4E48-BF8A-AA3D4B298788/download',license:'政府資料開放授權條款-第1版',updateFrequency:'不定期更新'},sources,stats,collisions,
        retained:records.length,types:{A1:records.filter(r=>r.type==='A1').length,A2:records.filter(r=>r.type==='A2').length},
        observedPeriod:{start:records.reduce((a,r)=>a<r.occurredAt?a:r.occurredAt,records[0].occurredAt),end:records.reduce((a,r)=>a>r.occurredAt?a:r.occurredAt,records[0].occurredAt)},
        observedMonths:[...months].sort(),quality:inspect(records),reviewRequired:true,
        publishBlockers:[...(stats.duplicateKeys?['colliding-derived-record-keys']:[]),...(months.size!==12?['incomplete-month-coverage']:[]),...(files.length!==13?['unexpected-resource-count']:[]),...(!records.some(r=>r.type==='A1')||!records.some(r=>r.type==='A2')?['missing-accident-class']:[])],
        note:'僅保留高雄市警察局、當事者順位 1。recordKey 是派生識別，不是官方事故 ID；重複鍵需人工檢查，不得據此宣稱獨立事故數。座標／地址排除數與警示密度須審核，不能直接拼接舊資料。'};
    const manifest={schemaVersion:1,version,file:`kaohsiung-${version}.json`,sha256,capturedAt,count:records.length,period:report.observedPeriod,
        source:report.source.dataset,countUnit:'first-party-source-records',officialEventId:false,quality:report.quality,note:report.note};
    fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(output,manifest.file),body);
    fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    fs.writeFileSync(path.join(output,'quality-report.json'),JSON.stringify(report,null,2)+'\n');
    return report;
}
if(require.main===module){const [directory,output,year,capturedAt]=process.argv.slice(2);if(!directory||!output||!year||!capturedAt)throw Error('Usage: node tools/import-npa.cjs CSV_DIR STAGING_DIR YEAR RETRIEVED_AT_ISO');
    if(path.resolve(output)===path.resolve(__dirname,'../data'))throw Error('Candidate output cannot overwrite published data');
    importDirectory(directory,output,Number(year),capturedAt).then(report=>console.log(JSON.stringify({retained:report.retained,stats:report.stats,blockers:report.publishBlockers}))).catch(error=>{console.error(error.message);process.exitCode=1;});}
module.exports={csvRows,occurredAt,normalize,importDirectory};
