const {test}=require('node:test'),assert=require('node:assert/strict'),{create,instruction}=require('../JS/turnGuidance');
const coords=[[120.3,22.64],[120.301,22.64],[120.302,22.64],[120.302,22.641],[120.302,22.642]];
const step=(type,modifier,shapeIndex,road='建國路')=>({type,modifier,shapeIndex,road,distance:100,duration:12});
const route={coordinates:coords,distance:420,duration:60,directionsAvailable:true,steps:[step('depart','',0),step('turn','left',2),step('arrive','',4)]};
const pos=(lng,lat,t,speed=8,accuracy=5)=>({timestamp:t,coords:{longitude:lng,latitude:lat,speed,accuracy}});

test('ride road labels use the current segment and only nearby distinct named turns become junctions',()=>{
 const now=Date.now(),named={...route,steps:[step('depart','',0,'建國路'),step('turn','left',2,'博愛路'),step('arrive','',4)]};
 const e=create(named);assert.equal(e.update(pos(120.3,22.64,now),now).roadContext.road,'建國路');
 const near=e.update(pos(120.3018,22.64,now+6000,30),now+6000).roadContext;
 assert.equal(near.road,'建國路');assert.equal(near.crossRoad,'博愛路');assert.deepEqual(near.junction,named.coordinates[2]);assert.equal(near.at,now+6000);
 assert.equal(e.update(pos(120.3019,22.64,now+7000,8,80),now+7000).roadContext,undefined);
 const ramp=create({...named,steps:[named.steps[0],{...named.steps[1],type:'on ramp'},named.steps[2]]});ramp.update(pos(120.3,22.64,now),now);
 assert.equal(ramp.update(pos(120.3018,22.64,now+6000,30),now+6000).roadContext.crossRoad,undefined);
});

test('English turn speech translates actions and distances without pretending to translate Chinese road names',()=>{
 assert.equal(instruction(step('turn','right',1),'en'),'Turn right');assert.equal(instruction(step('turn','right',1,'Main Street'),'en'),'Turn right onto Main Street');
  const now=Date.now(),engine=create({...route,steps:[step('depart','',0),step('turn','left',1),step('arrive','',4)]},{language:()=> 'en'});engine.update(pos(120.3,22.64,now),now);const next=engine.update(pos(120.3002,22.64,now+1000),now+1000);assert.match(next.speech.text,/In .* metres, turn left/);assert.ok(!/[\u4e00-\u9fff]/.test(next.speech.text));assert.equal(next.distance.endsWith(' metres'),true);assert.match(next.text,/Turn left/);
});

test('route camera distinguishes isolated turns from nearby consecutive turns and complex junctions',()=>{
 const now=Date.now(),evaluate=steps=>create({...route,steps:[step('depart','',0),...steps,step('arrive','',4)]}).update(pos(120.3,22.64,now),now).camera;
 assert.equal(evaluate([step('turn','left',1)]).zoom,17);
 assert.equal(evaluate([step('new name','straight',1),step('continue','straight',2)]).zoom,17);
 assert.equal(evaluate([step('turn','left',1),step('turn','right',2)]).reason,'consecutive_turns');
 for(const type of ['roundabout','fork','merge','off ramp'])assert.equal(evaluate([step(type,'right',1)]).reason,'complex_junction');
 assert.equal(evaluate([step('turn','sharp left',1)]).zoom,18);
 assert.equal(evaluate([step('roundabout','',4)]).zoom,17,'distant complexity does not zoom early');
});
test('stopping near a junction does not advance the camera along a drifted fix; bad fixes supply no camera',()=>{
 const now=Date.now(),e=create({...route,steps:[step('depart','',0),step('roundabout','',1),step('arrive','',4)]});
 assert.equal(e.update(pos(120.3,22.64,now),now).camera.zoom,18);
 assert.equal(e.update(pos(120.30015,22.64,now+1000,0),now+1000).camera.zoom,18);
 assert.equal(e.update(pos(120.302,22.641,now+2000,8,100),now+2000).camera,undefined);
});
test('Chinese instructions cover turns, forks, ramps, roundabouts and unknown metadata without inventing lanes',()=>{
 assert.match(instruction(step('turn','left',1)),/左轉.*建國路/);assert.match(instruction(step('turn','right',1)),/右轉/);assert.match(instruction({...step('roundabout','',1),exit:3}),/第 3 個出口/);assert.match(instruction(step('fork','slight right',1)),/靠右/);assert.match(instruction(step('off ramp','right',1)),/離開匝道/);assert.match(instruction(step('unknown','',1)),/依道路指示/);
});
test('advance and junction prompts occur once; stopped GPS drift, stale and inaccurate fixes cannot announce turns',()=>{
 const e=create(route),now=Date.now();let r=e.update(pos(120.3,22.64,now),now);assert.equal(r.index,1);assert.equal(r.speech,null);
 r=e.update(pos(120.3011,22.64,now+6000,20),now+6000);assert.match(r.speech.text,/前方.*左轉/);
 r=e.update(pos(120.3013,22.64,now+9000),now+9000);assert.equal(r.speech,null);
 r=e.update(pos(120.30185,22.64,now+15000),now+15000);assert.match(r.speech.text,/現在.*左轉/);
 assert.equal(e.update(pos(120.3019,22.64,now+16000,0),now+16000).speech,null);
 assert.equal(e.update(pos(120.302,22.64002,now+17000,8,80),now+17000).reliable,false);
 assert.equal(e.update(pos(120.302,22.64004,now+18000),now+25000).reliable,false);
 assert.equal(e.health(now+30000).reliable,false);assert.equal(e.canArrive(),false);
});
test('progress follows the selected path and does not snap to a future self crossing or destination',()=>{
 const e=create({...route,coordinates:[[120.3,22.64],[120.301,22.64],[120.301,22.641],[120.3,22.641],[120.3,22.64]],steps:[step('depart','',0),step('turn','left',1),step('turn','left',2),step('turn','left',3),step('arrive','',4)]}),now=Date.now();
 assert.equal(e.update(pos(120.3,22.64,now),now).index,1);assert.equal(e.canArrive(),false);
 assert.equal(e.update(pos(120.31,22.64,now+1000),now+1000).offRoute,true);
 assert.equal(create({...route,directionsAvailable:false}).update(null).available,false);
});

test('a queued or interrupted turn can retry while relevant, with bounded backoff and no stale-step replay',()=>{
 const e=create(route),now=Date.now();e.update(pos(120.3,22.64,now),now);
 let r=e.update(pos(120.3011,22.64,now+6000,20),now+6000);const speech=r.speech;assert.ok(speech);e.speechFailed(speech,now+6000);
 assert.equal(e.update(pos(120.3012,22.64,now+7000,8),now+7000).speech,null);
 r=e.update(pos(120.3013,22.64,now+8000,8),now+8000);assert.match(r.speech.text,/左轉/);
 assert.equal(e.update(pos(120.3014,22.64,now+9000,8),now+9000).speech,null,'success remains deduplicated');
});
