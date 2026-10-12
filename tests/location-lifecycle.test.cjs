const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(options={}){
 const nodes={locationControl:{dataset:{},setAttribute(key,value){this[key]=value;}},status:{dataset:{}},statusHeading:{},statusText:{style:{}},enableLocationBtn:{addEventListener(_,fn){this.click=fn;}},locationHint:{}};
 const watches=[],cleared=[],intervals=[],views=[];let now=100000;
 const marker={addTo(){return this;},setLatLng(){},options:{},update(){this.angle=this.options.rotation;},setIcon(icon){this.icon=icon;},remove(){}};
 const context={console:{log(){},warn(){},error(){}},Date:{now:()=>now},Math,isNaN,
 document:{getElementById:id=>nodes[id],createElement:()=>({}),head:{appendChild(){}},...options.document},
 navigator:{geolocation:{watchPosition(success,error){watches.push({success,error});return watches.length;},clearWatch:id=>cleared.push(id)}},
 setInterval:fn=>{intervals.push(fn);return intervals.length;},setTimeout(){},clearTimeout(){},clearInterval(){},
 fetch:async()=>({json:async()=>({})}),L:{marker:()=>marker},riderIcons:{arrow:{},dot:{}},map:{getZoom:()=>17,setView(point,zoom){views.push({point,zoom});},panTo(){}},...options.context};
 context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/ridingCamera.js','utf8'),context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/geolocation.js','utf8'),context);
 return {context,nodes,views,marker,watches,cleared,intervals,run:code=>vm.runInContext(code,context),advance:ms=>now+=ms};
}
const fix={coords:{latitude:22.73,longitude:120.28,speed:0,heading:0,accuracy:5}};

test('navigation turns the map below an upright arrow and preserves bearing on stop or GPS failure',()=>{
 let bearing=0;const headings=[],pauses=[],map={getZoom:()=>17,getBearing:()=>bearing,setHeading(h){headings.push(h);bearing=-h;},stopHeadingUp(){pauses.push(true);},setBearing(h){bearing=h;},panTo(){},setView(){}};
 const app=setup({context:{map,getNavigationState:()=>({active:true}),getNavigationCameraContext:()=>({active:true,reliable:true,revision:1,zoom:17})}});app.context.startTracking();
 const publish=(speed,heading)=>app.watches[0].success({coords:{...fix.coords,speed,heading}});
 publish(10,90);assert.deepEqual(headings,[90]);assert.equal(app.marker.angle,0);
 publish(0,0);assert.equal(bearing,-90);assert.equal(app.run('currentHeading'),90);assert.deepEqual(headings,[90]);
 publish(10,null);assert.equal(bearing,-90);assert.equal(app.run('riderMode'),'dot');
 app.context.isFollowMode=false;publish(10,180);assert.deepEqual(headings,[90]);assert.equal(app.marker.angle,90);
 app.watches[0].error({code:2});assert.ok(pauses.length>=2);assert.equal(bearing,-90);
 app.context.resetNavigationCamera();assert.equal(bearing,0);
});
test('browsing does not request GPS until an explicit activation',()=>{
 const app=setup();assert.equal(app.watches.length,0);app.nodes.enableLocationBtn.click();assert.equal(app.watches.length,1);assert.match(app.nodes.statusText.textContent,/等待/);
});
test('retry replaces the watch and timer stays single; stale callbacks are ignored',()=>{
 const app=setup();app.context.startTracking();app.context.startTracking();assert.deepEqual(app.cleared,[1]);assert.equal(app.intervals.length,1);
 app.watches[0].success(fix);app.watches[0].error({code:1});assert.equal(app.run('lastGpsTime'),0);assert.match(app.nodes.statusText.textContent,/等待/);
 app.watches[1].success(fix);assert.equal(app.run('lastGpsTime'),100000);app.intervals[0]();assert.match(app.nodes.statusText.innerHTML,/GPS 定位中/);
 app.advance(4000);app.intervals[0]();assert.match(app.nodes.statusText.innerHTML,/已過期/);
});
for(const [code,text] of [[1,'未獲允許'],[2,'無法取得'],[3,'逾時']])test('GPS error '+code+' clears stale position and explains recovery',()=>{
 const app=setup();app.context.startTracking();app.watches[0].success(fix);app.watches[0].error({code});assert.equal(app.run('latestPosition'),null);assert.equal(app.run('lastGpsTime'),0);assert.match(app.nodes.statusHeading.textContent,new RegExp(text));assert.match(app.nodes.statusText.textContent,/語音預警暫停/);assert.equal(app.nodes.enableLocationBtn.textContent,'重試');assert.equal(app.nodes.status.dataset.locationState,'blocked');
});
test('unsupported, insecure and policy-blocked contexts explain why without starting GPS',()=>{
 for(const context of [{navigator:{}},{isSecureContext:false}]){const app=setup({context});app.context.startTracking();assert.equal(app.watches.length,0);assert.match(app.nodes.statusHeading.textContent,/不支援|無法啟用/);}
 const app=setup({document:{permissionsPolicy:{allowsFeature:()=>false}}});app.context.startTracking();assert.equal(app.watches.length,0);assert.match(app.nodes.statusHeading.textContent,/環境限制/);
});
test('location dot is green only for a usable fix and loses green on stale/error positions',()=>{
 const app=setup();app.context.startTracking();
 app.watches[0].success({...fix,coords:{...fix.coords,accuracy:100}});app.intervals[0]();
 assert.equal(app.nodes.locationControl.dataset.locationState,'waiting');
 app.watches[0].success(fix);app.advance(2000);app.intervals[0]();
 assert.equal(app.nodes.locationControl.dataset.locationState,'active');
 app.advance(2000);app.intervals[0]();assert.equal(app.nodes.locationControl.dataset.locationState,'blocked');
 assert.match(app.nodes.locationControl['aria-label'],/訊號中斷/);
 app.watches[0].error({code:1});assert.equal(app.nodes.locationControl.dataset.locationState,'blocked');
});

