import {neon} from '@neondatabase/serverless';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

// Credentials come only from the process environment. Never pass them in CLI arguments or print SQL errors.
async function main() {
    const [directory,action]=process.argv.slice(2);
    if(!directory||!['--inspect','--apply'].includes(action))throw Error('invalid arguments');
    const body=await readFile(resolve(directory,'database-candidate.json'),'utf8');
    const records=JSON.parse(body) as {eventId:string;type:string;occurredAt:string;lat:number|null;lng:number|null;site:string;weatherCode:number|null;coordinateIssue:string|null}[];
    const report=JSON.parse(await readFile(resolve(directory,'quality-report.json'),'utf8'));
    if(report.city!=='TPE'||report.publishBlockers?.length||report.missingMonths?.length||!Array.isArray(records)||records.length!==report.masterCount||new Set(records.map(r=>r.eventId)).size!==records.length)throw Error('incomplete or invalid candidate');
    if(records.some(r=>!/^tdx-tpe-[a-f0-9]{64}$/.test(r.eventId)||!['A1','A2'].includes(r.type)||!/^20(?:1[6-9]|2[0-2])-/.test(r.occurredAt)||!Number.isFinite(Date.parse(r.occurredAt))||typeof r.site!=='string'||r.site.length>800||r.coordinateIssue!==null&&!['missingCoordinate','outsideCoordinateBounds'].includes(r.coordinateIssue)))throw Error('invalid candidate records');
    const hash=createHash('sha256').update(body).digest('hex'),id='tdx-tpe-2016-2022-'+hash;
    if(action==='--inspect'){console.log(JSON.stringify({masters:records.length,mapped:report.mappedCount,years:report.years,completeSourceMonths:report.sources.length}));return;}
    if(!process.env.DATABASE_URL)throw Error('database unavailable');
    const sql=neon(process.env.DATABASE_URL);
    const schema=await readFile(new URL('../migrations/0013_historical_accidents.sql',import.meta.url),'utf8');
    // Apply every statement in the checked-in additive migration. No destructive migration is executed.
    await sql.transaction(schema.split(';').map(s=>s.trim()).filter(Boolean).map(s=>sql.query(s)));
    await sql.query(`INSERT INTO historical_accident_datasets(id,city,source_url,period_start,period_end,source_sha256,expected_count,mapped_count,quality,captured_at)
        VALUES($1,'TPE',$2,$3,$4,$5,$6,$7,$8::jsonb,$9) ON CONFLICT(id) DO NOTHING`,
        [id,report.source,report.period.start,report.period.end,hash,records.length,report.mappedCount,JSON.stringify(report),report.capturedAt]);
    for(let start=0;start<records.length;start+=500) {
        const rows=records.slice(start,start+500).map(r=>({event_id:r.eventId,accident_type:r.type,occurred_at:r.occurredAt,latitude:r.lat,longitude:r.lng,address:r.site,weather_code:r.weatherCode,coordinate_issue:r.coordinateIssue}));
        await sql.query(`INSERT INTO historical_accident_records(dataset_id,event_id,accident_type,occurred_at,latitude,longitude,address,weather_code,coordinate_issue)
            SELECT $1,r.* FROM jsonb_to_recordset($2::jsonb) AS r(event_id text,accident_type text,occurred_at timestamptz,latitude double precision,longitude double precision,address text,weather_code integer,coordinate_issue text)
            ON CONFLICT(dataset_id,event_id) DO NOTHING`,[id,JSON.stringify(rows)]);
    }
    const result=await sql.query(`UPDATE historical_accident_datasets SET complete=true WHERE id=$1
        AND expected_count=(SELECT count(*) FROM historical_accident_records WHERE dataset_id=$1)
        AND mapped_count=(SELECT count(*) FROM historical_accident_records WHERE dataset_id=$1 AND coordinate_issue IS NULL) RETURNING expected_count,mapped_count`,[id]);
    if(result.length!==1)throw Error('database import count mismatch');
    console.log(JSON.stringify({imported:result[0].expected_count,mapped:result[0].mapped_count,verified:true}));
}
main().catch(()=>{console.error('TDX import did not complete. Check the reviewed candidate and private database connection; credentials are never logged.');process.exitCode=1;});
