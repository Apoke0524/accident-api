const {test}=require('node:test'),assert=require('node:assert/strict');
const {create,config}=require('../JS/rideRecorder.js'),quality=require('../JS/sensorQuality.js');
const start=100000,destination={lat:22.65,lng:120.35};
const pos=(t,values={})=>({timestamp:t,coords:{latitude:22.639,longitude:120.3028,accuracy:5,speed:0,heading:null,...values}});
const engine=()=>create({startedAt:start,destination,quality:quality.create()});

test('road evidence accompanies only accepted GPS fixes and drains with the same raw chunk',()=>{
 const e=engine(),context={at:start,road:'建國路',crossRoad:'博愛路',junction:[120.3028,22.639]};
 e.position(pos(start),start,context);e.position(pos(start+1000),start+1000,context);
 const chunk=e.drain(start+2000,true);assert.equal(chunk.roads.length,1);assert.equal(chunk.roads[0].at,chunk.gps[0][0]);assert.equal(chunk.roads[0].crossRoad,'博愛路');
 e.position(pos(start+3000,{accuracy:100}),start+3000,{...context,at:start+3000});assert.equal(e.drain(start+4000,true).roads,undefined);
});
test('track excludes stale/imprecise/null coordinates, time reversal and impossible jumps',()=>{
 const e=engine();assert.equal(e.position(pos(start),start).accepted,true);
 for(const [p,now] of [[pos(start),start+1],[pos(start+1000,{latitude:null}),start+1000],[pos(start+2000,{accuracy:70}),start+2000],[pos(start+3000,{latitude:23}),start+3000],[pos(start+4000),start+9000]])assert.equal(e.position(p,now).accepted,false);
 assert.equal(e.position(pos(start+10000),start+10000).accepted,true);
 const raw=e.drain(start+11000,true);assert.equal(raw.gps.length,2);assert.equal(raw.gps[1][6],true);assert.equal(raw.gps[0][4],0);assert.equal(raw.gps[0][5],null);assert.equal(e.summary(start+11000).rejectedGps,5);
});
test('movement needs three reliable fixes; traffic lights do not end a trip, arrival requires sustained stop',()=>{
 const e=engine();for(let n=0;n<3;n++){const state=e.position(pos(start+n*1000,{speed:4}),start+n*1000);assert.equal(state.moving,n===2);}
 for(let n=3;n<40;n++)assert.equal(e.position(pos(start+n*1000),start+n*1000).arrived,false);
 let arrived=false;for(let n=50;n<=80;n++)arrived=e.position(pos(start+n*1000,{latitude:destination.lat,longitude:destination.lng}),start+n*1000).arrived;
 assert.equal(arrived,true);assert.equal(e.summary(start+80000).movingAt,start+2000);
});
test('motion needs linear acceleration and rotation, is bounded to 25Hz, and never manufactures scores',()=>{
 const e=engine(),good={acceleration:{x:0,y:0,z:0},rotationRate:{alpha:0,beta:0,gamma:0}};
 e.sample({accelerationIncludingGravity:{x:0,y:0,z:9.8}},start);
 for(let n=1;n<=1000;n++)e.sample(good,start+n);
 const raw=e.drain(start+2000,true);assert.ok(raw.motion.length<=26);assert.ok(raw.motion.length>=25);assert.equal(raw.motion[0][1],0);
 const s=e.finish(start+2000);assert.equal(s.score,null);assert.equal(s.scoreReady,false);e.sample(good,start+3000);assert.equal(e.drain(start+3000,true),null);
});
test('background samples are excluded, foreground resumes with a gap and quality flags',()=>{
 const e=engine();e.position(pos(start),start);e.visibility('hidden',start+1);assert.equal(e.position(pos(start+1000),start+1000).accepted,false);
 e.visibility('visible',start+2000);e.position(pos(start+3000),start+3000);
 const raw=e.drain(start+4000,true);assert.equal(raw.gps.length,2);assert.equal(raw.gps[1][6],true);assert.ok(e.summary(start+4000).reasons.includes('background_interruption'));
 assert.equal(config.maxDurationMs,4*3600000);
});
