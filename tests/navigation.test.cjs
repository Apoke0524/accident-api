const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=file=>fs.readFileSync(__dirname+'/../JS/'+file,'utf8');
const reply=data=>({ok:true,json:async()=>data});
const feature=(name,coords=[120.28,22.73],props={})=>({properties:{name,countrycode:'TW',city:'高雄市',...props},geometry:{coordinates:coords}});
function services(fetch) {const root={};vm.runInNewContext(source('navigationServices.js'),{window:root,fetch,URLSearchParams,Date});return root.NavigationServices;}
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
test('joined Taiwan city/district addresses are tokenized and matching roads precede districts',async()=>{
 let url;const api=services(async u=>{url=u;return reply({features:[feature('楠梓區'),feature('德民路')]});});
 const results=await api.search('高雄市楠梓區德民路');
 assert.equal(new URL(url).searchParams.get('q'),'高雄市 楠梓區 德民路');assert.equal(results[0].name,'德民路');
});
test('routing uses longitude first and converts GeoJSON without drawing false routes on errors',async()=>{
 let url;const api=services(async u=>{url=u;return reply({code:'Ok',routes:[{distance:2000,duration:180,geometry:{coordinates:[[120.3,22.73],[120.28,22.74]]}}]});});
 const result=await api.route(start,end);assert.match(url,/120\.3,22\.73;120\.28,22\.74/);assert.deepEqual(Array.from(result.points[0]),[22.73,120.3]);
 for(const data of [{code:'NoRoute'},{code:'NoSegment'},{code:'Ok',routes:[{distance:1,duration:2,geometry:{coordinates:[[NaN,22],[120,22]]}}]}])await assert.rejects(services(async()=>reply(data)).route(start,end),/道路|資料/);
 await assert.rejects(api.route(start,start),/相同/);
 await assert.rejects(services(async()=>({ok:false})).route(start,end),/無法使用/);
 const external=new URL(api.googleDirections(end));assert.equal(external.searchParams.get('travelmode'),'two-wheeler');assert.equal(external.searchParams.has('origin'),false);
});
function ui() {
 const nodes={},events={},lines=[],pending=[],controls=[];
 const node=()=>({dataset:{},children:[],hidden:true,setAttribute(key,value){this[key]=value;},addEventListener(key,fn){this[key]=fn;},append(...children){this.children.push(...children);},replaceChildren(){this.children=[];},focus(){},close(){},classList:{add(){},remove(){}}});
 for(const id of ['routePanel','routeMessage','routeDestination','googleDirections','routeGpsBtn','routePickBtn','routeCloseBtn','placeSearch','placeQuery','searchResults','followLocationBtn','status'])nodes[id]=node();
 const root={NavigationServices:{pointValid:()=>true,routeOrigin:()=>null,googleDirections:()=>'',route:(_,__,signal)=>new Promise((resolve,reject)=>pending.push({resolve,reject,signal})),search:()=>new Promise(resolve=>pending.push({resolve}))}};
 const layer=()=>{const l={remove(){this.removed=true;},addTo(){return this;},getBounds(){return[];},bindTooltip(){return this;}};return l;};
 const context={window:root,document:{getElementById:id=>nodes[id],createElement:node},map:{on(key,fn){events[key]=fn;},getContainer:()=>node(),closePopup(){},setView(){},fitBounds(){}},
 L:{DomUtil:{create(tag,_,parent){const n=node();n.tag=tag;controls.push(n);parent?.append(n);return n;}},DomEvent:{disableClickPropagation(){},on(n,event,fn){n[event]=fn;}},Control:{extend:config=>class{addTo(){config.onAdd();}}},control:{zoom:()=>({addTo(){}})},polyline(){const l=layer();lines.push(l);return l;},circleMarker:layer},AbortController,setTimeout:()=>1,clearTimeout(){},Date};
 vm.runInNewContext(source('navigation.js'),context);
 const fire=async(id,event='click',extra={})=>nodes[id][event]({preventDefault(){},...extra});
 return {root,nodes,pending,lines,events,controls,fire};
}
const routeResult={points:[[22.73,120.3],[22.74,120.28]],distance:2000,duration:180};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('missing GPS offers map selection; cancelling or replacing a request cannot draw a late route',async()=>{
 const app=ui();app.root.startNavigation(end.lat,end.lng);await app.fire('routeGpsBtn');
 assert.equal(app.pending.length,0);assert.match(app.nodes.routeMessage.textContent,/地圖選起點/);
 await app.fire('routePickBtn');app.events.click({latlng:start});assert.equal(app.pending.length,1);
 app.root.stopNavigation();app.pending[0].resolve(routeResult);await flush();assert.equal(app.lines.length,0);assert.equal(app.pending[0].signal.aborted,true);
 app.root.startNavigation(end.lat,end.lng);await app.fire('routePickBtn');app.events.click({latlng:start});app.pending[1].resolve(routeResult);await flush();
 assert.equal(app.lines.length,1);assert.match(app.nodes.routeMessage.textContent,/2.0 公里/);
 await app.fire('routePickBtn');app.events.click({latlng:start});app.pending[2].reject(new Error('無法連線'));await flush();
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
