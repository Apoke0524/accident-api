const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function setup() {
    let options, creations=0;
    const layers=new Set();
    const group={getLayers:()=>[...layers],removeLayers(ms){ms.forEach(m=>layers.delete(m));},addLayers(ms){ms.forEach(m=>layers.add(m));},removeLayer(m){layers.delete(m);}};
    const root={};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/mapMarkers.js'),'utf8'),{window:root,L:{divIcon:x=>x,markerClusterGroup(x){options=x;creations++;return group;}}});
    return {root,group,layers,options:()=>options,creations:()=>creations};
}
const history=n=>({options:{historyCount:n}}),report=id=>({options:{},reportId:id});
test('history filters and report reloads retain the opposite category in either arrival order',()=>{
    for(const reportsFirst of [true,false]) {
        const s=setup(),h=history(8),r=report(1),newH=history(5),newR=report(2);
        if(reportsFirst){s.root.replaceMapMarkers('reports',[r]);s.root.replaceMapMarkers('history',[h]);}
        else{s.root.replaceMapMarkers('history',[h]);s.root.replaceMapMarkers('reports',[r]);}
        assert.deepEqual([...s.layers],reportsFirst?[r,h]:[h,r]);
        s.root.replaceMapMarkers('history',[newH]);
        assert.ok(s.layers.has(r));assert.ok(!s.layers.has(h));
        s.root.replaceMapMarkers('reports',[newR]);
        assert.ok(s.layers.has(newH));assert.ok(!s.layers.has(r));
        s.group.removeLayer(newR);assert.deepEqual([...s.layers],[newH]);
        assert.equal(s.creations(),1);
    }
});
test('mixed clusters keep raw history records distinct from report counts',()=>{
    const s=setup();s.root.createReportLayer();
    const icon=s.options().iconCreateFunction({getAllChildMarkers:()=>[history(8),history(5),report(1),report(2)]});
    assert.equal(icon.className,'mixed-cluster');
    assert.match(icon.html,/>13<.*筆紀錄/);assert.match(icon.html,/>2<.*筆通報/);
    assert.doesNotMatch(icon.html,/>15</);
    assert.equal(s.options().animate,false);
});
