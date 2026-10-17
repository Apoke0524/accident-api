const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function setup(phone=false) {
    let options, creations=0;
    const layers=new Set();
    const group={refreshClusters(){this.refreshed=true;},getLayers:()=>[...layers],removeLayers(ms){ms.forEach(m=>layers.delete(m));},addLayers(ms){ms.forEach(m=>layers.add(m));},removeLayer(m){layers.delete(m);}};
    const viewport={matches:phone,addEventListener(_,fn){this.change=fn;}};
    const root={matchMedia:()=>viewport};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/mapMarkers.js'),'utf8'),{window:root,L:{divIcon:x=>x,markerClusterGroup(x){options=x;creations++;return group;}}});
    return {root,group,layers,viewport,options:()=>options,creations:()=>creations};
}
const history=(n,a1=0,unknown=0)=>({options:{historyCount:n,historyA1:a1,historyA2:n-a1-unknown,historyUnknown:unknown}}),report=id=>({options:{},reportId:id});
function clustered(s,children) {
    let tooltip;
    const icon=s.options().iconCreateFunction({getAllChildMarkers:()=>children,bindTooltip:label=>tooltip=label});
    return {icon,tooltip};
}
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
test('individual severity stays visible while neutral clusters retain the A1 breakdown',()=>{
    const s=setup();s.root.createReportLayer();
    const icon=s.root.historyMarkerIcon({count:8,a1:1,a2:7,eligible:false});
    assert.match(icon.className,/has-a1/);assert.match(icon.html,/>8</);assert.match(icon.html,/>A1</);assert.doesNotMatch(icon.html,/含 A1/);
    const mixed=clustered(s,[history(8,1),history(5),report(1)]);
    assert.equal(mixed.icon.className,'data-cluster');assert.match(mixed.icon.html,/>14<\/span>/);
    assert.equal(mixed.tooltip,'A1：1 · A2：12 · 通報：1');
    assert.match(mixed.icon.html,/歷史紀錄 13 筆（死亡事故 A1 1、受傷等事故 A2 12）/);
    assert.match(mixed.icon.html,/民眾通報 1 筆/);assert.match(mixed.icon.html,/不是獨立事故數/);
    const onlyA2=s.root.historyMarkerIcon({count:8,a2:8});
    assert.match(onlyA2.className,/a2-only/);assert.doesNotMatch(onlyA2.html,/含 A1/);assert.match(onlyA2.html,/>A2</);
});
test('unknown records cannot be presented as exclusively A2',()=>{
    const s=setup();s.root.createReportLayer();
    const icon=s.root.historyMarkerIcon({count:3,a2:2,unknown:1});
    assert.match(icon.className,/unclassified/);assert.match(icon.html,/混合/);
    const cluster=clustered(s,[history(8,0,2)]);
    assert.equal(cluster.icon.className,'data-cluster');assert.equal(cluster.tooltip,'A1：0 · A2：6 · 未分類：2');
    assert.match(cluster.icon.html,/A2 6、未分類 2/);
});
test('priority areas remain identifiable after mixed clustering without changing the combined count or severity',()=>{
    const s=setup();s.root.createReportLayer();const priority=history(5,1);
    priority.options.historyArea={count:5,a1:1,a2:4,eligible:true};
    const {icon,tooltip}=clustered(s,[priority,history(1),report(1)]);
    assert.match(icon.className,/has-priority/);assert.match(icon.html,/>7<\/span>/);
    assert.equal(tooltip,'A1：1 · A2：5 · 通報：1');
    assert.match(icon.html,/其中 1 個重點區域/);assert.match(icon.html,/死亡事故 A1 1/);
    assert.equal((icon.html.match(/<span /g)||[]).length,1);
    assert.match(s.root.historyMarkerIcon(priority.options.historyArea).className,/has-a1 priority/);
});
test('expanding history help repositions the popup while retaining the live details node',()=>{
    const s=setup(),details={open:true};
    const article={querySelector:()=>details};let handler,content,updates=0;
    s.root.keepHistoryPopupVisible({on(event,fn){assert.equal(event,'popupopen');handler=fn;}});
    handler({popup:{getElement:()=>({querySelector:()=>article}),setContent:node=>content=node,update:()=>updates++}});
    assert.equal(content,article);details.ontoggle();assert.equal(updates,1);assert.equal(details.open,true);
});
test('clusters show one combined number and preserve the distinct counts in accessible detail',()=>{
    const s=setup();s.root.createReportLayer();
    const {icon,tooltip}=clustered(s,[history(8),history(5),report(1),report(2)]);
    assert.equal(icon.className,'data-cluster');
    assert.match(icon.html,/>15<\/span>/);assert.equal((icon.html.match(/<span /g)||[]).length,1);
    assert.doesNotMatch(icon.html,/cluster-badge|marker-unit|cluster-type/);
    assert.match(icon.html,/aria-label="15 項資料；歷史紀錄 13 筆/);
    assert.equal(tooltip,'A1：0 · A2：13 · 通報：2');
    assert.equal(s.options().animate,false);
    assert.equal(s.options().disableClusteringAtZoom,18);
});

test('history reports retain a distinct icon and their cluster breakdown after a viewport change',()=>{
 const s=setup();s.root.ReportPresentation=require('../JS/reportPresentation.js');s.root.createReportLayer();
 const past=report(1);past.options.reportData={freshness:'historical'};past.setIcon=icon=>past.icon=icon;
 s.root.replaceMapMarkers('reports',[past,report(2)]);
 assert.match(s.root.reportMarkerIcon(past.options.reportData).className,/report-pin-historical/);
 assert.equal(clustered(s,[past,report(2)]).tooltip,'通報：2（歷史：1）');
 s.viewport.change();assert.match(past.icon.className,/report-pin-historical/);
});
test('neutral clusters grow with their count and remain larger than A1 and A2 pins',()=>{
    const s=setup();s.root.createReportLayer();
    for(const [markers,total] of [[[report(1),report(2)],2],[[history(8,1),history(5)],13],[[history(8),history(5)],13],[[history(8,0,2),report(1)],9]]) {
        const {icon}=clustered(s,markers);
        assert.equal(icon.className,'data-cluster');assert.deepEqual(Array.from(icon.iconSize),total<10?[40,40]:[44,44]);
        assert.match(icon.html,new RegExp(`>${total}</span>`));
        if(total===2)assert.equal(clustered(s,markers).tooltip,'通報：2');
    }
    assert.equal(s.root.reportMarkerIcon().className,'report-pin');
    const large=clustered(s,[history(100)]).icon;
    assert.equal(large.iconSize[0],48);
    const a1=s.root.historyMarkerIcon({count:1,a1:1}).iconSize[0],a2=s.root.historyMarkerIcon({count:1,a2:1}).iconSize[0];
    assert.ok(40>a1&&a1>a2);
});
test('phone pins shrink with centred anchors and resize existing layers without losing data',()=>{
    const desktop=setup(),phone=setup(true);desktop.root.createReportLayer();phone.root.createReportLayer();
    for(const area of [{count:1,a1:1},{count:2,a2:2}]) {
        const d=desktop.root.historyMarkerIcon(area),p=phone.root.historyMarkerIcon(area);
        assert.ok(p.iconSize[0]<d.iconSize[0]);assert.equal(p.iconAnchor[0],p.iconSize[0]/2);
    }
    const count=1234,small=clustered(phone,[history(count)]).icon;
    assert.ok(small.iconSize[0]<clustered(desktop,[history(count)]).icon.iconSize[0]);assert.match(small.html,/>1234</);
    const marker=history(8,1);marker.setIcon=icon=>marker.icon=icon;desktop.root.replaceMapMarkers('history',[marker]);
    desktop.viewport.matches=true;desktop.viewport.change();
    assert.equal(marker.icon.iconSize[0],phone.root.historyMarkerIcon({count:8,a1:1}).iconSize[0]);
    assert.equal(desktop.group.refreshed,true);assert.ok(desktop.layers.has(marker));
});
