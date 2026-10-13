const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=file=>fs.readFileSync(__dirname+'/../JS/'+file,'utf8');
const reply=data=>({ok:true,json:async()=>data});
const feature=(name,coords=[120.28,22.73],props={})=>({properties:{name,countrycode:'TW',city:'高雄市',...props},geometry:{coordinates:coords}});
function services(fetch,config={provider:'photon',enabled:true}) {const send=fetch;fetch=(url,options)=>String(url).endsWith('/api/places/config')?reply(config):send(url,options);const root={RoutePlanning:require('../JS/routePlanning.js')};vm.runInNewContext(source('navigationServices.js'),{window:root,fetch,URLSearchParams,Date,location:{origin:'https://worker.test'}});return root.NavigationServices;}
const start={lat:22.73,lng:120.3},end={lat:22.74,lng:120.28};
test('search finds POIs, filters malformed/foreign results, caches and sends no GPS or credentials',async()=>{
 let calls=0,url,options;
 const api=services(async(u,o)=>{calls++;url=u;options=o;return reply({features:[feature('國立高雄大學'),feature('國立高雄大學'),feature('外國',undefined,{countrycode:'CN'}),feature('破損',[NaN,22]),feature('大學路')]});});
 const results=await api.search('高雄大學');assert.equal(results.length,2);assert.equal(results[0].name,'國立高雄大學');
 await api.search('高雄大學');assert.equal(calls,1);assert.equal(new URL(url).searchParams.get('countrycode'),'TW');
 assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
 await assert.rejects(api.search(''),/請輸入/);
 await assert.rejects(services(async()=>{throw new TypeError('Failed to fetch');}).search('左營車站'),/搜尋服務暫時無法連線/);
});
test('planning accepts a recent snapshot but rejects stale, inaccurate and malformed GPS',()=>{
 const api=services(()=>{}),position={coords:{latitude:start.lat,longitude:start.lng,accuracy:5}};
 assert.ok(api.routeOrigin(position,1000,21000));assert.equal(api.routeOrigin(position,1000,32000),null);
 for(const accuracy of [undefined,NaN,-1,51])assert.equal(api.routeOrigin({coords:{...position.coords,accuracy}},1000,2000),null);
 assert.equal(api.routeOrigin(null,1000,2000),null);
});
test('moving reroutes project a bounded origin ahead without guessing when heading is unavailable',()=>{
 const app=ui(),moving={coords:{latitude:start.lat,longitude:start.lng,accuracy:5,speed:10,heading:90}},projected=app.root.predictNavigationOrigin(moving);
 assert.ok(projected.lng>start.lng);
 const travelled=Math.hypot((projected.lat-start.lat)*111320,(projected.lng-start.lng)*111320*Math.cos(start.lat*Math.PI/180));
 assert.ok(travelled<=80.1);
 const unchanged=app.root.predictNavigationOrigin({coords:{...moving.coords,heading:null}});assert.equal(unchanged.lat,start.lat);assert.equal(unchanged.lng,start.lng);
});
test('joined Taiwan city/district addresses are tokenized and matching roads precede districts',async()=>{
 let url;const api=services(async u=>{url=u;return reply({features:[feature('楠梓區'),feature('德民路')]});});
 const results=await api.search('高雄市楠梓區德民路');
 assert.equal(new URL(url).searchParams.get('q'),'高雄市 楠梓區 德民路');assert.equal(results[0].name,'德民路');
});
test('routing uses the configured backend and validates candidates without a car fallback',async()=>{
 let url,options;const api=services(async (u,o)=>{url=u;options=o;return reply({candidates:[{distance:2000,duration:180,coordinates:[[120.3,22.73],[120.28,22.74]]}]});});
 const result=await api.route(start,end);assert.equal(url,'https://worker.test/api/routes/candidates');assert.deepEqual(JSON.parse(options.body).origin,start);assert.deepEqual(Array.from(result.points[0]),[22.73,120.3]);
 assert.equal(options.credentials,'same-origin');assert.equal(options.method,'POST');
 for(const data of [{candidates:[]},{candidates:[{distance:1,duration:2,coordinates:[[NaN,22],[120,22]]}]}])await assert.rejects(services(async()=>reply(data)).route(start,end),/資料/);
 await assert.rejects(api.route(start,start),/相同/);
 await assert.rejects(services(async()=>({ok:false,json:async()=>({})})).route(start,end),/無法使用/);
 const external=new URL(api.googleDirections(end));assert.equal(external.searchParams.get('travelmode'),'two-wheeler');assert.equal(external.searchParams.has('origin'),false);
});
function ui() {
 const nodes={},events={},lines=[],pending=[],controls=[],timers=new Map();let center=start,timerId=0;
 const node=()=>({dataset:{},children:[],hidden:true,offsetHeight:400,setAttribute(key,value){this[key]=value;},getAttribute(key){return this[key];},addEventListener(key,fn){this[key]=fn;},append(...children){this.children.push(...children);},replaceChildren(){this.children=[];},querySelector(){return this.actions||(this.actions=node());},focus(){},close(){this.open=false;},showModal(){this.open=true;},classList:{add(){},remove(){},toggle(){}}});
 for(const id of ['routeDetailsToggle','routePanel','routeMessage','routeDestination','googleDirections','routeGpsBtn','routePickBtn','routeCloseBtn','placeSearch','placeQuery','searchResults','followLocationBtn','status','routeChoices','routeStartBtn','routeOverLimitBtn','routeTimeDialog','routePreference','routePreferenceLabel','routeEmission','routeEmissionDetails','routeEmissionMethod','routeChangeOriginBtn','routeTimeExplanation','routeTimeFast','routeTimeSafe','routeTimeAccept','routeTimeCancel','routeOriginPin','routePickActions','routePickConfirm','routePickCancel'])nodes[id]=node();
 for(const id of ['routeInfoDialog','routeInfoTitle','routeInfoSummary','routeInfoCarbon','routeInfoGoogle','routeInfoClose','routeInfoChangeOrigin','routeLoading','routeLoadingText','turnBanner','turnStepsList','turnStepsDialog','turnInstruction','turnDistance','turnRemaining'])nodes[id]=node();
 const planner=require('../JS/routePlanning.js');
 const root={routingHistory:[],routingReports:[],routingReportsReady:true,RouteRisk:require('../JS/routeRisk.js'),RoutePlanning:{...planner,plan:args=>planner.plan({...args,pause:async()=>{}})},NavigationServices:{pointValid:()=>true,routeOrigin:()=>null,googleDirections:()=>'',routeCandidates:(_,__,___,signal)=>new Promise((resolve,reject)=>pending.push({resolve,reject,signal})),search:()=>new Promise(resolve=>pending.push({resolve}))}};
 const layer=()=>{const l={remove(){this.removed=true;},addTo(){return this;},getBounds(){return[];},bindTooltip(){return this;}};return l;};
 const context={window:root,document:{body:node(),getElementById:id=>nodes[id],createElement:node,addEventListener(key,fn){events['document-'+key]=fn;}},map:{on(key,fn){events[key]=fn;},getContainer:()=>node(),closePopup(){},setView(){},fitBounds(){},getCenter(){return center;},panTo(p){center=Array.isArray(p)?{lat:p[0],lng:p[1]}:p;}},
 L:{DomUtil:{create(tag,_,parent){const n=node();n.tag=tag;controls.push(n);parent?.append(n);return n;}},DomEvent:{disableClickPropagation(){},on(n,event,fn){n[event]=fn;}},Control:{extend:config=>class{addTo(){config.onAdd();}}},control:{zoom:()=>({addTo(){}})},polyline(){const l=layer();lines.push(l);return l;},circleMarker:layer,marker(){return {...layer(),bindPopup(content){this.popup=content;return this;},openPopup(){return this;}};}},AbortController,setTimeout(fn,ms){timers.set(++timerId,{fn,ms});return timerId;},clearTimeout(id){timers.delete(id);},setInterval:()=>1,clearInterval(){},Date};
 vm.runInNewContext(source('navigation.js'),context);
 const fire=async(id,event='click',extra={})=>nodes[id][event]({preventDefault(){},...extra});
 return {root,nodes,pending,lines,events,controls,timers,fire};
}
const routeResult={candidates:[{coordinates:[[120.3,22.73],[120.28,22.74]],distance:2000,duration:180}]};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('search distinguishes no matches, upstream timeout and malformed service data',async()=>{
 const api=services(async()=>reply({provider:'tomtom',items:[]}),{provider:'tomtom',enabled:true});assert.equal((await api.search('高熊車站')).length,0);
 for(const [error,pattern] of [['places_timeout',/逾時/],['invalid_places_response',/回應異常/]])await assert.rejects(services(async()=>({ok:false,json:async()=>({error})}),{provider:'tomtom',enabled:true}).search('test'),pattern);
 const a=ui();a.nodes.placeQuery.value='高熊車站';const task=a.fire('placeSearch','submit');a.pending[0].resolve([]);await task;assert.match(a.nodes.searchResults.children[0].textContent,/找不到符合/);assert.equal(a.nodes.searchResults['aria-busy'],'false');
});

