(function(root){
    function create(){
        let heading=null,band=null,candidate=null,since=0,lastFix=0;
        const zooms=[18,17,16,15];
        function invalidate(){candidate=null;lastFix=0;}
        function update(coords,now){
            const accurate=Number.isFinite(coords?.accuracy)&&coords.accuracy>=0&&coords.accuracy<=50;
            const point=Number.isFinite(coords?.latitude)&&Math.abs(coords.latitude)<=90&&Number.isFinite(coords?.longitude)&&Math.abs(coords.longitude)<=180;
            if(!accurate||!point){invalidate();return {usable:false,mode:'dot',heading,zoom:null};}
            const speed=Number.isFinite(coords.speed)&&coords.speed>=0?coords.speed*3.6:null;
            const moving=speed!==null&&speed>5;
            const bearing=Number.isFinite(coords.heading)&&coords.heading>=0&&coords.heading<360;
            if(moving&&bearing)heading=coords.heading;
            const mode=moving&&bearing?'arrow':'dot';
            if(speed===null){invalidate();return {usable:true,mode,heading,zoom:null};}
            // Separate enter/exit thresholds prevent oscillation near cruising speed.
            let next=band===null?(speed<5?0:speed<25?1:speed<45?2:3):band;
            if(band===0&&speed>=8)next=speed>=45?3:speed>=25?2:1;
            if(band===1)next=speed<5?0:speed>=45?3:speed>=25?2:1;
            if(band===2)next=speed<5?0:speed<20?1:speed>=45?3:2;
            if(band===3)next=speed<5?0:speed<20?1:speed<38?2:3;
            if(!lastFix||now-lastFix>3000)candidate=null;
            if(band===null)band=next;
            else if(next===band)candidate=null;
            else if(candidate!==next){candidate=next;since=now;}
            else if(now-since>=3000){band=next;candidate=null;}
            lastFix=now;
            return {usable:true,mode,heading,zoom:zooms[band]};
        }
        return {update,invalidate,reset(){heading=null;band=null;invalidate();}};
    }
    root.RidingCamera={create};
    if(typeof module==='object')module.exports=root.RidingCamera;
})(typeof window==='undefined'?globalThis:window);
