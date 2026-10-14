import test from 'node:test';import assert from 'node:assert/strict';
import {roadEvidence,eventRoads,roadLabel,compareRoutes,routeSamples,similarRoute} from '../src/rideContext';
import {rideChunk} from '../src/rides';import {coachInput} from '../src/rideCoach';
import {readRideReport,rideComparison,createRideCoach} from '../src/rideReport';
import {analysisConfig,type Analysis} from '../src/rideAnalysis';import {prepareDatabase} from './fixtures';import type {Database} from '../src/index';
const trail=(start=100000,shift=0)=>Array.from({length:120},(_,i)=>[start+i*1000,25.04,121.52+i*.0001+shift,5,10,90,i===0?1:0]);
const analysis:Analysis={version:analysisConfig.version,durationSeconds:120,distanceKm:1.2,gpsSamples:120,motionSamples:3000,reasons:[],scoreReady:true,score:85,brakingScore:100,corneringScore:70,counts:{braking:0,cornering:6},events:[],coveragePercent:95,scoringStatus:'experimental',recording:{permission:'granted',maxGpsGapMs:1000,maxMotionGapMs:40,motionHz:25,knownSpeedPercent:100}};

test('road evidence is bound to accepted GPS and junction proximity; hostile or stale labels cannot enter a report',()=>{
 const gps=[[100000,25.04,121.52,5,10,90,true]] as unknown as number[][],c={at:100000,road:'建國路',crossRoad:'博愛路',junction:[121.52,25.04]};
 assert.equal(roadEvidence(c,gps)?.crossRoad,'博愛路');
 for(const bad of [{...c,at:99000},{...c,road:'<script>'},{...c,crossRoad:'建國路'},{...c,junction:[121.6,25.1]},{...c,junction:[null,25.04]}])assert.equal(roadEvidence(bad,gps),null);
 const e={type:'cornering' as const,at:100000,latitude:25.04,longitude:121.52,intensity:1.2,detail:'fixture'};
 const events=eventRoads([e], [{gps,roads:[c]}]);assert.equal(roadLabel(events[0]),'建國路與博愛路路口附近');assert.equal(roadLabel(e),null);
 const raw={sequence:0,gps,motion:[],gaps:[],roads:[c]};assert.equal(rideChunk(raw,100000,100000).payload.roads?.length,1);
 assert.throws(()=>rideChunk({...raw,roads:[c,c]},100000,100000));assert.throws(()=>rideChunk({...raw,roads:[{...c,at:99999}]},100000,100000));
 assert.equal(rideChunk({...raw,roads:undefined},100000,100000).payload.roads,undefined);
});

test('route comparison uses same-direction geometry, normalized counts and only sufficiently similar records',()=>{
 const gps=trail(),previous={...analysis,counts:{braking:1,cornering:12}};
 const result=compareRoutes(analysis,gps,[{analysis:previous,gps:trail(0,.00003)}]);assert.equal(result.status,'available');assert.equal(result.previousRides,1);assert.equal(result.current?.corneringPerKm,5);assert.equal(result.previous?.corneringPerKm,10);
 const reversed=gps.slice().reverse().map((p,i)=>[i*1000,...p.slice(1,6),i===0?1:0]);
 assert.equal(similarRoute(routeSamples(gps),routeSamples(reversed)),false);
 for(const [a,p]of [
  [analysis,trail(0,.003)],
  [{...analysis,version:'old-threshold'},gps],
  [{...analysis,coveragePercent:50},gps],
  [{...analysis,distanceKm:2},gps],
  [analysis,gps.map(p=>[...p.slice(0,6),1])],
 ] as [Analysis,number[][]][]){assert.equal(compareRoutes(analysis,gps,[{analysis:a,gps:p}]).status,'insufficient');}
 const detour=gps.map((p,i)=>i>50?[p[0],p[1]+.003,...p.slice(2)]:p);assert.equal(compareRoutes(analysis,gps,[{analysis,gps:detour}]).status,'insufficient');
});

