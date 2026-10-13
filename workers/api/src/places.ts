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
export function isAddressQuery(query:string){
    const text=query.normalize('NFKC').replace(/\s+/g,'');
    // A road embedded in a shop name (e.g. 中山路分行) is still a POI query.
    const number='[0-9零〇一二三四五六七八九十百千兩]+(?:[-之][0-9零〇一二三四五六七八九十百千兩]+)?';
    return new RegExp('[路街道巷弄].*'+number+'號').test(text)||
        new RegExp('[縣市].*[區鄉鎮市村里].*'+number+'號').test(text)||
        new RegExp('[路街道](?:'+number+'段)?(?:'+number+'巷)?(?:'+number+'弄)?$').test(text);
}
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
    const addressSearch=isAddressQuery(input.query),query=input.query.normalize('NFKC').trim();
    const payload={query,maxResults:20,filters:{countryCodesIso2:['TW'],types:['poi','address','street','intersection']},preferences:{geometry:{type:'point',coordinates:input.city==='TPE'?[121.5654,25.0330]:[120.3014,22.6273]}}};
    const geocode=new URL('https://api.tomtom.com/maps/orbis/places/geocode');
    if(addressSearch){
        geocode.search=new URLSearchParams({query,maxResults:'20',countryCodesIso2:'TW',types:'address,street,intersection',geopoliticalView:'TW'}).toString();
        // Complete addresses carry their own geography; never bias them to the map's current city.
        const explicitCity=/(?:(?:臺北|新北|桃園|臺中|臺南|高雄|基隆|新竹|嘉義)市|(?:苗栗|彰化|南投|雲林|嘉義|屏東|宜蘭|花蓮|臺東|澎湖|金門|連江|新竹)縣)/.test(query.replace(/台/g,'臺'));
        if(!explicitCity)geocode.searchParams.set('position',input.city==='TPE'?'121.5654,25.0330':'120.3014,22.6273');
    }
    let response:Response;
    try{response=await send(addressSearch?geocode.href:'https://api.tomtom.com/maps/orbis/places/discover',{method:addressSearch?'GET':'POST',redirect:'manual',
        headers:{'TomTom-Api-Key':env.TOMTOM_API_KEY,'TomTom-Api-Version':addressSearch?'2':'3','Attributes':addressSearch?'results(id,type,title,position(type,coordinates),address(countryCodeIso2,countrySubdivision,municipality,municipalitySubdivision,street,houseNumber))':'results(id,type,title,subtitles,position(type,coordinates),address(countryCodeIso2,municipality,municipalitySubdivision,street,houseNumber))','Content-Type':'application/json','Accept-Language':'zh-TW,zh;q=0.9'},
        ...(addressSearch?{}:{body:JSON.stringify(payload)}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});}
    catch(error){
        const timeout=error instanceof Error&&['TimeoutError','AbortError'].includes(error.name);
        throw new PlacesError(503,timeout?'places_timeout':'places_network_error');
    }
    if(!response.ok)throw new PlacesError(response.status===429?429:503,response.status===429?'places_quota_exceeded':response.status===401||response.status===403?'places_authorization_required':'places_upstream_'+response.status);
    let data:any;try{data=JSON.parse(await readBounded(response,1024*1024));}catch{throw new PlacesError(503,'invalid_places_response');}
    // Accept a filtered empty object, but never mistake an error object for no matches.
    if(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===0)data={results:[]};
    if(!data||!Array.isArray(data.results)||data.results.length>100)throw new PlacesError(503,'invalid_places_response');
    if(!data.results.length)return {provider:'tomtom',items:[]};
    // Generate the required attribution via TomTom's Copyright API; the key stays in headers.
    let attribution:string;
    try{const copyright=await send('https://api.tomtom.com/maps/orbis/copyrights/caption',{redirect:'manual',headers:{'TomTom-Api-Key':env.TOMTOM_API_KEY,'TomTom-Api-Version':'2','Accept':'application/json'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(4000)]):AbortSignal.timeout(4000)});
        if(!copyright.ok){await copyright.body?.cancel();throw Error('copyright');}const text=await readBounded(copyright,2048);
        const value=JSON.parse(text).copyrightsCaption;if(typeof value!=='string'||!value.includes('TomTom')||value.length>200)throw Error('copyright');attribution=value;}
    catch{await response.body?.cancel();throw new PlacesError(503,'places_attribution_unavailable');}
    const items=[],seen=new Set<string>();
    for(const result of data.results){
        const coords=result?.position?.coordinates,address=result?.address;
        if(!['poi','address','street','intersection'].includes(result?.type)||address?.countryCodeIso2!=='TW')continue;
        if(typeof result.title!=='string'||!result.title.trim()||result.title.length>300||!Array.isArray(coords)||coords.length!==2||coords.some(p=>!Number.isFinite(p))||coords[0]<117||coords[0]>123||coords[1]<20||coords[1]>27)throw new PlacesError(503,'invalid_places_response');
        const parts=[address.municipality,address.municipalitySubdivision,address.street,address.houseNumber].filter(p=>typeof p==='string'&&p.length<=150);
        const subtitles=Array.isArray(result.subtitles)?result.subtitles.filter((p:unknown)=>typeof p==='string'&&p.length<=200).slice(0,4):[];
        const text=addressSearch?result.title.trim():parts.join('')||subtitles.join(' · '),key=typeof result.id==='string'?result.id:result.title+':'+coords.join(',');
        if(seen.has(key))continue;seen.add(key);
        const hasNumber=typeof address.houseNumber==='string'&&address.houseNumber.trim().length>0;
        items.push({name:result.title.trim(),address:text,lat:coords[1],lng:coords[0],kind:result.type,provider:'tomtom',attribution,...(addressSearch?{precision:result.type==='address'&&hasNumber?'address':'street'}:{})});
    }
    if(addressSearch)items.sort((a,b)=>Number(b.precision==='address')-Number(a.precision==='address'));
    return {provider:'tomtom',items};
}
export function createPlacesLimiter(now=Date.now){
    const users=new Map<string,{at:number;count:number}>();
    return (id:string)=>{const time=now(),previous=users.get(id),entry=!previous||time-previous.at>=60000?{at:time,count:0}:previous;
        if(entry.count>=10)throw new PlacesError(429,'places_rate_limited');
        if(!previous&&users.size>=500)users.delete(users.keys().next().value!);entry.count++;users.set(id,entry);};
}
