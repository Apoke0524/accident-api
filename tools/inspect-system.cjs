const crypto=require('node:crypto');
async function inspect(frontend,api) {
    async function get(url) {
        const start=performance.now();
        const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw Error(`Inspection failed: ${new URL(url).pathname} HTTP ${response.status}`);
        return {response,ms:Math.round(performance.now()-start)};
    }
    const {response:manifestResponse}=await get(new URL('/data/manifest.json',frontend));
    const manifest=await manifestResponse.json();
    if(!/^kaohsiung-[0-9]{8}-[a-f0-9]{12}\.json$/.test(manifest.file))throw Error('Unsafe manifest filename');
    const {response:snapshot,ms:historyMs}=await get(new URL('/data/'+manifest.file,frontend));
    const data=Buffer.from(await snapshot.arrayBuffer());
    if(crypto.createHash('sha256').update(data).digest('hex')!==manifest.sha256)throw Error('History checksum mismatch');
    const records=JSON.parse(data);
    if(records.length!==manifest.count)throw Error('History count mismatch');
    const additional=[];
    for(const dataset of manifest.additionalDatasets||[]){
        if(dataset.city!=='TPE'||!/^taipei-\d{8}-[a-f0-9]{12}\.json$/.test(dataset.file))throw Error('Unsafe additional filename');
        const {response,ms}=await get(new URL('/data/'+dataset.file,frontend)),bytes=Buffer.from(await response.arrayBuffer());
        if(crypto.createHash('sha256').update(bytes).digest('hex')!==dataset.sha256)throw Error('Additional history checksum mismatch');
        const rows=require('../JS/historyCodec.js').decode(JSON.parse(bytes));
        if(rows.length!==dataset.count)throw Error('Additional history count mismatch');
        additional.push({city:dataset.city,count:rows.length,version:dataset.version,ms});
    }
    const {response:ready,ms:apiMs}=await get(new URL('/health/ready',api));
    const readiness=await ready.json();
    if(readiness.status!=='ready'||readiness.photos!=='configured')throw Error('API or photo storage unconfigured');
    console.log(JSON.stringify({historyVersion:manifest.version,historyCount:records.length,historyMs,additional,apiVersion:readiness.version,apiMs,status:'passed'}));
}
if(require.main===module) {
    const [frontend,api]=process.argv.slice(2);
    if(!frontend||!api)throw Error('Usage: node tools/inspect-system.cjs FRONTEND_URL WORKER_URL');
    inspect(frontend,api).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={inspect};
