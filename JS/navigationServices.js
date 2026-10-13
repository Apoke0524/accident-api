/* Submit searches deliberately; provider credentials and quota stay on the backend. */
(function(root) {
    const pointValid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
    const normalize=value=>String(value||'').normalize('NFKC').replace(/台/g,'臺').replace(/\s+/g,'').toLowerCase();
    const searchCache=new Map();let providerConfig;
    async function searchProvider(signal) {
        if(providerConfig)return providerConfig;
        const base=root.API_BASE_URL||location.origin;
        const response=await fetch(base+'/api/places/config',{signal,credentials:'same-origin'});
        if(response.status===404)return {provider:'photon',enabled:true};
        if(!response.ok)throw Error('搜尋設定暫時無法讀取，請稍後重試。');
        const config=await response.json();
        if(!['tomtom','photon'].includes(config?.provider)||typeof config.enabled!=='boolean')throw Error('搜尋設定異常，請稍後重試。');
        if(config.enabled)providerConfig=config;return config;
    }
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
        const config=await searchProvider(signal);
        if(!config.enabled)throw Error('TomTom 搜尋尚未設定，請稍後再試。');
        const preferredCity=/[臺台]北/.test(query)?'TPE':/高雄/.test(query)?'KHH':root.historyMetadata?.city||root.historyCityForPoint?.(typeof map!=='undefined'?map.getCenter():null)||'KHH';
        const cacheKey=config.provider+':'+preferredCity+':'+query;
        const cached=config.provider==='photon'&&searchCache.get(cacheKey);if(cached&&Date.now()-cached.at<300000)return cached.items;
        if(config.provider==='tomtom') {
            const base=root.API_BASE_URL||location.origin;
            let response;
            try{response=await fetch(base+'/api/places/search',{method:'POST',signal,credentials:'same-origin',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,city:preferredCity})});}
            catch(error){if(error.name==='AbortError')throw error;throw Error('搜尋服務暫時無法連線，請稍後重試。');}
            let data;try{data=await response.json();}catch{throw Error('搜尋服務回應異常，請重試。');}
            const errors={places_not_configured:'TomTom 搜尋尚未設定。',places_authorization_required:'TomTom 金鑰尚未取得搜尋權限，請檢查設定。',places_quota_exceeded:'搜尋額度已用完，請稍後再試。',places_rate_limited:'搜尋次數較多，請稍候一分鐘再試。',sign_in_required:'請先登入，再搜尋地點。'};
            if(!response.ok){
                if(data?.error==='places_no_results')return [];
                if(data?.error==='places_timeout')throw Error('搜尋等候逾時，請重試或補上行政區。');
                if(data?.error==='invalid_places_response')throw Error('搜尋回應異常，請重新搜尋；若仍無結果，試試完整名稱或地址。');
                // Log only a bounded service code; never the query, response body or credentials.
                const code=['database_unavailable','invalid_places_response','places_attribution_unavailable','places_unavailable','places_timeout','places_network_error',...Object.keys(errors)].includes(data?.error)||/^places_upstream_[45][0-9]{2}$/.test(data?.error)?data.error:'unknown';
                console.warn('Places service failure',response.status,code);
                throw Error(errors[data?.error]||'搜尋服務暫時無法使用，請稍後重試。');
            }
            if(data?.provider!=='tomtom'||!Array.isArray(data.items)||data.items.length>100)throw Error('搜尋服務回應異常，請重試。');
            const items=[],seen=new Set();
            for(const item of data.items) {
                if(!pointValid(item)||typeof item.name!=='string'||!item.name.trim()||typeof item.address!=='string')throw Error('搜尋服務回應異常，請重試。');
                const key=normalize(item.name)+':'+item.lat.toFixed(5)+':'+item.lng.toFixed(5);
                if(seen.has(key))continue;seen.add(key);items.push({...item,provider:'tomtom'});
            }
            const city=address=>(address.match(/^.*?[縣市]/)||[])[0]||'';
            const explicitCity=items.map(item=>city(item.address)).find(value=>value&&normalize(query).includes(normalize(value.replace(/[縣市]$/,''))));
            const preferred=explicitCity||(preferredCity==='TPE'?'臺北市':'高雄市');
            if(!items.some(item=>item.precision==='address'||item.precision==='street'))items.sort((a,b)=>Number(city(b.address)===preferred)-Number(city(a.address)===preferred));
            // Do not retain provider results after this view: upstream caching terms are restrictive.
            return items;
        }
        // Photon tokenizes Chinese names well, but a joined city/district/address
        // can otherwise produce no matches. Split only a leading address prefix.
        const terms=query.replace(/^(.{2,3}[縣市])(?:(.{1,4}?[區鄉鎮市]))?(.+)$/,'$1 $2 $3').replace(/\s+/g,' ').trim();
        const matchTerm=normalize(terms.split(' ').at(-1));
        const params=new URLSearchParams({q:terms,limit:'20',countrycode:'TW',lon:preferredCity==='TPE'?'121.5654':'120.2855',lat:preferredCity==='TPE'?'25.0330':'22.7333',zoom:'10'});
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
            items.push({...point,name,address,provider:'photon',score:(normalize(name).includes(matchTerm)?2:0)+(normalize(p.city||p.county).includes(preferredCity==='TPE'?'臺北':'高雄')?1:0)});
        }
        items.sort((a,b)=>b.score-a.score);
        if(searchCache.size>=30)searchCache.delete(searchCache.keys().next().value);
        searchCache.set(cacheKey,{at:Date.now(),items});return items;
    }
    function routeOrigin(position,time,now=Date.now()) {
        const coords=position?.coords,point={lat:coords?.latitude,lng:coords?.longitude};
        // A route snapshot only. Live hazard alerts keep their stricter 3s limit.
        return pointValid(point)&&Number.isFinite(coords.accuracy)&&coords.accuracy<=50&&coords.accuracy>=0&&time>0&&now>=time&&now-time<=30000?point:null;
    }
    async function routeCandidates(origin,destination,excluded=[],signal) {
        if(!pointValid(origin)||!pointValid(destination))throw new Error('起點或目的地無效，請重新選點。');
        if(Math.abs(origin.lat-destination.lat)<0.00001&&Math.abs(origin.lng-destination.lng)<0.00001)throw new Error('起點與目的地相同，請另選起點。');
        const base=root.API_BASE_URL||location.origin;
        let response;
        try{response=await fetch(base+'/api/routes/candidates',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',referrerPolicy:'no-referrer',signal,body:JSON.stringify({origin:{lat:origin.lat,lng:origin.lng},destination:{lat:destination.lat,lng:destination.lng},excluded})});}
        catch(error){if(error.name==='AbortError')throw error;throw Error('路線服務暫時無法連線，請稍後重試。');}
        let data;try{data=await response.json();}catch{throw Error('路線資料無法讀取，請重試。');}
        const failures={routing_not_configured:'機車路由尚未啟用，請使用 Google Maps 或稍後再試。',routing_rate_limited:'規劃次數較多，請稍候一分鐘再試。',sign_in_required:'請先登入，再規劃路線。',outside_route_coverage:'請將起終點設在同一個支援城市，目前支援高雄市與臺北市。',no_route:'找不到可連通道路，請將起終點移到道路附近。'};
        if(!response.ok)throw Error(failures[data?.error]||'路線服務暫時無法使用，請稍後重試。');
        return data;
    }
    async function route(origin,destination,signal) {
        const data=await routeCandidates(origin,destination,[],signal),candidate=root.RoutePlanning.candidates(data,'route-')[0];
        return {...candidate,points:candidate.coordinates.map(([lng,lat])=>[lat,lng])};
    }
    function googleDirections(destination,origin) {
        if(!pointValid(destination))return '';
        const params=new URLSearchParams({api:'1',destination:destination.lat+','+destination.lng,travelmode:'two-wheeler',avoid:'highways',dir_action:'navigate'});
        if(pointValid(origin))params.set('origin',origin.lat+','+origin.lng);
        return 'https://www.google.com/maps/dir/?'+params;
    }
    root.NavigationServices={search,route,routeCandidates,routeOrigin,pointValid,googleDirections};
})(window);