test('search exposes a longer-wait notice and a finite deadline instead of remaining busy forever',async()=>{
 const a=ui();a.root.NavigationServices.search=(_,signal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error(),{name:'AbortError'}))));
 a.nodes.placeQuery.value='85大樓';const task=a.fire('placeSearch','submit');const waiting=[...a.timers.values()].find(t=>t.ms===4000),timeout=[...a.timers.values()].find(t=>t.ms===12000);
 waiting.fn();assert.match(a.nodes.searchResults.children[0].textContent,/仍在查詢/);timeout.fn();await task;assert.match(a.nodes.searchResults.children[0].textContent,/逾時/);assert.equal(a.nodes.searchResults['aria-busy'],'false');assert.equal(a.timers.size,0);
});

test('the first result click opens its place popup and prevents the map click from swallowing selection',async()=>{
 const a=ui();a.nodes.placeQuery.value='車站';const task=a.fire('placeSearch','submit');a.pending[0].resolve([{name:'高雄車站',address:'高雄市',...end}]);await task;
 let stopped=false;a.nodes.searchResults.children[0].click({stopPropagation(){stopped=true;}});assert.equal(stopped,true);assert.equal(a.nodes.searchResults.hidden,true);assert.equal(a.root.isFollowMode,false);
});

test('using current location leaves the route panel visible through planning and completion',async()=>{
 const a=ui();a.root.NavigationServices.routeOrigin=()=>start;a.root.startNavigation(end.lat,end.lng);await a.fire('routeGpsBtn');assert.equal(a.nodes.routePanel.hidden,false);a.pending[0].resolve(routeResult);await flush();assert.equal(a.nodes.routePanel.hidden,false);assert.equal(a.nodes.routeStartBtn.hidden,false);
});

