const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {inspect}=require('../JS/historyQuality.js');
function audit(directory) {
    const manifest=JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8'));
    if(manifest.schemaVersion!==1 || !/^kaohsiung-\d{8}-[a-f0-9]{12}\.json$/.test(manifest.file))throw Error('Unsupported history manifest');
    const body=fs.readFileSync(path.join(directory,manifest.file));
    if(crypto.createHash('sha256').update(body).digest('hex')!==manifest.sha256)throw Error('History checksum mismatch');
    const records=JSON.parse(body),quality=inspect(records);
    if(records.length!==manifest.count || quality.invalidCoordinates || quality.unknownTypes)throw Error('History quality gate failed');
    if(quality.missingDates===records.length && manifest.period!==null)throw Error('Undated records cannot claim a period');
    if(manifest.quality && Object.keys(quality).some(key=>quality[key]!==manifest.quality[key]))throw Error('History quality summary mismatch');
    return {version:manifest.version,quality};
}
if(require.main===module)console.log(JSON.stringify(audit(process.argv[2]||path.join(__dirname,'../data'))));
module.exports={audit};
