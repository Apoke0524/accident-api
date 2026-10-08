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
test('initial known speed selects a useful zoom; missing speed cannot be treated as stopped',()=>{
 for(const [speed,zoom]of [[0,18],[15,17],[35,16],[50,15]])assert.equal(create().update(fix(speed),1000).zoom,zoom);
 const c=create();c.update(fix(50),1000);assert.equal(c.update(fix(null),2000).zoom,null);
 assert.equal(c.update(fix(50),3000).zoom,15);
});
test('cruise zoom requires sustained speed and hysteresis prevents threshold flicker',()=>{
 const c=create();c.update(fix(30),1000);
 for(const t of [2000,3000,4000])assert.equal(c.update(fix(46),t).zoom,16);
 assert.equal(c.update(fix(46),5000).zoom,15);
 for(const [t,speed]of [[6000,44],[7000,39],[8000,45],[9000,38]])assert.equal(c.update(fix(speed),t).zoom,15);
 for(const t of [10000,11000,12000])assert.equal(c.update(fix(37),t).zoom,15);
 assert.equal(c.update(fix(37),13000).zoom,16);
});
test('one speed spike, signal gap or inaccurate fix cannot complete a zoom transition',()=>{
 const c=create();c.update(fix(30),1000);c.update(fix(50),2000);
 assert.equal(c.update(fix(30),3000).zoom,16);
 c.update(fix(50),4000);assert.equal(c.update(fix(50),8000).zoom,16);
 assert.equal(c.update(fix(0,0,100),9000).usable,false);
 assert.equal(c.update(fix(50),10000).zoom,16);
 assert.equal(c.update(fix(50),11000).zoom,16);
});
test('invalid coordinates and heading are not trusted; stopped fixes do not turn north',()=>{
 const c=create();c.update(fix(20,180),1000);
 for(const heading of [null,NaN,Infinity,-1,360]){
  const state=c.update(fix(20,heading),2000);assert.equal(state.mode,'dot');assert.equal(state.heading,180);
 }
 assert.equal(c.update({...fix(20),latitude:NaN},3000).usable,false);
 assert.equal(c.update(fix(0,0),4000).heading,180);
});