test('camera context follows matched maneuvers and clears on bad GPS, replanning and navigation end',async()=>{
 const app=ui();let resets=0,pauses=0;app.root.TurnGuidance=require('../JS/turnGuidance.js');app.root.resetNavigationCamera=()=>resets++;app.root.pauseNavigationCamera=()=>pauses++;
 app.root.NavigationServices.routeOrigin=()=>start;app.root.startNavigation(end.lat,end.lng);await app.fire('routeGpsBtn');
 const step=(type,index,modifier='')=>({type,modifier,shapeIndex:index,road:'測試路口',distance:100,duration:10});
 app.pending[0].resolve({candidates:[{coordinates:[[start.lng,start.lat],[120.301,22.73],[120.301,22.731],[end.lng,end.lat]],distance:2100,duration:180,directionsAvailable:true,steps:[step('depart',0),step('roundabout',1),step('arrive',3)]}]});await flush();await app.fire('routeStartBtn');
 const now=Date.now(),publish=(coords,t=now)=>app.root.onNavigationPosition({timestamp:t,coords:{longitude:start.lng,latitude:start.lat,accuracy:5,speed:8,...coords}});
 publish({});assert.equal(app.root.getNavigationCameraContext().zoom,18);assert.equal(app.root.getNavigationCameraContext().reliable,true);const revision=app.root.getNavigationCameraContext().revision;
 app.events.dragstart();assert.equal(app.root.isFollowMode,false);assert.ok(pauses>0);
 publish({accuracy:100},now+1);assert.equal(app.root.getNavigationCameraContext().reliable,false);
 for(let i=0;i<3;i++)publish({latitude:22.72},now+2+i);
  assert.equal(app.root.getNavigationState().planning,true);assert.equal(app.root.getNavigationCameraContext().reliable,false);assert.match(app.nodes.turnInstruction.textContent,/偏離路線/);assert.doesNotMatch(app.nodes.turnInstruction.textContent,/訊號不穩/);
 app.pending.at(-1).resolve(routeResult);await flush();assert.ok(app.root.getNavigationCameraContext().revision>revision);assert.equal(app.root.getNavigationCameraContext().reliable,false,'new route has no old camera match');
 await app.fire('routeStartBtn');assert.equal(app.root.getNavigationCameraContext().active,false);assert.ok(resets>0);
});