test('authenticated map entry automatically starts exactly one watch; logout permits a new entry',()=>{
 const app=setup();app.nodes['main-app']={style:{}};app.nodes['splash-screen']={style:{}};
 app.context.playWarningVoice=async()=>true;
 vm.runInContext(fs.readFileSync(__dirname+'/../JS/splashScreen.js','utf8'),app.context);
 app.context.forceStartSystem();assert.equal(app.watches.length,0);
 app.context.currentAccount={id:'review'};app.context.forceStartSystem();app.context.forceStartSystem();
 assert.equal(app.watches.length,1);
 app.context.stopTracking();app.context.systemStarted=false;app.context.forceStartSystem();assert.equal(app.watches.length,2);assert.deepEqual(app.cleared,[1]);
});
test('stationary north/creeping fixes retain west; stale and unknown direction change arrow to dot',()=>{
 const app=setup();app.context.startTracking();const publish=(speed,heading)=>app.watches[0].success({coords:{...fix.coords,speed,heading}});
 publish(10,270);assert.equal(app.run('currentHeading'),270);assert.equal(app.run('riderMode'),'arrow');
 publish(0,0);assert.equal(app.run('currentHeading'),270);assert.equal(app.run('riderMode'),'dot');
 publish(.6,0);assert.equal(app.run('currentHeading'),270);
 publish(10,null);assert.equal(app.run('riderMode'),'dot');
 publish(10,270);app.advance(4000);app.intervals[0]();assert.equal(app.run('riderMode'),'dot');assert.equal(app.run('currentHeading'),270);
});
test('manual browsing is respected on the first fix; one location click resumes camera without a new watch',()=>{
 const app=setup();app.context.startTracking();app.context.isFollowMode=false;app.watches[0].success(fix);
 assert.equal(app.views.length,0);app.context.followCurrentLocation();assert.equal(app.views.length,1);assert.equal(app.views[0].zoom,17);assert.equal(app.watches.length,1);assert.equal(app.context.isFollowMode,true);
});
test('missing speed freezes auto zoom; malformed/stale GPS cannot recenter or change remembered heading',()=>{
 const app=setup();app.context.startTracking();const publish=coords=>app.watches[0].success({coords:{...fix.coords,...coords}});
 publish({speed:10,heading:270});app.views.length=0;
 publish({speed:null,heading:0});assert.equal(app.run('currentSpeed'),null);assert.equal(app.views.length,0);
 publish({latitude:NaN,speed:10,heading:0});app.context.followCurrentLocation();assert.equal(app.views.length,0);assert.equal(app.run('currentHeading'),270);
 app.watches.at(-1).success({coords:{...fix.coords,speed:10,heading:0},timestamp:1});assert.equal(app.run('currentHeading'),270);assert.equal(app.views.length,0);
});
