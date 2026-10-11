// Synthetic reports only; never reads accounts, production DB, keys or GPS.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {ridePdf,type ReportFont} from '../../workers/api/src/ridePdf';
async function main(){
const directory=new URL('../../assets/report-fonts/',import.meta.url),out=new URL('../../work/v2/pdf-review/',import.meta.url);
const font:ReportFont={bytes:new Uint8Array(await readFile(new URL('font.bin',directory))),metrics:new Uint8Array(await readFile(new URL('metrics.bin',directory))),meta:JSON.parse(await readFile(new URL('metadata.json',directory),'utf8'))};
const start=1791675900000,events=Array.from({length:24},(_,i)=>({type:i%2?'cornering':'braking',at:start+30000+i*20000,latitude:22.64+i*.0001,longitude:120.31+(i%6)*.0002,intensity:1.5,detail:'合成測試事件',measurements:{speedKmh:28,durationMs:1200,decelerationMps2:4,rotationDegS:44}}));
const track=[Array.from({length:30},(_,i)=>[22.64+i*.0001,120.31+i*.00008]),Array.from({length:25},(_,i)=>[22.644+i*.0001,120.314+i*.00005])];
const analysis={version:'synthetic',scoringStatus:'experimental',observedSeconds:574,coveragePercent:87,durationSeconds:660,distanceKm:4.82,gpsSamples:661,motionSamples:16500,reasons:[],scoreReady:true,score:88,brakingScore:86,corneringScore:90,counts:{braking:12,cornering:12},events,track,recording:{permission:'granted',maxGpsGapMs:9000,maxMotionGapMs:100,motionHz:25,knownSpeedPercent:98}};
await mkdir(out,{recursive:true});const started=performance.now();
for(const [name,a,coach]of [['ready',analysis,{tips:[{text:'提早觀察前方，先鬆開油門再平順減速。'},{text:'入彎前調整速度，過彎保持平順操作。'},{text:'保持足夠的跟車距離；資料只供回顧，不是安全保證。'}]}],['insufficient',{...analysis,reasons:['gps_gap','analysis_coverage_low'],observedSeconds:10,coveragePercent:2,scoringStatus:'unavailable',scoreReady:false,score:null,brakingScore:null,corneringScore:null,counts:{braking:null,cornering:null},events:[]},null]] as const){const pdf=ridePdf(font,{started_at:start,ended_at:start+660000,status:'complete'},{analysis:a,coach,coach_status:coach?'ready':'idle'});await writeFile(new URL(name+'.pdf',out),pdf);console.log(name,Math.round(pdf.length/1024)+' KiB');}
console.log('Two PDFs generation:',Math.round(performance.now()-started)+' ms');
}
void main();