test('planning feedback is immediate, prevents duplicate starts and late cancelled responses cannot hide a newer request',async()=>{
 const app=ui();app.root.NavigationServices.routeOrigin=()=>start;app.root.startNavigation(end.lat,end.lng);await app.fire('routeGpsBtn');
 assert.equal(app.nodes.routeLoading.hidden,false);assert.match(app.nodes.routeLoadingText.textContent,/正在規劃路線/);assert.equal(app.nodes.routePanel['aria-busy'],'true');assert.equal(app.nodes.routeGpsBtn.disabled,true);assert.equal(app.nodes.routePickBtn.disabled,true);
 await app.fire('routeGpsBtn');await app.fire('routePickBtn');assert.equal(app.pending.length,1);assert.equal(app.root.getNavigationState().picking,false);
 await app.fire('routeCloseBtn');assert.equal(app.nodes.routeLoading.hidden,true);assert.equal(app.pending[0].signal.aborted,true);assert.equal(app.nodes.routeGpsBtn.disabled,false);
 app.root.startNavigation(end.lat,end.lng);await app.fire('routeGpsBtn');app.pending[0].resolve(routeResult);await flush();assert.equal(app.nodes.routeLoading.hidden,false);
 app.pending[1].resolve(routeResult);await flush();assert.equal(app.nodes.routeLoading.hidden,true);assert.equal(app.nodes.routePanel['aria-busy'],'false');assert.equal(app.nodes.routeGpsBtn.disabled,false);assert.ok(app.nodes.routeChoices.children.length>0);
});

test('timeout or provider failure clears the loading feedback and leaves retry controls enabled',async()=>{
 for(const failure of [Object.assign(new Error(),{name:'AbortError'}),new Error('路線服務暫時無法使用')]){
  const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');await app.fire('routePickConfirm');assert.equal(app.nodes.routeLoading.hidden,false);
  app.pending[0].reject(failure);await flush();assert.equal(app.nodes.routeLoading.hidden,true);assert.equal(app.nodes.routePickBtn.disabled,false);assert.equal(app.nodes.routePanel['aria-busy'],'false');assert.match(app.nodes.routeMessage.textContent,failure.name==='AbortError'?/逾時/:/暫時無法使用/);
 }
});

