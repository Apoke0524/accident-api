// Provider URL is server configuration, never accepted from the request.
export interface RoutingEnv { ROUTING_URL?:string; ROUTING_CLIENT_ID?:string }
export class RoutingError extends Error {
    constructor(public status:number,public code:string){super(code);}
}
export interface RouteStep {type:string;modifier:string;road:string;location:number[];shapeIndex:number;distance:number;duration:number;exit:number|null;bearing:number|null}
function routeSteps(route:{legs?:unknown},coordinates:number[][]):RouteStep[]{
 if(route.legs===undefined)return [];
 if(!Array.isArray(route.legs)||route.legs.length!==1)throw new RoutingError(503,'invalid_route_response');
 const steps=(route.legs[0] as {steps?:unknown})?.steps;
 if(!Array.isArray(steps)||!steps.length||steps.length>1000)throw new RoutingError(503,'invalid_route_response');
 let previous=0;
 return steps.map((value:unknown)=>{
  const s=value as {name?:unknown;distance:number;duration:number;maneuver:{type:string;modifier?:string;location:number[];exit?:number;bearing_after?:number};intersections?:{geometry_index?:number}[]},m=s?.maneuver;
  if(!m||typeof m.type!=='string'||m.type.length>40||m.modifier!==undefined&&(typeof m.modifier!=='string'||m.modifier.length>30)||typeof s.name!=='string'||s.name.length>200||/[\x00-\x1f<>]/.test(s.name)||!Number.isFinite(s.distance)||s.distance<0||!Number.isFinite(s.duration)||s.duration<0||!Array.isArray(m.location)||m.location.length!==2||!m.location.every(Number.isFinite))throw new RoutingError(503,'invalid_route_response');
  let index=s.intersections?.[0]?.geometry_index;
  if(index===undefined){let nearest=Infinity;for(let i=previous;i<coordinates.length;i++){const d=Math.hypot((coordinates[i][0]-m.location[0])*Math.cos(m.location[1]*Math.PI/180),coordinates[i][1]-m.location[1]);if(d<nearest){nearest=d;index=i;}}}
  if(!Number.isInteger(index)||index!<previous||index!>=coordinates.length||Math.hypot(coordinates[index!][0]-m.location[0],coordinates[index!][1]-m.location[1])>.001||m.exit!==undefined&&(!Number.isInteger(m.exit)||m.exit<1||m.exit>30)||m.bearing_after!==undefined&&(!Number.isFinite(m.bearing_after)||m.bearing_after<0||m.bearing_after>=360))throw new RoutingError(503,'invalid_route_response');
  previous=index!;
  return {type:m.type,modifier:m.modifier||'',road:s.name,location:m.location,shapeIndex:index!,distance:s.distance,duration:s.duration,exit:m.exit??null,bearing:m.bearing_after??null};
 });
}
const region=(p:unknown):'KHH'|'TPE'|null=>{
    if(!p||typeof p!=='object'||Array.isArray(p))return null;
    const {lat,lng}=p as {lat:number;lng:number};
    if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
    if(lat>=24.95&&lat<=25.25&&lng>=121.45&&lng<=121.68)return 'TPE';
    return lat>=22.45&&lat<=23.5&&lng>=120.15&&lng<=121.05?'KHH':null;
};
export function routeInput(value:unknown) {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new RoutingError(400,'invalid_route_request');
    const body=value as Record<string,unknown>;
    const city=region(body.origin);
    if(!city||region(body.destination)!==city)throw new RoutingError(400,'outside_route_coverage');
    const origin=body.origin as {lat:number;lng:number},destination=body.destination as {lat:number;lng:number};
    if(Math.hypot(origin.lat-destination.lat,origin.lng-destination.lng)<0.00001)throw new RoutingError(400,'same_route_endpoints');
    const excluded=body.excluded??[];
    if(!Array.isArray(excluded)||excluded.length>8||excluded.some(p=>!Array.isArray(p)||p.length!==2||region({lng:p[0],lat:p[1]})!==city))throw new RoutingError(400,'invalid_route_exclusions');
    return {origin,destination,excluded:excluded as number[][]};
}
export function providerURL(env:RoutingEnv) {
    if(!env.ROUTING_URL)throw new RoutingError(503,'routing_not_configured');
    let url:URL;
    try{url=new URL(env.ROUTING_URL);}catch{throw new RoutingError(503,'routing_not_configured');}
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw new RoutingError(503,'routing_not_configured');
    return url;
}
export async function routeCandidates(body:ReturnType<typeof routeInput>,env:RoutingEnv,send:typeof fetch=fetch,signal?:AbortSignal) {
    const url=providerURL(env);
    const payload={locations:[body.origin,body.destination].map(p=>({lat:p.lat,lon:p.lng})),
        costing:'motor_scooter',costing_options:{motor_scooter:{top_speed:80,use_highways:0}},
        units:'kilometers',format:'osrm',shape_format:'geojson',directions_type:'instructions',alternates:2,
        ...(body.excluded.length?{exclude_locations:body.excluded.map(([lon,lat])=>({lon,lat}))}:{})};
    let response:Response;
    try{response=await send(url,{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':env.ROUTING_CLIENT_ID||'accident-api-v2-pilot'},
        body:JSON.stringify(payload),redirect:'manual',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(14000)]):AbortSignal.timeout(14000)});}
    catch{throw new RoutingError(503,'routing_unavailable');}
    if(!response.ok)throw new RoutingError(503,'routing_unavailable');
    // Bound the streamed response before parsing; don't trust Content-Length.
    const reader=response.body?.getReader();if(!reader)throw new RoutingError(503,'invalid_route_response');
    const chunks:Uint8Array[]=[];let size=0;
    try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;
        if(size>2*1024*1024){await reader.cancel();throw new RoutingError(503,'invalid_route_response');}chunks.push(part.value);}}
    catch{throw new RoutingError(503,'invalid_route_response');}finally{reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let data:{code?:string;routes?:{distance:number;duration:number;geometry:{coordinates:number[][]};legs?:unknown}[]};
    try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new RoutingError(503,'invalid_route_response');}
    if(!data||typeof data!=='object'||Array.isArray(data))throw new RoutingError(503,'invalid_route_response');
    if(['NoRoute','NoSegment'].includes(data.code||''))throw new RoutingError(422,'no_route');
    if(data.code!=='Ok'||!Array.isArray(data.routes)||!data.routes.length||data.routes.length>3)throw new RoutingError(503,'invalid_route_response');
    const candidates=data.routes.map((r,i)=>{
        const coordinates=r?.geometry?.coordinates;
        if(!Number.isFinite(r?.distance)||r.distance<=0||!Number.isFinite(r.duration)||r.duration<=0||
            !Array.isArray(coordinates)||coordinates.length<2||coordinates.length>20000||
            coordinates.some(p=>!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[0]<119||p[0]>123||p[1]<21||p[1]>26))
            throw new RoutingError(503,'invalid_route_response');
        const steps=routeSteps(r,coordinates);
        return {id:(body.excluded.length?'avoid-':'baseline-')+i,distance:r.distance,duration:r.duration,coordinates,steps,directionsAvailable:steps.length>=2&&steps[0].type==='depart'&&steps.at(-1)!.type==='arrive'};
    });
    const near=(p:number[],target:{lat:number;lng:number})=>Math.hypot((p[0]-target.lng)*111320*Math.cos(target.lat*Math.PI/180),(p[1]-target.lat)*111320)<=500;
    if(candidates.some(route=>!near(route.coordinates[0],body.origin)||!near(route.coordinates.at(-1)!,body.destination)))throw new RoutingError(503,'invalid_route_response');
    return {candidates,provider:'Valhalla',costing:'motor_scooter',legalNetworkVerified:false};
}
// Small, bounded isolate-local abuse guard; no cross-region quota guarantee.
export function createRoutingLimiter(now=Date.now) {
    const users=new Map<string,{at:number;count:number}>();
    return (id:string)=>{
        const time=now(),old=users.get(id),entry=!old||time-old.at>=60000?{at:time,count:0}:old;
        if(entry.count>=4)throw new RoutingError(429,'routing_rate_limited');
        if(!old&&users.size>=500)users.delete(users.keys().next().value!);
        entry.count++;users.set(id,entry);
    };
}
