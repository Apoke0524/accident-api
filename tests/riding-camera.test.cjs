const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../JS/ridingCamera.js');
const fix=(kmh,heading=270,accuracy=5)=>({latitude:22.7333,longitude:120.2855,speed:kmh===null?null:kmh/3.6,heading,accuracy});
test('stopping preserves the last moving bearing, including valid north; unknown bearing shows a dot',()=>{
 const camera=create();assert.equal(camera.update(fix(20),1000).mode,'arrow');
 const stop=camera.update(fix(0,0),2000);assert.equal(stop.mode,'dot');assert.equal(stop.heading,270);
 assert.equal(camera.update(fix(1,0),3000).heading,270);
 assert.equal(camera.update(fix(20,null),4000).mode,'dot');
 assert.equal(camera.update(fix(20,0),5000).heading,0);
 camera.reset();assert.equal(camera.update(fix(0,0),6000).heading,null);
});
const route=(zoom=17,revision=1)=>({active:true,reliable:true,zoom,revision});
test('speed and stopping never select zoom; only matched navigation can change it',()=>{
 for(const speed of [0,15,35,50,null]){
  assert.equal(create().update(fix(speed),1000).zoom,null);
  assert.equal(create().update(fix(speed),1000,route()).zoom,17);
 }
 const c=create();c.update(fix(50),1000,route());
 assert.equal(c.update(fix(0),2000,route()).zoom,17);
 assert.equal(c.update(fix(0),3000,{active:false}).zoom,null);
});
test('complex route zoom waits two seconds; nearby view returns only after six seconds',()=>{
 const c=create();c.update(fix(30),1000,route());
 assert.equal(c.update(fix(30),2000,route(18)).zoom,17);
 assert.equal(c.update(fix(30),3000,route(18)).zoom,17);
 assert.equal(c.update(fix(30),4000,route(18)).zoom,18);
 for(let t=5000;t<11000;t+=1000)assert.equal(c.update(fix(30),t,route()).zoom,18);
 assert.equal(c.update(fix(30),11000,route()).zoom,17);
});
test('gaps, inaccurate fixes and unmatched or replanning routes cannot finish a transition',()=>{
 const c=create();c.update(fix(30),1000,route());c.update(fix(30),2000,route(18));
 assert.equal(c.update(fix(30),6000,route(18)).zoom,17);
 assert.equal(c.update(fix(30,0,100),7000,route(18)).usable,false);
 assert.equal(c.update(fix(30),8000,route(18)).zoom,17);
 assert.equal(c.update(fix(30),9000,{...route(18),reliable:false}).zoom,null);
 assert.equal(c.update(fix(30),10000,route(18)).zoom,17);
 assert.equal(c.update(fix(30),11000,route(18)).zoom,17);
 assert.equal(c.update(fix(30),12000,route(18)).zoom,18);
 assert.equal(c.update(fix(30),13000,route(17,2)).zoom,18,'rerouting keeps the current scale until a stable new context');
 assert.equal(c.update(fix(30),14000,route(15,2)).zoom,null);
});
test('a reroute does not immediately jump from ordinary roads to a complex-junction scale',()=>{const c=create();c.update(fix(30),1000,route());assert.equal(c.update(fix(30),2000,route(18,2)).zoom,17);assert.equal(c.update(fix(30),4000,route(18,2)).zoom,18);});
test('invalid coordinates and heading are not trusted; stopped fixes do not turn north',()=>{
 const c=create();c.update(fix(20,180),1000);
 for(const heading of [null,NaN,Infinity,-1,360]){
  const state=c.update(fix(20,heading),2000);assert.equal(state.mode,'dot');assert.equal(state.heading,180);
 }
 assert.equal(c.update({...fix(20),latitude:NaN},3000).usable,false);
 assert.equal(c.update(fix(0,0),4000).heading,180);
});