test('route cards expose labeled A1, A2 and citizen report counts for the selected path',async()=>{
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');app.pending[0].resolve(routeResult);await flush();
 const card=app.nodes.routeChoices.children[0],counts=card.children.find(x=>x.className==='route-choice-counts');
 assert.deepEqual(Array.from(counts.children,x=>x.textContent),['A1:0','A2:0','通報:0']);assert.match(card['aria-label'],/民眾通報 0/);assert.equal(card['aria-pressed'],'true');
});
test('ending navigation during replanning remains available and aborts the late route',async()=>{
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');app.pending[0].resolve(routeResult);await flush();await app.fire('routeStartBtn');
 let ended=0;app.root.RideCapture={finish(){ended++;}};
 const far={timestamp:Date.now(),coords:{latitude:22.72,longitude:120.3,accuracy:5,speed:8}};
 for(let n=0;n<3;n++)app.root.onNavigationPosition(far);
 assert.equal(app.nodes.routeStartBtn.disabled,false);const request=app.pending.at(-1);assert.equal(app.root.getNavigationState().planning,true);assert.equal(app.nodes.routeLoading.hidden,false);assert.match(app.nodes.routeLoadingText.textContent,/重新規劃/);
 await app.fire('routeStartBtn');assert.equal(ended,1);assert.equal(app.root.getNavigationState().active,false);assert.equal(request.signal.aborted,true);
 request.resolve(routeResult);await flush();assert.equal(app.root.getNavigationState().planning,false);assert.equal(app.nodes.routeStartBtn.textContent,'開始導航 · 安全優先');
});

test('map origin picking waits for confirmation, supports drag, rejects same destination and cancels',async()=>{
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');
 assert.equal(app.root.getNavigationState().picking,true);assert.equal(app.nodes.routeOriginPin.hidden,false);
 app.events.click({latlng:end});assert.equal(app.pending.length,0);await app.fire('routePickConfirm');
 assert.equal(app.pending.length,0);assert.match(app.nodes.routeMessage.textContent,/相同/);
 app.events['document-keydown']({key:'Escape'});assert.equal(app.nodes.routeOriginPin.hidden,true);assert.equal(app.pending.length,0);
 await app.fire('routePickBtn');await app.fire('routePickCancel');assert.equal(app.root.getNavigationState().picking,false);
 await app.fire('routePickBtn');app.events.click({latlng:start});assert.equal(app.pending.length,0);await app.fire('routePickConfirm');assert.equal(app.pending.length,1);
 assert.equal(app.nodes.routeOriginPin.hidden,true);app.root.stopNavigation();
});

test('TomTom searches use backend only, preserve branches, avoid storing results and do not silently fall back',async()=>{
 const calls=[],item={name:'玉山銀行',address:'高雄市三民區',...start};
 const api=services(async(url,options)=>{calls.push({url,options});return reply({provider:'tomtom',items:[item,item,{...item,lng:120.31,address:'高雄市苓雅區'}]});},{provider:'tomtom',enabled:true});
 assert.equal((await api.search('玉山銀行')).length,2);await api.search('玉山銀行');assert.equal(calls.length,2);
 assert.equal(calls[0].url,'https://worker.test/api/places/search');assert.deepEqual(JSON.parse(calls[0].options.body),{query:'玉山銀行',city:'KHH'});
 assert.equal(calls[0].options.credentials,'same-origin');assert.equal(calls[0].options.body.includes('key'),false);
 const disabled=services(()=>{throw Error('must not send');},{provider:'tomtom',enabled:false});await assert.rejects(disabled.search('玉山銀行'),/尚未設定/);
 const failed=services(async()=>({ok:false,json:async()=>({error:'places_authorization_required'})}),{provider:'tomtom',enabled:true});await assert.rejects(failed.search('玉山銀行'),/搜尋權限/);
  const offline=services(async()=>{throw TypeError('private network detail');},{provider:'tomtom',enabled:true});await assert.rejects(offline.search('玉山銀行'),/暫時無法連線/);
  const invalid=services(async()=>({ok:true,json:async()=>{throw Error('private upstream data');}}),{provider:'tomtom',enabled:true});await assert.rejects(invalid.search('玉山銀行'),/回應異常/);
});

