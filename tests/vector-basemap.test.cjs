const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){
 const frames=new Map(),calls=[],container={};let next=0,bearing=90,zoom=17,size={x:390,y:760},center={lat:22.64,lng:120.3};
 const context={L:{Layer:{extend(def){function Layer(options){this.initialize(options);}Object.assign(Layer.prototype,def);return Layer;}},setOptions:(layer,options)=>layer.options=options,
  DomUtil:{create:(_,className,parent)=>({className,parent}),remove:node=>node.removed=true},Util:{requestAnimFrame:(fn,ctx)=>{frames.set(++next,()=>fn.call(ctx));return next;},cancelAnimFrame:id=>frames.delete(id)}},
  maplibregl:{Map:class{constructor(options){this.options=options;}resize(){calls.push('resize');}jumpTo(value){calls.push(value);}remove(){calls.push('remove');}}}};
 context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../JS/vectorBasemap.js','utf8'),context);
 const layer=context.createNavigationVectorLayer({style:'fixture'}),map={getContainer:()=>container,getCenter:()=>center,getZoom:()=>zoom,getBearing:()=>bearing,getSize:()=>size};layer.onAdd(map);
 return {layer,calls,frames,set(v){if(v.bearing!==undefined)bearing=v.bearing;if(v.zoom)zoom=v.zoom;if(v.size)size=v.size;if(v.center)center=v.center;},flush(){for(const [id,fn]of frames){frames.delete(id);fn();}}};
}
test('native vector camera aligns with rotated Leaflet scale, center and opposite bearing',()=>{
 const app=setup(),gl=app.layer.getMaplibreMap();assert.equal(gl.options.container.parent,app.layer._map.getContainer());assert.equal(gl.options.zoom,16);assert.equal(gl.options.bearing,-90);
 app.set({bearing:270,zoom:18,center:{lat:25.03,lng:121.56}});app.layer._schedule();app.flush();
 assert.equal(app.calls.at(-1).bearing,-270);assert.equal(app.calls.at(-1).zoom,17);assert.deepEqual(Array.from(app.calls.at(-1).center),[121.56,25.03]);
});
test('move and rotation coalesce; resize and disposal clean up the native map',()=>{
 const app=setup();app.layer._schedule();app.layer._schedule();assert.equal(app.frames.size,1);app.flush();assert.equal(app.calls.filter(v=>v==='resize').length,1);
 app.set({size:{x:800,y:600}});app.layer._schedule();app.flush();assert.equal(app.calls.filter(v=>v==='resize').length,2);
 const node=app.layer._container;app.layer._schedule();app.layer.onRemove();assert.equal(app.frames.size,0);assert.equal(node.removed,true);assert.equal(app.calls.at(-1),'remove');assert.equal(app.layer.getMaplibreMap(),null);
});
