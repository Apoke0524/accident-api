// Provider URL is server configuration, never accepted from the request.
export interface RoutingEnv { ROUTING_URL?:string; ROUTING_CLIENT_ID?:string }
export class RoutingError extends Error {
    constructor(public status:number,public code:string){super(code);}
}
const inside=(p:unknown):p is {lat:number;lng:number}=>{
    if(!p||typeof p!=='object'||Array.isArray(p))return false;
    const {lat,lng}=p as {lat:number;lng:number};
    return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=22.45&&lat<=23.5&&lng>=120.15&&lng<=121.05;
};
export function routeInput(value:unknown) {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new RoutingError(400,'invalid_route_request');
    const body=value as Record<string,unknown>;
    if(!inside(body.origin)||!inside(body.destination))throw new RoutingError(400,'outside_route_coverage');
    if(Math.hypot(body.origin.lat-body.destination.lat,body.origin.lng-body.destination.lng)<0.00001)throw new RoutingError(400,'same_route_endpoints');
    const excluded=body.excluded??[];
    if(!Array.isArray(excluded)||excluded.length>8||excluded.some(p=>!Array.isArray(p)||p.length!==2||!inside({lng:p[0],lat:p[1]})))throw new RoutingError(400,'invalid_route_exclusions');
    return {origin:body.origin,destination:body.destination,excluded:excluded as number[][]};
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
        units:'kilometers',format:'osrm',shape_format:'geojson',alternates:2,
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
    let data:{code?:string;routes?:{distance:number;duration:number;geometry:{coordinates:number[][]}}[]};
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
        return {id:(body.excluded.length?'avoid-':'baseline-')+i,distance:r.distance,duration:r.duration,coordinates};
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