test('the same search field preserves geocoding order instead of moving a map-city result above a door-number result',async()=>{
 const address={name:'金門縣金城鎮民權路32號',address:'金門縣金城鎮民權路32號',lat:24.43,lng:118.32,precision:'address'},street={name:'民權路',address:'高雄市民權路',...start,precision:'street'};
 let body;const api=services(async(_,options)=>{body=JSON.parse(options.body);return reply({provider:'tomtom',items:[address,street]});},{provider:'tomtom',enabled:true});
 const items=await api.search('金門縣金城鎮民權路32號');assert.equal(items[0].name,address.name);assert.equal(body.query,'金門縣金城鎮民權路32號');assert.equal(items[1].precision,'street');
});

test('street-only address results visibly disclose that the door number was not located',async()=>{
 const app=ui();app.nodes.placeQuery.value='臺北市市府路1號';const request=app.fire('placeSearch','submit');
 app.pending[0].resolve([{name:'市府路',address:'臺北市信義區市府路',...end,precision:'street',provider:'tomtom',attribution:'©TomTom'}]);await request;
 assert.ok(app.nodes.searchResults.children[0].children.some(child=>child.textContent==='路段位置・未定位到門牌'));
});
test('missing GPS offers map selection; cancelling or replacing a request cannot draw a late route',async()=>{
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routeGpsBtn');
 assert.equal(app.pending.length,0);assert.match(app.nodes.routeMessage.textContent,/地圖選起點/);
 await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');assert.equal(app.pending.length,1);
 app.root.stopNavigation();app.pending[0].resolve(routeResult);await flush();assert.equal(app.lines.length,0);assert.equal(app.pending[0].signal.aborted,true);
 app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');app.pending[1].resolve(routeResult);await flush();
 assert.equal(app.lines.length,1);assert.match(app.nodes.routeMessage.textContent,/同一路徑/);
 await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');app.pending[2].reject(new Error('無法連線'));await flush();
 assert.equal(app.lines[0].removed,undefined);assert.match(app.nodes.routeMessage.textContent,/無法連線/);
 app.root.startNavigation(start.lat,start.lng);assert.equal(app.lines[0].removed,true);
});
test('editing a search while a response is pending cannot show obsolete results',async()=>{
 const app=ui();app.nodes.placeQuery.value='高雄大學';const request=app.fire('placeSearch','submit');
 app.nodes.placeQuery.input();app.pending[0].resolve([{...end,name:'舊查詢'}]);await request;
 assert.equal(app.nodes.searchResults.hidden,true);
});

test('manual zoom suspends following but camera-driven zoom preserves it; location shortcut delegates directly',async()=>{
 const app=ui();app.root.isFollowMode=true;app.root.followCameraUpdating=true;app.events.zoomstart();assert.equal(app.root.isFollowMode,true);
 app.root.followCameraUpdating=false;app.events.zoomstart();assert.equal(app.root.isFollowMode,false);
 let calls=0;app.root.followCurrentLocation=()=>calls++;await app.fire('followLocationBtn');assert.equal(calls,1);
});

test('bottom-right location control calls recenter directly and never opens the old settings dialog',()=>{
 const app=ui();let calls=0,dialogs=0;app.root.followCurrentLocation=()=>calls++;app.nodes.status.showModal=()=>dialogs++;
 const button=app.controls.find(node=>node.id==='locationControl');button.click();assert.equal(calls,1);assert.equal(dialogs,0);assert.equal(button['aria-haspopup'],undefined);
});

