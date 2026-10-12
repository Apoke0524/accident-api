// Search credentials stay in server secrets. This adapter never accepts a provider URL or GPS.
export interface PlacesEnv { PLACES_PROVIDER?:string; TOMTOM_API_KEY?:string }
export class PlacesError extends Error { constructor(public status:number,public code:string){super(code);} }
async function readBounded(response:Response,max:number){
    const reader=response.body?.getReader();if(!reader)throw Error('body');
    const chunks:Uint8Array[]=[];let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('size');}chunks.push(value);}}
    finally{reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return new TextDecoder().decode(bytes);
}
export function placesConfig(env:PlacesEnv){return env.PLACES_PROVIDER==='tomtom'?{provider:'tomtom',enabled:Boolean(env.TOMTOM_API_KEY)}:{provider:'photon',enabled:true};}
export function placesInput(value:unknown){
    if(!value||typeof value!=='object'||Array.isArray(value))throw new PlacesError(400,'invalid_search_request');
    const body=value as Record<string,unknown>;
    if(typeof body.query!=='string'||!body.query.trim()||body.query.trim().length>120||/[\u0000-\u001f]/.test(body.query))throw new PlacesError(400,'invalid_search_request');
    if(body.city!==undefined&&!['KHH','TPE'].includes(body.city as string))throw new PlacesError(400,'invalid_search_request');
    return {query:body.query.trim(),city:body.city as 'KHH'|'TPE'|undefined};
}
export async function searchPlaces(input:ReturnType<typeof placesInput>,env:PlacesEnv,send:typeof fetch=fetch,signal?:AbortSignal){
    if(env.PLACES_PROVIDER!=='tomtom'||!env.TOMTOM_API_KEY)throw new PlacesError(503,'places_not_configured');
    // A fixed public city centre biases brand searches; the user's precise location is never sent.
    const payload={query:input.query,maxResults:20,filters:{countryCodesIso2:['TW'],types:['poi','address','street','intersection']},preferences:{geometry:{type:'point',coordinates:input.city==='TPE'?[121.5654,25.0330]:[120.3014,22.6273]}}};
    let response:Response;
    try{response=await send('https://api.tomtom.com/maps/orbis/places/discover',{method:'POST',redirect:'manual',
        headers:{'TomTom-Api-Key':env.TOMTOM_API_KEY,'TomTom-Api-Version':'3','Attributes':'results(id,type,title,subtitles,position(type,coordinates),address(countryCodeIso2,municipality,municipalitySubdivision,street,houseNumber))','Content-Type':'application/json','Accept-Language':'zh-TW,zh;q=0.9'},
        body:JSON.stringify(payload),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});}
    catch(error){
        const timeout=error instanceof Error&&['TimeoutError','AbortError'].includes(error.name);
        throw new PlacesError(503,timeout?'places_timeout':'places_network_error');
    }
    if(!response.ok)throw new PlacesError(response.status===429?429:503,response.status===429?'places_quota_exceeded':response.status===401||response.status===403?'places_authorization_required':'places_upstream_'+response.status);
    // Generate the required attribution via TomTom's Copyright API; the key stays in headers.
    let attribution:string;
    try{const copyright=await send('https://api.tomtom.com/maps/orbis/copyrights/caption',{redirect:'manual',headers:{'TomTom-Api-Key':env.TOMTOM_API_KEY,'TomTom-Api-Version':'2','Accept':'application/json'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(4000)]):AbortSignal.timeout(4000)});
        if(!copyright.ok){await copyright.body?.cancel();throw Error('copyright');}const text=await readBounded(copyright,2048);
        const value=JSON.parse(text).copyrightsCaption;if(typeof value!=='string'||!value.includes('TomTom')||value.length>200)throw Error('copyright');attribution=value;}
    catch{await response.body?.cancel();throw new PlacesError(503,'places_attribution_unavailable');}
    let data:any;try{data=JSON.parse(await readBounded(response,1024*1024));}catch{throw new PlacesError(503,'invalid_places_response');}
    if(!data||!Array.isArray(data.results)||data.results.length>100)throw new PlacesError(503,'invalid_places_response');
    const items=[],seen=new Set<string>();
    for(const result of data.results){
        const coords=result?.position?.coordinates,address=result?.address;
        if(!['poi','address','street','intersection'].includes(result?.type)||address?.countryCodeIso2!=='TW')continue;
        if(typeof result.title!=='string'||!result.title.trim()||result.title.length>300||!Array.isArray(coords)||coords.length!==2||coords.some(p=>!Number.isFinite(p))||coords[0]<119||coords[0]>123||coords[1]<21||coords[1]>26)throw new PlacesError(503,'invalid_places_response');
        const parts=[address.municipality,address.municipalitySubdivision,address.street,address.houseNumber].filter(p=>typeof p==='string'&&p.length<=150);
        const subtitles=Array.isArray(result.subtitles)?result.subtitles.filter((p:unknown)=>typeof p==='string'&&p.length<=200).slice(0,4):[];
        const text=parts.join('')||subtitles.join(' · '),key=typeof result.id==='string'?result.id:result.title+':'+coords.join(',');
        if(seen.has(key))continue;seen.add(key);
        items.push({name:result.title.trim(),address:text,lat:coords[1],lng:coords[0],kind:result.type,provider:'tomtom',attribution});
    }
    return {provider:'tomtom',items};
}
export function createPlacesLimiter(now=Date.now){
    const users=new Map<string,{at:number;count:number}>();
    return (id:string)=>{const time=now(),previous=users.get(id),entry=!previous||time-previous.at>=60000?{at:time,count:0}:previous;
        if(entry.count>=10)throw new PlacesError(429,'places_rate_limited');
        if(!previous&&users.size>=500)users.delete(users.keys().next().value!);entry.count++;users.set(id,entry);};
}
