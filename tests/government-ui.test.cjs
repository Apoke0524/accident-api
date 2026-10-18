const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function node(){return {children:[],dataset:{},value:'',hidden:false,style:{},classList:{add(){},remove(){}},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=[...items];},setAttribute(k,v){this[k]=v;},addEventListener(k,f){this[k]=f;},focus(){},close(){this.open=false;},querySelector(){return null;}};}
const flush=()=>new Promise(r=>setImmediate(r));
function admin(){const nodes=new Map(),pending=[],timers=[];const el=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const root={ReportProgress:{labels:{none:'尚無處理資訊',accepted:'已受理',processing:'處理中',closed:'已結案'},time:()=>''}};
 const context={window:root,document:{body:node(),getElementById:el,createElement:node,addEventListener(){},visibilityState:'visible'},fetch:(url,options)=>new Promise(resolve=>pending.push({url,options,resolve})),AbortSignal,URLSearchParams,Date,setInterval:f=>timers.push(f),requestAnimationFrame(){}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../public-info/government.js','utf8'),context);return {el,pending,timers};}
const row=(id,type='施工')=>({id,type,visibility:'current',stage:'none',location:'高雄市測試路'});
async function boot(){const a=admin();a.pending.shift().resolve(Response.json({authenticated:true,configured:true}));await flush();return a;}
test('slow current-tab results cannot overwrite a newer history filter',async()=>{
 const a=await boot();assert.match(a.pending[0].url,/view=current/);a.el('governmentHistory').onclick();
 a.pending.shift().resolve(Response.json({reports:[row(1)],nextBefore:null,syncedAt:new Date().toISOString()}));await flush();assert.equal(a.el('governmentCaseList').children.length,0);assert.match(a.pending[0].url,/view=history/);
 a.pending.shift().resolve(Response.json({reports:[{...row(2),visibility:'earlier'}],nextBefore:null,syncedAt:new Date().toISOString()}));await flush();assert.equal(a.el('governmentCaseList').children.length,1);assert.equal(a.el('governmentCount').textContent,'已載入 1 筆');
});
test('refresh failure retains last successful rows and sign-out invalidates delayed private results',async()=>{
 const a=await boot();a.pending.shift().resolve(Response.json({reports:[row(1)],nextBefore:null,syncedAt:new Date().toISOString()}));await flush();
 a.el('governmentRefresh').onclick();a.pending.shift().resolve(Response.json({error:'database_unavailable'},{status:503}));await flush();assert.equal(a.el('governmentCaseList').children.length,1);assert.match(a.el('governmentError').textContent,/上次成功/);
 a.el('governmentRefresh').onclick();const delayed=a.pending.shift(),exit=a.el('governmentLogout').onclick();a.pending.shift().resolve(Response.json({ok:true}));await exit;
 delayed.resolve(Response.json({reports:[row(99)],nextBefore:null}));await flush();assert.equal(a.el('governmentApp').hidden,true);assert.equal(a.el('governmentCaseList').children.length,0);
});
test('public progress is text-only, demo-labelled, defaults closed and has no empty comments control',()=>{
 const context={document:{createElement:node},module:{exports:{}}};vm.runInNewContext(fs.readFileSync(__dirname+'/../JS/reportProgress.js','utf8'),context);const progress=context.module.exports;
 const el=progress.render({stage:'processing',messages:[{text:'<img src=x onerror=alert(1)>',at:new Date().toISOString()}]});assert.equal(el['aria-label'],'示範處理進度');
 const track=el.children.find(n=>n.className==='report-progress-track');assert.equal(track.children.length,3);assert.equal(track.children[1]['aria-current'],'step');assert.match(track.children[0].className,/is-complete/);assert.match(track.children[2].className,/is-pending/);
 const disclosure=el.children.at(-1);assert.equal(disclosure.className,'report-progress-comments');assert.notEqual(disclosure.open,true);assert.equal(disclosure.children[1].children[0].children[1].textContent,'<img src=x onerror=alert(1)>');
 assert.ok(!progress.render({stage:'unknown'}).children.some(n=>n.className==='report-progress-comments'));assert.equal(progress.model({stage:'unknown'}).stage,'none');
});

test('public pages and profile expose no government login link or button',()=>{
 for(const file of ['index.html','public-info/about.html','public-info/privacy.html','public-info/terms.html','JS/account.js','JS/reportHistory.js']){
  const text=fs.readFileSync(__dirname+'/../'+file,'utf8');assert.doesNotMatch(text,/(?:government|admin)\.html|登入後台|登入示範工作台/);
 }
 assert.doesNotMatch(fs.readFileSync(__dirname+'/../index.html','utf8'),/moderationBtn|JS\/moderation\.js/);
 const admin=fs.readFileSync(__dirname+'/../public-info/admin.html','utf8');assert.match(admin,/noindex,nofollow/);
});
function owner(){const nodes=new Map(),pending=[];const el=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};const dialog=el('reportHistoryDialog');dialog.close=function(){this.open=false;};dialog.showModal=function(){this.open=true;};
 const context={document:{getElementById:el,createElement:node},API_BASE_URL:'https://fixture.invalid',AbortSignal,fetch:(url,options)=>new Promise(resolve=>pending.push({url,options,resolve})),currentAccount:{id:'owner'},ReportProgress:{time:()=>'',render:()=>node()}};context.window=context;
 vm.runInNewContext(fs.readFileSync(__dirname+'/../JS/reportHistory.js','utf8'),context);return {el,pending,context};}
test('owner history ignores a delayed response after account switch and rapid detail selection',async()=>{
 const a=owner();a.pending.shift().resolve(Response.json({historyEnabled:true}));await flush();assert.equal(a.el('reportHistoryBtn').hidden,false);
 a.el('reportHistoryBtn').onclick();a.pending.shift().resolve(Response.json({reports:[row(1),row(2)],nextBefore:null}));await flush();
 const [first,second]=a.el('reportHistoryList').children;first.onclick();second.onclick();const slow=a.pending.shift(),fast=a.pending.shift();fast.resolve(Response.json({...row(2),messages:[]}));await flush();assert.match(a.el('reportHistoryDetail').children[1].children[0].children[0].textContent,/#2/);
 slow.resolve(Response.json({...row(1),messages:[]}));await flush();assert.match(a.el('reportHistoryDetail').children[1].children[0].children[0].textContent,/#2/);
 first.onclick();const privateResponse=a.pending.shift();a.context.refreshReportHistoryAccess(null);privateResponse.resolve(Response.json({...row(1),messages:[]}));await flush();assert.equal(a.el('reportHistoryDetail').children.length,0);assert.equal(a.el('reportHistoryBtn').hidden,true);
});


test('A-B-A rapid detail selection never accepts the first A response after a newer A response',async()=>{
 const a=await boot();a.pending.shift().resolve(Response.json({reports:[row(1),row(2)],nextBefore:null}));await flush();
 const first=a.el('governmentCaseList').children[0],second=a.el('governmentCaseList').children[1];
 const oldA=first.onclick(),oldRequest=a.pending.shift();const b=second.onclick(),bRequest=a.pending.shift();const newA=first.onclick(),newRequest=a.pending.shift();
 newRequest.resolve(Response.json({...row(1),revision:2,description:'newest-A',events:[]}));await newA;
 oldRequest.resolve(Response.json({...row(1),revision:0,description:'stale-A',events:[]}));await oldA;bRequest.resolve(Response.json({...row(2),revision:1,events:[]}));await b;
 const content=a.el('governmentDetail').children[0].children.find(n=>n.className==='case-description');assert.equal(content.textContent,'newest-A');
});
test('an old unauthorized response cannot sign out a newly authenticated admin session',async()=>{
 const a=await boot();a.pending.shift().resolve(Response.json({reports:[row(1)],nextBefore:null}));await flush();
 a.el('governmentRefresh').onclick();const stale=a.pending.shift();const logout=a.el('governmentLogout').onclick();a.pending.shift().resolve(Response.json({ok:true}));await logout;
 const login=a.el('governmentLoginForm').onsubmit({preventDefault(){}});a.pending.shift().resolve(Response.json({ok:true}));await login;
 stale.resolve(Response.json({error:'government_sign_in_required'},{status:401}));await flush();assert.equal(a.el('governmentApp').hidden,false);assert.equal(a.el('governmentLogin').hidden,true);
 a.pending.shift().resolve(Response.json({reports:[row(2)],nextBefore:null}));await flush();
});
test('twenty rapid filter switches collapse to the latest pending request',async()=>{
 const a=await boot();for(let i=0;i<20;i++)a.el(i%2?'governmentHistory':'governmentCurrent').onclick();assert.equal(a.pending.length,1);
 a.pending.shift().resolve(Response.json({reports:[row(99)],nextBefore:null}));await flush();assert.equal(a.pending.length,1);assert.match(a.pending[0].url,/view=history/);
 a.pending.shift().resolve(Response.json({reports:[{...row(2),visibility:'earlier'}],nextBefore:null}));await flush();assert.equal(a.el('governmentCount').textContent,'已載入 1 筆');
});

test('null JSON responses preserve the last list and show a readable detail error',async()=>{
 const a=await boot();a.pending.shift().resolve(Response.json({reports:[row(1)],nextBefore:null}));await flush();
 a.el('governmentRefresh').onclick();a.pending.shift().resolve(Response.json(null));await flush();assert.equal(a.el('governmentCaseList').children.length,1);assert.match(a.el('governmentError').textContent,/回應不完整/);
 const open=a.el('governmentCaseList').children[0].onclick();a.pending.shift().resolve(Response.json(null));await open;assert.match(a.el('governmentDetail').children[0].textContent,/回應不完整/);
});


test('owner-removed tab stays distinct, retains the government stage and allows continued government progress without restoring public visibility',async()=>{
 const a=await boot();a.pending.shift().resolve(Response.json({reports:[],nextBefore:null}));await flush();
 a.el('governmentOwnerRemoved').onclick();assert.match(a.pending[0].url,/view=owner-removed/);
 assert.equal(a.el('governmentCurrent')['aria-pressed'],'false');assert.equal(a.el('governmentOwnerRemoved')['aria-pressed'],'true');assert.equal(a.el('governmentHistory')['aria-pressed'],'false');
 assert.match(a.el('governmentScopeNote').textContent,/不視為政府結案/);
 const removed={...row(7),visibility:'removed',removalSource:'owner_resolved',stage:'processing',revision:1};
 a.pending.shift().resolve(Response.json({reports:[removed],nextBefore:null}));await flush();
 const card=a.el('governmentCaseList').children[0];assert.equal(card.children[0].children[1].textContent,'民眾已下架');assert.equal(card.children.at(-1).children[1].textContent,'處理中');
 const opened=card.onclick();a.pending.shift().resolve(Response.json({...removed,events:[]}));await opened;
 const children=a.el('governmentDetail').children[0].children;
 assert.ok(children.some(n=>n.className==='readonly-note'&&/不會恢復地圖顯示/.test(n.textContent)));
 assert.ok(children.some(n=>n.className==='progress-form'));assert.ok(!children.some(n=>n.className==='undo-block'));
 a.el('governmentHistory').onclick();assert.match(a.pending[0].url,/view=history/);assert.equal(a.el('governmentOwnerRemoved')['aria-pressed'],'false');
});


test('private history groups the unchanged report facts, photo state and progress in one record',async()=>{
 const a=owner();a.pending.shift().resolve(Response.json({historyEnabled:true}));await flush();a.el('reportHistoryBtn').onclick();
 a.pending.shift().resolve(Response.json({reports:[row(79)],nextBefore:null}));await flush();const opened=a.el('reportHistoryList').children[0].onclick();
 a.pending.shift().resolve(Response.json({...row(79),location:'高大校園內',removalSource:'owner_resolved',stage:'accepted',description:'原本的說明',messages:[]}));await opened;
 const [back,record]=a.el('reportHistoryDetail').children;assert.equal(back.className,'report-history-back');assert.equal(back.textContent,'← 返回通報清單');
 assert.equal(record.className,'report-history-record');assert.equal(record.children[0].children[0].textContent,'#79 · 施工');assert.equal(record.children[0].children[1].textContent,'你已下架');
 assert.equal(record.children[1].children[0].textContent,'高大校園內');assert.equal(record.children[2].children[0].textContent,'原本的說明');assert.equal(record.children[2].children[1].textContent,'這則通報未附照片。');
 back.onclick();assert.equal(a.el('reportHistoryDetail').hidden,true);assert.equal(a.el('reportHistoryList').hidden,false);
});

test('community removals and closed owner reports remain read-only in the government detail',async()=>{
 for(const record of [{...row(8),visibility:'removed',removalSource:'community_resolved',stage:'processing'},{...row(9),visibility:'removed',removalSource:'owner_resolved',stage:'closed'}]){
  const a=await boot();a.pending.shift().resolve(Response.json({reports:[record],nextBefore:null}));await flush();const opened=a.el('governmentCaseList').children[0].onclick();a.pending.shift().resolve(Response.json({...record,events:[]}));await opened;
  const children=a.el('governmentDetail').children[0].children;assert.ok(!children.some(n=>n.className==='progress-form'));
  if(record.stage==='closed')assert.ok(children.some(n=>n.className==='undo-block'));
 }
});