test('strategy selection survives deviation replanning and cancels on closure',async()=>{
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');
 app.pending[0].resolve(routeResult);await flush();app.nodes.routePreference.value='balanced';await app.fire('routePreference','change');await app.fire('routeStartBtn');
 assert.equal(app.root.getNavigationState().preference,'balanced');assert.equal(app.root.getNavigationState().active,true);
 const position={coords:{latitude:22.8,longitude:120.3,accuracy:5,speed:8}};
 for(let i=0;i<2;i++)app.root.onNavigationPosition(position);assert.equal(app.pending.length,1);
 app.root.onNavigationPosition(position);assert.equal(app.pending.length,2);assert.equal(app.root.getNavigationState().planning,true);
 app.pending[1].resolve(routeResult);await flush();assert.equal(app.root.getNavigationState().preference,'balanced');assert.equal(app.root.getNavigationState().active,true);
 await app.fire('routeCloseBtn');assert.equal(app.root.getNavigationState().active,false);
});

test('over-limit avoidance during moving reroute keeps navigation and the existing recording without a dialog',async()=>{
 const a=ui();let starts=0,finishes=0;a.root.RideCapture={requestStart:async()=>{starts++;return true;},finish(){finishes++;},cancelStart(){}};
 a.root.NavigationServices.routeOrigin=()=>start;a.root.startNavigation(end.lat,end.lng);await a.fire('routeGpsBtn');a.pending[0].resolve(routeResult);await flush();await a.fire('routeStartBtn');const before=finishes;
 a.root.routingHistory=[{lat:22.73,lng:120.305,type:'A1'}];const far={coords:{latitude:22.8,longitude:120.3,accuracy:5,speed:8}};for(let i=0;i<3;i++)a.root.onNavigationPosition(far);
 a.pending[1].resolve({candidates:[{duration:100,distance:1000,coordinates:[[120.3,22.73],[120.31,22.73]]}]});await flush();a.pending[2].resolve({candidates:[{duration:151,distance:1100,coordinates:[[120.3,22.74],[120.31,22.74]]}]});await flush();
 assert.equal(a.root.getNavigationState().active,true);assert.equal(a.nodes.routeTimeDialog.open,false);assert.equal(starts,1);assert.equal(finishes,before);assert.equal(a.nodes.routeOverLimitBtn.hidden,true);assert.match(a.nodes.routeMessage.textContent,/記錄持續/);
});

test('planning alternatives remain visible but are removed when navigation starts',async()=>{
 const a=ui();a.root.routingHistory=[{lat:22.73,lng:120.305,type:'A2'}];a.root.NavigationServices.routeOrigin=()=>start;a.root.startNavigation(end.lat,end.lng);await a.fire('routeGpsBtn');
 a.pending[0].resolve({candidates:[{duration:100,distance:1000,coordinates:[[120.3,22.73],[120.31,22.73]]},{duration:120,distance:1200,coordinates:[[120.3,22.73],[120.3,22.74],[120.31,22.73]]}]});await flush();
 assert.equal(a.lines.filter(l=>!l.removed).length,2);await a.fire('routeStartBtn');assert.equal(a.root.getNavigationState().active,true);assert.equal(a.lines.filter(l=>!l.removed).length,1);
});

test('lower-exposure route over cap requires confirmation and renders its actual selected card',async()=>{
 const app=ui();app.root.routingHistory=[{lat:22.73,lng:120.305,type:'A1'}];app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');
 app.pending[0].resolve({candidates:[{duration:100,distance:1000,coordinates:[[120.3,22.73],[120.31,22.73]]}]});await flush();
 app.pending[1].resolve({candidates:[{duration:151,distance:1100,coordinates:[[120.3,22.74],[120.31,22.74]]}]});await flush();
 assert.equal(app.root.getNavigationState().selectedId,'baseline-0');assert.equal(app.nodes.routeOverLimitBtn.hidden,false);
 await app.fire('routeOverLimitBtn');assert.equal(app.nodes.routeTimeDialog.open,true);await app.fire('routeTimeCancel');assert.equal(app.root.getNavigationState().selectedId,'baseline-0');
 await app.fire('routeOverLimitBtn');await app.fire('routeTimeAccept');assert.equal(app.root.getNavigationState().selectedId,'avoid-0');assert.equal(app.root.getNavigationState().active,false);
 assert.equal(app.nodes.routeChoices.children.at(-1)['aria-pressed'],'true');await app.fire('routeStartBtn');assert.equal(app.root.getNavigationState().active,true);
});

