(function(root){
    function create(){
        let heading=null,zoom=null,candidate=null,since=0,lastFix=0,routeRevision=null;
        function invalidate(){candidate=null;lastFix=0;}
        function update(coords,now,context){
            const accurate=Number.isFinite(coords?.accuracy)&&coords.accuracy>=0&&coords.accuracy<=50;
            const point=Number.isFinite(coords?.latitude)&&Math.abs(coords.latitude)<=90&&Number.isFinite(coords?.longitude)&&Math.abs(coords.longitude)<=180;
            if(!accurate||!point){invalidate();return {usable:false,mode:'dot',heading,zoom:null};}
            const speed=Number.isFinite(coords.speed)&&coords.speed>=0?coords.speed*3.6:null;
            const moving=speed!==null&&speed>5;
            const bearing=Number.isFinite(coords.heading)&&coords.heading>=0&&coords.heading<360;
            if(moving&&bearing)heading=coords.heading;
            const mode=moving&&bearing?'arrow':'dot';
            // Zoom is driven only by the current matched route, never by stopping or speed.
            if(!context?.active){zoom=null;routeRevision=null;invalidate();return {usable:true,mode,heading,zoom:null};}
            if(context.revision!==routeRevision){zoom=null;routeRevision=context.revision;invalidate();}
            if(!context.reliable||![17,18].includes(context.zoom)){invalidate();return {usable:true,mode,heading,zoom:null};}
            const next=context.zoom;
            if(!lastFix||now-lastFix>3000)candidate=null;
            if(zoom===null)zoom=next;
            else if(next===zoom)candidate=null;
            else if(candidate!==next){candidate=next;since=now;}
            else if(now-since>=(next===18?2000:6000)){zoom=next;candidate=null;}
            lastFix=now;
            return {usable:true,mode,heading,zoom};
        }
        return {update,invalidate,reset(){heading=null;zoom=null;routeRevision=null;invalidate();}};
    }
    root.RidingCamera={create};
    if(typeof module==='object')module.exports=root.RidingCamera;
})(typeof window==='undefined'?globalThis:window);
