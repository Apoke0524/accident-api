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
const history=(n,a1=0,unknown=0)=>({options:{historyCount:n,historyA1:a1,historyA2:n-a1-unknown,historyUnknown:unknown}}),report=id=>({options:{},reportId:id});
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
test('A1 is visible in individual and mixed clusters without turning totals into fatality counts',()=>{
    const s=setup();s.root.createReportLayer();
    const icon=s.root.historyMarkerIcon({count:8,a1:1,a2:7,eligible:false});
    assert.match(icon.className,/has-a1/);assert.match(icon.html,/>8</);assert.match(icon.html,/含 A1/);
    const mixed=s.options().iconCreateFunction({getAllChildMarkers:()=>[history(8,1),history(5),report(1)]});
    assert.match(mixed.html,/history-badge has-a1/);assert.match(mixed.html,/>13<.*筆紀錄/);assert.match(mixed.html,/含 A1/);assert.match(mixed.html,/report-badge/);
    const onlyA2=s.options().iconCreateFunction({getAllChildMarkers:()=>[history(8),history(5)]});
    assert.match(onlyA2.className,/a2-only/);assert.doesNotMatch(onlyA2.html,/含 A1/);assert.match(onlyA2.html,/>A2</);
});
test('unknown records cannot be presented as exclusively A2',()=>{
    const s=setup();s.root.createReportLayer();
    const icon=s.root.historyMarkerIcon({count:3,a2:2,unknown:1});
    assert.match(icon.className,/unclassified/);assert.match(icon.html,/混合/);
    const cluster=s.options().iconCreateFunction({getAllChildMarkers:()=>[history(8,0,2)]});
    assert.match(cluster.className,/unclassified/);
});
test('expanding history help repositions the popup while retaining the live details node',()=>{
    const s=setup(),details={open:true};
    const article={querySelector:()=>details};let handler,content,updates=0;
    s.root.keepHistoryPopupVisible({on(event,fn){assert.equal(event,'popupopen');handler=fn;}});
    handler({popup:{getElement:()=>({querySelector:()=>article}),setContent:node=>content=node,update:()=>updates++}});
    assert.equal(content,article);details.ontoggle();assert.equal(updates,1);assert.equal(details.open,true);
});
test('mixed clusters keep raw history records distinct from report counts',()=>{
    const s=setup();s.root.createReportLayer();
    const icon=s.options().iconCreateFunction({getAllChildMarkers:()=>[history(8),history(5),report(1),report(2)]});
    assert.equal(icon.className,'mixed-cluster');
    assert.match(icon.html,/>13<.*筆紀錄/);assert.match(icon.html,/>2<.*筆通報/);
    assert.doesNotMatch(icon.html,/>15</);
    assert.equal(s.options().animate,false);
});