test('history sent to Gemini is aggregate only and never includes road names, coordinates or previous identifiers',()=>{
 const gps=trail(),c=compareRoutes(analysis,gps,[{analysis,gps}]),a={...analysis,events:[{type:'cornering' as const,at:100000,latitude:25.04,longitude:121.52,intensity:1.2,detail:'fixture',location:{road:'建國路',crossRoad:'博愛路',source:'navigation' as const}}]};
 const input=JSON.stringify(coachInput(a,c));assert.ok(input.includes('previousRoutes'));for(const value of ['建國路','博愛路','latitude','longitude','100000','25.04','121.52','history'])assert.equal(input.includes(value),false,value);
 assert.equal('previousRoutes' in coachInput(a,{status:'insufficient',previousRides:0}),false);
});

test('private comparisons exclude other owners, future trips and expired raw data; event labels survive report reload',async()=>{
 const pg=await prepareDatabase();try{
  const store:Database={query:async(q,v=[]) => (await pg.query(q,v)).rows as Record<string,unknown>[]},now=Date.now()-120000;
  const ids=['c0138cc1-8104-4f7d-911b-3c02bb642779','c0138cc1-8104-4f7d-911b-3c02bb642780','c0138cc1-8104-4f7d-911b-3c02bb642781','c0138cc1-8104-4f7d-911b-3c02bb642782','c0138cc1-8104-4f7d-911b-3c02bb642783'];
  await pg.exec("INSERT INTO auth_user(id,name,email,created_at,updated_at) VALUES('other','other','other@example.invalid',now(),now())");
  for(let i=0;i<ids.length;i++){
   const start=i===0?now:i===3?now+120000:now-i*240000,gps=trail(start),roads=[{at:start+50000,road:'建國路',crossRoad:'博愛路',junction:[gps[50][2],gps[50][1]]}];
   const a={...analysis,counts:{braking:0,cornering:i===0?6:12},events:[{type:'cornering',at:start+50000,latitude:25.04,longitude:gps[50][2],intensity:1.5,detail:'fixture'}]};
   await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES($1,$2,to_timestamp($3/1000.0),to_timestamp($4/1000.0),'granted','complete')",[ids[i],i===2?'other':'test-user',start,start+119000]);
   await pg.query('INSERT INTO rider_trip_chunk(trip_id,sequence,payload) VALUES($1,0,$2::jsonb)',[ids[i],JSON.stringify({gps,motion:[],gaps:[],roads})]);
   await pg.query('INSERT INTO rider_trip_report(trip_id,analysis) VALUES($1,$2::jsonb)',[ids[i],JSON.stringify(a)]);
  }
  await pg.query("UPDATE rider_trip SET expires_at=now()-interval '1 second' WHERE id=$1",[ids[4]]);
  const report=await readRideReport(store,ids[0],'test-user');assert.equal(roadLabel(report.analysis.events[0]),'建國路與博愛路路口附近');
  const c=await rideComparison(store,ids[0],'test-user',report.analysis);assert.equal(c.previousRides,1);assert.equal(c.previous?.corneringPerKm,10);
  assert.equal((await rideComparison(store,ids[0],'other',report.analysis)).status,'insufficient');
  let requests=0;const saved=await createRideCoach(store,ids[0],'test-user',{consent:true},{GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'},async(_url,init)=>{
   requests++;const input=JSON.parse(JSON.parse(String(init?.body)).contents[0].parts[0].text);assert.equal(input.previousRoutes.count,1);assert.equal(JSON.stringify(input).includes('博愛路'),false);
   return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'cornering',eventRef:1,text:'手機觀測僅供參考，入彎前減速，彎中平順操作。'}]})}]}}]});
  });assert.equal(saved.analysis.comparison?.previousRides,1);assert.equal(requests,1);
  await pg.query("UPDATE rider_trip SET expires_at=now()-interval '1 second' WHERE id=$1",[ids[0]]);
  const reloaded=await readRideReport(store,ids[0],'test-user');assert.equal(reloaded.analysis.comparison?.previousRides,1);assert.equal(roadLabel(reloaded.analysis.events[0]),'建國路與博愛路路口附近');assert.deepEqual(reloaded.analysis.track,[]);
 }finally{await pg.close();}
});