test('missing or malformed report data cannot become zero-exposure navigation',async()=>{
 for(const fixture of [null,[{id:1,status:'active',latitude:null,longitude:120.3}]]) {
  const app=ui();app.root.routingReports=fixture;app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');await flush();
  assert.equal(app.pending.length,0);assert.equal(app.lines.length,0);assert.match(app.nodes.routeMessage.textContent,/資料/);
 }
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});await app.fire('routePickConfirm');app.pending[0].resolve(routeResult);await flush();
 app.root.routingReportsReady=false;await app.fire('routeStartBtn');assert.equal(app.root.getNavigationState().active,false);assert.match(app.nodes.routeMessage.textContent,/完整載入/);
 app.root.routingReportsReady=true;app.root.routingReports=[{id:1,status:'invalid',longitude:120.3,latitude:22.73}];await app.fire('routeStartBtn');assert.equal(app.root.getNavigationState().active,false);assert.match(app.nodes.routeMessage.textContent,/品質/);
});

test('mobile details open separately and carbon is shown once using grams',async()=>{const a=ui();a.root.matchMedia=()=>({matches:true});a.root.FuelEconomy={catalog:{},estimate:(_,__,km)=>({kg:km*.0521,kmL:44.5,source:'官方測試'})};a.root.NavigationServices.routeOrigin=()=>start;a.root.startNavigation(end.lat,end.lng);await a.fire('routeGpsBtn');a.pending[0].resolve(routeResult);await flush();assert.equal(a.nodes.routeEmission.hidden,true);assert.match(a.nodes.routeChoices.children[0].children.at(-1).textContent,/104 g/);const label=a.nodes.routeStartBtn.textContent;await a.fire('routeDetailsToggle');assert.equal(a.nodes.routeInfoDialog.open,true);assert.equal(a.nodes.routeStartBtn.textContent,label);assert.equal(a.nodes.routeDetailsToggle['aria-expanded'],'false');assert.match(a.nodes.routeInfoCarbon.textContent,/幾克/);await a.fire('routeInfoClose');assert.equal(a.nodes.routeInfoDialog.open,false);});

test('navigation shares the location failure reason instead of claiming poor signal after denial',async()=>{const a=ui();a.root.TurnGuidance=require('../JS/turnGuidance.js');let status={state:'blocked',title:'定位未獲允許 · 語音預警暫停'};a.root.getLocationStatus=()=>status;a.root.NavigationServices.routeOrigin=()=>start;a.root.RideCapture={requestStart:async()=>true,finish(){},cancelStart(){}};a.root.startNavigation(end.lat,end.lng);await a.fire('routeGpsBtn');a.pending[0].resolve({...routeResult,candidates:[{...routeResult.candidates[0],directionsAvailable:true,steps:[{shapeIndex:0,type:'depart',modifier:'',road:'測試道路',distance:2000,duration:180},{shapeIndex:1,type:'arrive',modifier:'',road:'',distance:0,duration:0}]}]});await flush();await a.fire('routeStartBtn');assert.match(a.nodes.turnInstruction.textContent,/定位未獲允許/);assert.ok(!a.nodes.turnInstruction.textContent.includes('訊號不穩'));status={state:'waiting',title:'定位誤差較大'};a.root.onNavigationLocationState(status);assert.match(a.nodes.turnInstruction.textContent,/定位誤差較大/);});
