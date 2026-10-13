// Isolated, disposable PGlite database. Never connects to Neon or production accounts.
import {createRequire} from 'node:module';
import {prepareDatabase} from '../../workers/api/tests/fixtures';
import {createApp,type Database,type Env} from '../../workers/api/src/index';
import {analyseRide,analysisConfig} from '../../workers/api/src/rideAnalysis';
import {readFile} from 'node:fs/promises';
import {routeCandidates,routeInput} from '../../workers/api/src/routing';
const {createServer}=createRequire(import.meta.url)('./serve-route-app.cjs');
async function main(){
const pg=await prepareDatabase();
await pg.query("INSERT INTO auth_user (id,name,email,email_verified,created_at,updated_at) VALUES ('local-route-review','路線測試','review@example.invalid',true,now(),now())");
const store:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]};
// Deliberately fake provider in this isolated database: never calls Google or needs a real key.
const send:typeof fetch=async url=>String(url).includes('oauth2')?Response.json({access_token:'isolated-test',token_type:'Bearer'}):String(url).includes('gmail.googleapis')?Response.json({id:'simulated-not-sent'}):new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'braking',eventRef:1,text:'提早觀察前方並平順減速，減少突然煞車。'},{category:'cornering',eventRef:2,text:'入彎前調整速度，過彎保持平順操作。'}]})}]}}]}));
const app=createApp(()=>store,()=>({handler:async()=>new Response(null,{status:404}),api:{getSession:async()=>({user:{id:'local-route-review',name:'路線測試',email:'review@example.invalid'},session:{id:'local-only'}})}}),send);
const env:Env={RIDES_ENABLED:'1',GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential',AUTH_MAIL_ENABLED:'1',GMAIL_CLIENT_ID:'fixture-client',GMAIL_CLIENT_SECRET:'fixture-secret',GMAIL_REFRESH_TOKEN:'fixture-refresh',ASSETS:{fetch:async request=>{const name=new URL(request.url).pathname.split('/').at(-1)!;if(!['font.bin','metrics.bin','metadata.json'].includes(name))return new Response(null,{status:404});return new Response(await readFile(new URL('../../assets/report-fonts/'+name,import.meta.url)));}}};
if(process.argv.includes('--report-review')||process.argv.includes('--field-review')){
 const start=Date.now()-61000,gps:number[][]=[],motion:number[][]=[],id='4c23b71b-6952-421a-9b62-02d6329cb101';
 for(let s=0;s<=60;s++)gps.push([start+s*1000,22.639+s*.00006,120.3028,5,s===10?12:s===11?8:s===12?4:8,0,s===0?1:0]);
 for(let ms=0;ms<=60000;ms+=40)motion.push([start+ms,ms>=10000&&ms<=12000?5:0,0,0,ms>=10000&&ms<=12000?50:0,0,0]);
 const fieldReview=process.argv.includes('--field-review');if(fieldReview){gps.splice(20,8);gps[20][6]=1;}
 const payload={gps,motion,gaps:fieldReview?[{at:start+21000,reason:'gps_invalid'}]:[]},analysis=analyseRide([payload],start,start+60000,'granted',{...analysisConfig,calibrated:!fieldReview});delete analysis.track;
 await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status,summary) VALUES($1,'local-route-review',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete',$4::jsonb)",[id,start,start+60000,JSON.stringify({reasons:[]})]);
 await pg.query('INSERT INTO rider_trip_chunk VALUES($1,0,$2::jsonb)',[id,JSON.stringify(payload)]);
 await pg.query('INSERT INTO rider_trip_report(trip_id,analysis) VALUES($1,$2::jsonb)',[id,JSON.stringify(analysis)]);
}
const provider=process.argv.includes('--turn-review')?JSON.parse(await readFile(new URL('../../work/v2/turn-provider-public-fixture.json',import.meta.url),'utf8')):null;
const server=createServer({rides:(request:Request)=>app.fetch(request,env),...(provider?{routeFixture:(input:unknown)=>routeCandidates(routeInput(input),{ROUTING_URL:'https://routes.fixture.test/route'},async()=>Response.json(provider))}:{})});
const cleanup=setInterval(()=>void app.scheduled({},env),3600000);
const port=Number(process.argv.find(arg=>arg.startsWith('--port='))?.slice(7))||(process.argv.includes('--report-review')?8796:8795);
server.listen(port,'127.0.0.1',()=>console.log('Isolated rider-data preview: http://127.0.0.1:'+port+'/?theme=light'));
process.on('SIGTERM',()=>{clearInterval(cleanup);server.close(()=>void pg.close());});
}
void main().catch(()=>{console.error('Cannot start isolated rider preview.');process.exitCode=1;});
