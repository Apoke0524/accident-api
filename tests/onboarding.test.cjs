const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../JS/onboarding.js','utf8');
function setup(storage=new Map(),blocked=false){
 const nodes=new Map(),timers=new Map(),frames=new Map();let count=0,otherModal=false;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{style:{},hidden:false,open:false,isConnected:true,handlers:{},textContent:'',
  rect:{left:20,top:20,width:48,height:48,right:68,bottom:68},
  addEventListener(name,fn){this.handlers[name]=fn;},getBoundingClientRect(){return this.rect;},
  focus(){root.document.activeElement=this;},showModal(){this.open=true;},close(){this.open=false;this.handlers.close?.();},
  querySelectorAll(){return Array.from({length:6},()=>({classList:{toggle(){}}}));}});return nodes.get(id);};
 const root={currentAccount:{id:'rider-a'},systemStarted:true,localStorage:{getItem(k){if(blocked)throw Error();return storage.get(k);},setItem(k,v){if(blocked)throw Error();storage.set(k,v);}},
  setTimeout(fn){timers.set(++count,fn);return count;},clearTimeout(id){timers.delete(id);},requestAnimationFrame(fn){frames.set(++count,fn);return count;},cancelAnimationFrame(id){frames.delete(id);},addEventListener(){},closeAccount(){otherModal=false;},
  document:{getElementById:node,activeElement:node('previous'),querySelector(selector){return selector==='dialog[open]'?(otherModal?node('accountDialog'):null):node(selector);}}};root.window=root;
 node('routePanel').hidden=true;node('reportModal').style.display='none';node('onboardingDialog').rect={left:0,top:0,width:390,height:740};node('onboardingCard').rect={left:0,top:0,width:350,height:282};
 vm.runInNewContext(source,root);
 return {root,node,storage,modal(value){otherModal=value;},tick(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}},click(id){node(id).handlers.click();}};
}
test('tour requires authenticated map entry and a delayed entry cannot cross accounts or logout',()=>{
 const a=setup();a.root.currentAccount=null;a.root.Onboarding.maybeStart();a.tick();assert.equal(a.node('onboardingDialog').open,false);
 a.root.currentAccount={id:'rider-a'};a.root.Onboarding.maybeStart();a.root.currentAccount={id:'rider-b'};a.tick();assert.equal(a.node('onboardingDialog').open,false);
 a.root.Onboarding.maybeStart();a.root.Onboarding.stop();a.tick();assert.equal(a.node('onboardingDialog').open,false);assert.equal(a.storage.size,0);
});
test('six steps finish once per account; skip persists; replay works without opening app controls',()=>{
 const a=setup();a.root.Onboarding.maybeStart();a.tick();assert.equal(a.node('onboardingDialog').open,true);assert.equal(a.node('onboardingProgress').textContent,'1 / 6');
 a.click('onboardingNext');assert.equal(a.node('onboardingProgress').textContent,'2 / 6');a.click('onboardingBack');assert.equal(a.node('onboardingProgress').textContent,'1 / 6');
 for(let i=0;i<5;i++)a.click('onboardingNext');assert.equal(a.node('onboardingProgress').textContent,'6 / 6');a.click('onboardingNext');assert.equal(a.node('onboardingDialog').open,false);
 const reloaded=setup(a.storage);reloaded.root.Onboarding.maybeStart();reloaded.tick();assert.equal(reloaded.node('onboardingDialog').open,false);
 reloaded.modal(true);reloaded.click('restartGuideBtn');assert.equal(reloaded.node('onboardingDialog').open,true);reloaded.click('onboardingSkip');assert.equal(reloaded.node('onboardingDialog').open,false);
 reloaded.root.currentAccount={id:'rider-b'};reloaded.root.Onboarding.maybeStart();reloaded.tick();assert.equal(reloaded.node('onboardingDialog').open,true);
});
test('security, route planning and unfinished reports are never interrupted',()=>{
 for(const block of ['modal','route','report']){const a=setup();if(block==='modal')a.modal(true);if(block==='route')a.node('routePanel').hidden=false;if(block==='report')a.node('reportModal').style.display='flex';a.root.Onboarding.maybeStart();a.tick();assert.equal(a.node('onboardingDialog').open,false);assert.equal(a.storage.size,0);}
});
test('storage denial remains usable and Escape has the same completion behavior as skip',()=>{
 const a=setup(new Map(),true);a.root.Onboarding.maybeStart();a.tick();let prevented=false;a.node('onboardingDialog').handlers.cancel({preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(a.node('onboardingDialog').open,false);a.root.Onboarding.maybeStart();a.tick();assert.equal(a.node('onboardingDialog').open,false);
});
test('card stays within a small viewport and moves above bottom controls; owner change closes it',()=>{
 const a=setup();a.root.Onboarding.maybeStart();a.tick();assert.ok(parseFloat(a.node('onboardingCard').style.left)>=16);assert.ok(parseFloat(a.node('onboardingCard').style.top)+282<=724);
 a.node('#layersBtn').rect={left:12,top:650,width:130,height:44,right:142,bottom:694};for(let i=0;i<3;i++)a.click('onboardingNext');assert.ok(parseFloat(a.node('onboardingCard').style.top)+282<650);
 a.root.currentAccount={id:'different'};a.click('onboardingNext');assert.equal(a.node('onboardingDialog').open,false);assert.equal(a.storage.size,0);
});
test('short landscape viewport puts the card beside zoom controls when neither vertical side fits',()=>{
 const a=setup();a.node('onboardingDialog').rect={width:844,height:390};a.node('.leaflet-control-zoom').rect={left:790,top:220,width:32,height:64,right:822,bottom:284};a.root.Onboarding.maybeStart();a.tick();for(let i=0;i<4;i++)a.click('onboardingNext');
 assert.ok(parseFloat(a.node('onboardingCard').style.left)+350<790);assert.ok(parseFloat(a.node('onboardingCard').style.top)>=16);assert.ok(parseFloat(a.node('onboardingCard').style.top)+282<=374);
});
