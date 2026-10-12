const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){
 const nodes={mapState:{},basicMapBtn:{addEventListener(_,fn){this.click=fn;}},'map-legend':{}};
 const active=new Set(),vectors=[],timers=new Map();let next=0;
 const context={document:{getElementById:id=>nodes[id]},matchMedia:()=>({matches:false}),maplibregl:{},
  clearTimeout:id=>timers.delete(id),setTimeout:fn=>{timers.set(++next,fn);return next;},
  L:{tileLayer:()=>({addTo(){active.add(this);return this;}})},createNavigationVectorLayer:()=>{
   const handlers={},paint={},layout={};
   const gl={on:(event,fn)=>handlers[event]=fn,isStyleLoaded:()=>false,getStyle:()=>({layers:[{id:'landcover_grass',type:'fill'},{id:'water',type:'fill'},{id:'road_motorway',type:'line'},{id:'place',type:'symbol',layout:{'text-field':['get','name']}}]}),setPaintProperty:(id,key,value)=>paint[id]=value,setLayoutProperty:(id,key,value)=>layout[id]=value};
   const layer={addTo(){active.add(this);return this;},getMaplibreMap:()=>gl,handlers,paint,layout};vectors.push(layer);return layer;
  }
 };context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/mapTheme.js','utf8'),context);
 context.installBasemap({removeLayer:layer=>active.delete(layer)});
 return {context,nodes,active,vectors,timers};
}
test('basic and vector maps switch both ways without reusing disposed GL context',()=>{
 const app=setup();app.vectors[0].handlers.load();assert.equal(app.nodes.mapState.textContent,'新版彩色底圖');
 for(let i=0;i<3;i++){app.nodes.basicMapBtn.click();assert.equal(app.nodes.basicMapBtn.textContent,'切換新版底圖');assert.equal(app.active.size,1);
  app.nodes.basicMapBtn.click();app.vectors.at(-1).handlers.load();assert.equal(app.active.size,1);assert.equal(app.nodes.mapState.textContent,'新版彩色底圖');}
 assert.equal(app.vectors.length,4);
});
test('late callbacks from a removed map cannot override the selected map',()=>{
 const app=setup(),old=app.vectors[0];app.nodes.basicMapBtn.click();old.handlers.load();old.handlers.error();assert.equal(app.nodes.mapState.textContent,'基本底圖');
 app.nodes.basicMapBtn.click();old.handlers.error();assert.equal(app.active.size,1);app.vectors[1].handlers.load();assert.equal(app.nodes.mapState.textContent,'新版彩色底圖');
});
test('a failed or timed out vector map falls back and allows retry',()=>{
 const app=setup();[...app.timers.values()][0]();assert.match(app.nodes.basicMapBtn.textContent,/重試/);
 app.nodes.basicMapBtn.click();app.vectors[1].handlers.error();assert.equal(app.active.size,1);
 app.nodes.basicMapBtn.click();app.vectors[2].handlers.load();assert.equal(app.nodes.mapState.textContent,'新版彩色底圖');assert.equal(app.timers.size,0);
});
test('land use and water receive distinct colors and local name preference',()=>{
 const app=setup();app.vectors[0].handlers.load();assert.equal(app.vectors[0].paint.landcover_grass,'#d9ebcf');assert.equal(app.vectors[0].paint.water,'#b4d8e7');assert.match(JSON.stringify(app.vectors[0].layout.place),/name:zh/);
});
