(function(root) {
    const radius=50;
    const thresholds=Object.freeze({a1:1,a2:3});
    const isPriority=area=>area.a1>=thresholds.a1||area.a2>=thresholds.a2;
    const inPilotBounds=row=>Number(row.lat)>=22.45&&Number(row.lat)<=23.5&&Number(row.lng)>=120.15&&Number(row.lng)<=121.05;
    function group(records) {
        const groups=[], grid=new Map();
        const points=records.map(row=>({lat:Number(row.lat),lng:Number(row.lng),row}))
            .filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&inPilotBounds(p))
            .sort((a,b)=>a.lat-b.lat || a.lng-b.lng || String(a.row.site).localeCompare(String(b.row.site)) || String(a.row.type).localeCompare(String(b.row.type)));
        // Fixed projection for the Kaohsiung pilot. Every member is within 50m of its anchor.
        for(const p of points) {
            const x=p.lng*102700,y=p.lat*111320,gx=Math.floor(x/radius),gy=Math.floor(y/radius);
            let match=null,best=radius*radius;
            for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const candidate of grid.get(`${gx+dx},${gy+dy}`)||[]) {
                const squared=(x-candidate.x)**2+(y-candidate.y)**2;
                if(squared<=best){best=squared;match=candidate;}
            }
            if(!match) {
                match={id:`area-${p.lat.toFixed(6)}-${p.lng.toFixed(6)}`,lat:p.lat,lng:p.lng,x,y,count:0,a1:0,a2:0,unknown:0,site:String(p.row.site||'位置未提供')};
                groups.push(match);
                const key=`${gx},${gy}`;
                if(!grid.has(key))grid.set(key,[]);
                grid.get(key).push(match);
            }
            match.count++;
            if(p.row.type==='A1')match.a1++;else if(p.row.type==='A2')match.a2++;else match.unknown++;
        }
        return groups.map(({x,y,...area})=>({...area,eligible:isPriority(area),type:'historical_records'}));
    }
    const api={group,radius,thresholds,isPriority,inPilotBounds};
    root.HistoryAreas=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='object'?window:globalThis);
