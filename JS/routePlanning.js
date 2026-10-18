/* A bounded candidate search, never a claim of a globally safest road. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./routeRisk.js'):root.RouteRisk);if(typeof module==='object'&&module.exports)module.exports=api;else root.RoutePlanning=api;})(typeof window==='undefined'?globalThis:window,function(risk){
    function candidates(data,prefix) {
        if(!data||!Array.isArray(data.candidates)||!data.candidates.length||data.candidates.length>3)throw Error('路線資料不完整，請重試。');
        return data.candidates.map((r,i)=>{
            if(!r||!Number.isFinite(r.duration)||r.duration<=0||!Number.isFinite(r.distance)||r.distance<=0||!Array.isArray(r.coordinates)||r.coordinates.length<2||r.coordinates.length>20000||
                r.coordinates.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90))throw Error('路線資料不完整，請重試。');
            const steps=Array.isArray(r.steps)?r.steps:[];
            if(steps.length>1000||steps.some((s,j)=>!s||!Number.isInteger(s.shapeIndex)||s.shapeIndex<0||s.shapeIndex>=r.coordinates.length||j>0&&s.shapeIndex<steps[j-1].shapeIndex||typeof s.type!=='string'||s.type.length>40||typeof s.modifier!=='string'||s.modifier.length>30||typeof s.road!=='string'||s.road.length>200||/[\u0000-\u001f<>]/.test(s.road)||!Number.isFinite(s.distance)||s.distance<0||!Number.isFinite(s.duration)||s.duration<0))throw Error('路口指令不完整，請重試。');
            return {id:prefix+i,duration:r.duration,distance:r.distance,coordinates:r.coordinates,steps,directionsAvailable:r.directionsAvailable===true&&steps.length>=2&&steps[0].type==='depart'&&steps.at(-1).type==='arrive'};
        });
    }
    function wait(signal,ms=1100) {
        return new Promise((resolve,reject)=>{
            const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(Object.assign(Error('request_aborted'),{name:'AbortError'}));};
            const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
            if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
        });
    }
    async function plan({origin,destination,history,reports,signal,request,pause=wait}) {
        const source=risk.sources(history,reports),index=risk.buildIndex(source.points);
        if(source.quality.invalid||source.quality.unknown||source.quality.conflictingReports)throw Error('風險資料品質異常，請更新資料後重試。');
        const evaluate=items=>items.map(r=>({...r,...risk.indexedExposure(r.coordinates,index)}));
        const baseline=evaluate(candidates(await request(origin,destination,[],signal),'baseline-'));
        const fastest=risk.selectCandidates(baseline).fastest;
        const excluded=[...new Map(fastest.matched.filter(p=>p.kind==='A1'||p.kind==='report').map(p=>[p.coordinates.join(','),p.coordinates])).values()].slice(0,8);
        const warnings=[];let avoiding=[];
        if(excluded.length){
            await pause(signal);
            try{avoiding=evaluate(candidates(await request(origin,destination,excluded,signal),'avoid-'));}
            catch(error){if(error.name==='AbortError')throw error;warnings.push('避讓候選暫時無法取得，以下比較目前找到的路線。');}
        }
        if(signal?.aborted)throw Object.assign(Error('request_aborted'),{name:'AbortError'});
        const routes=risk.uniqueRoutes([...baseline,...avoiding]),selection=risk.selectCandidates(routes);
        const choices=new Map();
        for(const [preference,label] of [['fastest','最快'],['safe','安全優先'],['balanced','平衡']]){
            const route=selection[preference];if(!choices.has(route.id))choices.set(route.id,{route,roles:[]});choices.get(route.id).roles.push({preference,label});
        }
        return {routes,selection,choices:[...choices.values()],warnings,quality:source.quality,excludedCount:excluded.length,
            proximityM:risk.provisional.radiusM,legalNetworkVerified:false};
    }
    function deviation(position,route) {
        const c=position?.coords;
        if(!c||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||!Number.isFinite(c.accuracy)||c.accuracy<0||c.accuracy>50||!Number.isFinite(c.speed)||c.speed<1.38||!route)return null;
        const p=[c.longitude,c.latitude];let nearest=Infinity;
        for(let i=1;i<route.coordinates.length;i++)nearest=Math.min(nearest,risk.segmentDistanceM(p,route.coordinates[i-1],route.coordinates[i]));
        return nearest;
    }
    // Recount cached geometry after reports change; never request a provider route
    // or replace the route object currently used by turn guidance.
    function refresh(plan,history,reports){
        const source=risk.sources(history,reports);
        if(source.quality.invalid||source.quality.unknown||source.quality.conflictingReports)throw Error('通報資料尚未完整，暫不更新比較。');
        const index=risk.buildIndex(source.points);
        for(const route of plan.routes)Object.assign(route,risk.indexedExposure(route.coordinates,index));
        const selection=risk.selectCandidates(plan.routes),choices=new Map();
        for(const [preference,label]of [['fastest','最快'],['safe','安全優先'],['balanced','平衡']]){
            const route=selection[preference];if(!choices.has(route.id))choices.set(route.id,{route,roles:[]});choices.get(route.id).roles.push({preference,label});
        }
        Object.assign(plan,{selection,choices:[...choices.values()],quality:source.quality});return plan;
    }
    return {plan,candidates,deviation,refresh};
});
