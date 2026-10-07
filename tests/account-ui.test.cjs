const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(){
    const elements=new Map(),pending=[];
    const el=id=>{if(!elements.has(id))elements.set(id,{value:'',handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},showModal(){this.open=true;},close(){this.open=false;this.handlers.close?.();},reset(){},reportValidity(){return true;}});return elements.get(id);};
    const root={document:{getElementById:el,querySelectorAll:()=>[]},API_BASE_URL:'https://worker.test',AbortSignal,
        currentAccount:{id:'first',name:'First',email:'first@example.invalid'},fetch(url,options){return new Promise(resolve=>pending.push({resolve,options,url}));}};
    root.window=root;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/account.js'),'utf8'),root);
    return {root,el,pending,open:()=>el('accountAvatar').handlers.click(),save:()=>el('profileForm').handlers.submit({preventDefault(){}})};
}
const data={nickname:'Rider',commuteOut:'08:30',commuteBack:'',motorcycleBrand:'Test',motorcycleModel:'Model'};
test('late profile responses cannot replace the next account or refill a closed dialog',async()=>{
    const s=setup(),opening=s.open();assert.equal(s.el('saveProfileBtn').disabled,true);
    s.root.closeAccount();s.root.currentAccount={id:'second',name:'Second'};s.root.refreshAccount(s.root.currentAccount);
    s.pending[0].resolve(Response.json(data));await opening;
    assert.equal(s.el('accountName').textContent,'Second');assert.equal(s.el('profileNickname').value,'');assert.equal(s.el('accountDialog').open,false);
});
test('save failures retain edits and never claim success; retry saves only allowed fields',async()=>{
    const s=setup(),opening=s.open();s.pending[0].resolve(Response.json(data));await opening;
    s.el('profileNickname').value='New nickname';const failing=s.save();s.pending[1].resolve(Response.json({error:'database_unavailable'},{status:503}));await failing;
    assert.match(s.el('profileMessage').textContent,/稍後重試/);assert.equal(s.root.currentAccount.name,'Rider');assert.equal(s.el('profileNickname').value,'New nickname');
    const retry=s.save();assert.deepEqual(JSON.parse(s.pending[2].options.body),{...data,nickname:'New nickname'});assert.equal(s.pending[2].options.credentials,'same-origin');
    s.pending[2].resolve(Response.json({...data,nickname:'New nickname'}));await retry;
    assert.equal(s.root.currentAccount.name,'New nickname');assert.equal(s.el('accountInitial').textContent,'N');assert.equal(s.el('profileMessage').textContent,'已儲存設定。');
});
