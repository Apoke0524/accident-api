// Publish only a complete, reviewed local candidate. Original TDX files never enter Git.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const codec=require('../JS/historyCodec.js'),quality=require('../JS/historyQuality.js');
function publish(candidate,directory){
 const report=JSON.parse(fs.readFileSync(path.join(candidate,'quality-report.json')));
 if(report.city!=='TPE'||report.publishBlockers.length||report.missingMonths.length||report.sources.length!==168)throw Error('Incomplete TDX candidate');
 const records=JSON.parse(fs.readFileSync(path.join(candidate,'database-candidate.json'))).filter(r=>!r.coordinateIssue);
 if(records.length!==report.mappedCount)throw Error('TDX candidate count mismatch');
 const body=JSON.stringify(codec.encode(records)),sha256=crypto.createHash('sha256').update(body).digest('hex'),version=report.capturedAt.slice(0,10).replaceAll('-','')+'-'+sha256.slice(0,12);
 const decoded=codec.decode(JSON.parse(body)),q=quality.inspect(decoded);
 if(q.invalidCoordinates||q.outsidePilot||q.unknownTypes||q.missingDates||q.missingEventIds||q.exactDuplicateRows)throw Error('TDX publication quality failed');
 const dataset={schemaVersion:1,city:'TPE',name:'臺北市',encoding:'tdx-columns-v1',version,file:'taipei-'+version+'.json',sha256,count:records.length,sourceCount:report.masterCount,excludedCoordinates:report.masterCount-records.length,
  period:report.period,capturedAt:report.capturedAt,source:report.source,countUnit:'source-identified-master-records',officialEventId:true,quality:q,years:report.years};
 const manifestFile=path.join(directory,'manifest.json'),manifest=JSON.parse(fs.readFileSync(manifestFile));
 manifest.additionalDatasets=[dataset];
 fs.writeFileSync(path.join(directory,dataset.file),body);
 fs.writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n');
 // Public provenance contains checksums and aggregate counts only.
 fs.writeFileSync(path.join(directory,'taipei-provenance.json'),JSON.stringify(report,null,2)+'\n');
 return {count:records.length,bytes:Buffer.byteLength(body),gzipBytes:zlib.gzipSync(body).length,file:dataset.file};
}
if(require.main===module)console.log(JSON.stringify(publish(process.argv[2],process.argv[3]||path.resolve(__dirname,'../data'))));
module.exports={publish};
