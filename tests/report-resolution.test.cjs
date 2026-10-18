const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function setup(owned=false,hasVoted=false){
    const controls=new Map(),requests=[];let removed=0,closed=0;
    const control=selector=>{if(!controls.has(selector))controls.set(selector,{dataset:{},hidden:false,disabled:false,handlers:{},addEventListener(e,fn){this.handlers[e]=fn;}});return controls.get(selector);};
    const content={querySelector:control};
    const marker={on(){},remove(){removed++;}};
    const root={document:{createElement:()=>content},API_BASE_URL:'https://worker.test',AbortSignal,
        escapeMapText:s=>String(s),setDataState(){},alert(){},map:{on(){},closePopup(){closed++;}},
        userReportedData:[{id:54}],routingReports:[{id:54},{id:55}],userReportLayer:{removeLayer(){}},fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}))};
    root.window=root;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/mapDisplay.js'),'utf8'),root);
    root.createBeautifulPopup(54,'施工','description','',marker,owned,{canVote:true,hasVoted,resolutionVotes:hasVoted?1:0,resolutionThreshold:3});
    return {root,control,requests,removed:()=>removed,closed:()=>closed,click:()=>control('.resolve-btn').handlers.click()};
}
test('a community confirmation requires a second click, counts once, and keeps the marker below threshold',async()=>{
    const s=setup();await s.click();assert.equal(s.requests.length,0);
    const voting=s.click();assert.equal(s.requests[0].options.method,'POST');assert.match(s.requests[0].url,/54\/resolution-votes$/);
    s.requests[0].resolve(Response.json({status:'active',resolutionVotes:1,hasVoted:true}));await voting;
    assert.equal(s.removed(),0);assert.equal(s.closed(),0);assert.equal(s.control('.resolve-btn').disabled,true);
    assert.match(s.control('.report-resolution-count').textContent,/1 \/ 3/);assert.match(s.control('.resolve-note').textContent,/已記錄/);
});
test('failed or malformed results retain the report and allow retry; confirmed threshold removes only the marker',async()=>{
    const s=setup();await s.click();
    let action=s.click();s.requests[0].resolve(Response.json({error:'database_unavailable'},{status:503}));await action;
    assert.equal(s.removed(),0);assert.equal(s.control('.resolve-btn').disabled,false);assert.match(s.control('.resolve-note').textContent,/失敗/);
    action=s.click();s.requests[1].resolve(Response.json({status:'resolved'}));await action;assert.equal(s.removed(),0);
    action=s.click();s.requests[2].resolve(Response.json({status:'resolved',resolutionVotes:3,hasVoted:true}));await action;
    assert.equal(s.removed(),1);assert.equal(s.closed(),1);assert.equal(s.root.userReportedData.length,0);
    assert.deepEqual(s.root.routingReports.map(report=>report.id),[55]);
});
test('owners retain their direct resolution action even after voting; cancelled confirmation sends nothing',async()=>{
    const s=setup(true,true);assert.equal(s.control('.resolve-btn').disabled,false);
    await s.click();assert.equal(s.control('.resolve-cancel-btn').hidden,false);assert.equal(s.control('.report-resolution-actions').dataset.confirming,'true');s.control('.resolve-cancel-btn').handlers.click();assert.equal(s.requests.length,0);assert.equal(s.control('.resolve-cancel-btn').hidden,true);assert.equal(s.control('.report-resolution-actions').dataset.confirming,'false');
    await s.click();const action=s.click();assert.equal(s.requests[0].options.method,'DELETE');assert.doesNotMatch(s.requests[0].url,/votes/);
    s.requests[0].resolve(Response.json({status:'resolved',resolutionVotes:1,hasVoted:true}));await action;assert.equal(s.removed(),1);
});
