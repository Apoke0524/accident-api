/* Public OSM services: submit searches deliberately; never autocomplete or log GPS. */
(function(root) {
    const pointValid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
    const normalize=value=>String(value||'').normalize('NFKC').replace(/台/g,'臺').replace(/\s+/g,'').toLowerCase();
    const searchCache=new Map();
    async function request(url,options,failure) {
        let response;
        try {response=await fetch(url,options);}
        catch(error){if(error.name==='AbortError')throw error;throw new Error(failure);}
        if(!response.ok)throw new Error(failure);
        try {return await response.json();}
        catch{throw new Error('服務資料無法讀取，請稍後重試。');}
    }
    async function search(query,signal) {
        query=String(query||'').trim();
        if(!query||query.length>120)throw new Error('請輸入 1–120 字的地點或地址。');
        if(searchCache.has(query))return searchCache.get(query);
        // Photon tokenizes Chinese names well, but a joined city/district/address
        // can otherwise produce no matches. Split only a leading address prefix.
        const terms=query.replace(/^(.{2,3}[縣市])(?:(.{1,4}?[區鄉鎮市]))?(.+)$/,'$1 $2 $3').replace(/\s+/g,' ').trim();
        const matchTerm=normalize(terms.split(' ').at(-1));
        const params=new URLSearchParams({q:terms,limit:'8',countrycode:'TW',lon:'120.2855',lat:'22.7333'});
        const data=await request('https://photon.komoot.io/api/?'+params,{signal,credentials:'omit',referrerPolicy:'no-referrer',headers:{'Accept-Language':'zh-TW,zh;q=0.9'}},'搜尋服務暫時無法連線，請稍後重試。'),seen=new Set(),items=[];
        if(!Array.isArray(data?.features))throw new Error('搜尋服務回應異常，請重試。');
        for(const feature of data.features) {
            const p=feature.properties||{},coords=feature.geometry?.coordinates;
            const point={lat:coords?.[1],lng:coords?.[0]};
            if(!pointValid(point)||String(p.countrycode).toUpperCase()!=='TW')continue;
            const address=[p.city||p.county,p.district,p.street,p.housenumber].filter(Boolean).join('');
            const name=p.name||address;
            if(!name)continue;
            const key=normalize(name)+':'+(p.osm_key==='highway'?normalize(address):point.lat.toFixed(5)+':'+point.lng.toFixed(5));
            if(seen.has(key))continue;seen.add(key);
            items.push({...point,name,address,score:(normalize(name).includes(matchTerm)?2:0)+(String(p.city||p.county).includes('高雄')?1:0)});
        }
        items.sort((a,b)=>b.score-a.score);
        if(searchCache.size>=30)searchCache.delete(searchCache.keys().next().value);
        searchCache.set(query,items);return items;
    }
    function routeOrigin(position,time,now=Date.now()) {
        const coords=position?.coords,point={lat:coords?.latitude,lng:coords?.longitude};
        // A route snapshot only. Live hazard alerts keep their stricter 3s limit.
        return pointValid(point)&&Number.isFinite(coords.accuracy)&&coords.accuracy<=50&&coords.accuracy>=0&&time>0&&now>=time&&now-time<=30000?point:null;
    }
    async function route(origin,destination,signal) {
        if(!pointValid(origin)||!pointValid(destination))throw new Error('起點或目的地無效，請重新選點。');
        if(Math.abs(origin.lat-destination.lat)<0.00001&&Math.abs(origin.lng-destination.lng)<0.00001)throw new Error('起點與目的地相同，請另選起點。');
        const url='https://router.project-osrm.org/route/v1/driving/'+origin.lng+','+origin.lat+';'+destination.lng+','+destination.lat+'?overview=full&geometries=geojson';
        const data=await request(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'},'路線服務暫時無法使用，請重試或開啟 Google Maps。'),candidate=data?.routes?.[0];
        if(data?.code==='NoRoute'||data?.code==='NoSegment')throw new Error('找不到可連通道路，請把起點或目的地移到道路附近。');
        const points=candidate?.geometry?.coordinates;
        if(data?.code!=='Ok'||!Array.isArray(points)||points.length<2||points.some(p=>!Array.isArray(p)||!pointValid({lng:p[0],lat:p[1]}))||!Number.isFinite(candidate.distance)||candidate.distance<0||!Number.isFinite(candidate.duration)||candidate.duration<0)throw new Error('路線資料不完整，請重試。');
        return {points:points.map(([lng,lat])=>[lat,lng]),distance:candidate.distance,duration:candidate.duration};
    }
    function googleDirections(destination,origin) {
        if(!pointValid(destination))return '';
        const params=new URLSearchParams({api:'1',destination:destination.lat+','+destination.lng,travelmode:'two-wheeler',avoid:'highways',dir_action:'navigate'});
        if(pointValid(origin))params.set('origin',origin.lat+','+origin.lng);
        return 'https://www.google.com/maps/dir/?'+params;
    }
    root.NavigationServices={search,route,routeOrigin,pointValid,googleDirections};
})(window);
