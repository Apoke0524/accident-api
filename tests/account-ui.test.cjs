const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(withGenerations=false,fuel=null){
    const elements=new Map(),pending=[];
    const element=()=>({value:'',children:[],handlers:{},append(item){this.children.push(item);},replaceChildren(){this.children=[];},toggleAttribute(name,value){this[name]=value;},removeAttribute(name){delete this[name];},addEventListener(name,fn){this.handlers[name]=fn;},showModal(){this.open=true;},close(){this.open=false;this.handlers.close?.();},reset(){},reportValidity(){return true;}});
    const el=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
    const root={document:{getElementById:el,querySelectorAll:()=>[],createElement:element},API_BASE_URL:'https://worker.test',AbortSignal,Blob,URL,
        currentAccount:{id:'first',name:'First',email:'first@example.invalid'},fetch(url,options){return new Promise(resolve=>pending.push({resolve,options,url}));}};
    root.window=root;if(fuel)root.FuelEconomy=fuel;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/motorcycleCatalog.js'),'utf8'),root);
    const picks=[];
    if(withGenerations){
        vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/motorcycleGenerations.js'),'utf8'),root);
        root.GenerationPicker={choose(options){return new Promise(resolve=>picks.push({options,resolve}));},cancel(){picks.at(-1)?.resolve(null);}};
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/account.js'),'utf8'),root);
    return {root,el,pending,picks,open:()=>el('accountAvatar').handlers.click(),save:()=>el('profileForm').handlers.submit({preventDefault(){}})};
}
const data={nickname:'Rider',commuteOut:'08:30',commuteBack:'',motorcycleBrand:'Test',motorcycleModel:'Model'};

test('closing a profile preserves authenticated initials and photo; logout clears the identity',async()=>{
 const s=setup(),opening=s.open();s.pending[0].resolve(Response.json({...data,hasAvatar:true,avatarVersion:'test'}));await opening;s.root.closeAccount();
 assert.equal(s.el('accountInitial').textContent,'R');assert.equal(s.el('accountName').textContent,'Rider');assert.match(s.el('accountPhoto').src,/profile\/avatar/);
 s.root.currentAccount=null;s.root.closeAccount();assert.equal(s.el('accountInitial').textContent,'人');assert.equal(s.el('accountPhoto').src,undefined);
});
test('late fuel catalog preserves saved selection and personal override; changing bike clears both',async()=>{
 let loaded;const fuel={catalog:null,ready:new Promise(r=>loaded=r),options(c){return c.entries;}};
 const s=setup(false,fuel),opening=s.open();s.pending[0].resolve(Response.json({...data,motorcycleBrand:'Yamaha',motorcycleModel:'CYGNUS X',fuelOptionId:'verified',fuelEconomyKmL:40}));await opening;
 assert.equal(s.el('profileFuelOption').disabled,true);assert.equal(s.el('profileFuelEconomy').value,40);
 fuel.catalog={entries:[{id:'verified',testModel:'GQR125AA',fuelEconomyKmL:47.6,displacementCc:124.9,sourceUrl:'https://official.test',variantLabel:'型式'}]};loaded();await Promise.resolve();
 assert.equal(s.el('profileFuelOption').value,'verified');assert.equal(s.el('profileFuelEconomy').value,40);
 s.el('profileBrand').value='SYM';s.el('profileBrand').handlers.change();assert.equal(s.el('profileFuelOption').value,'');assert.equal(s.el('profileFuelEconomy').value,'');
});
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
    const retry=s.save();assert.deepEqual(JSON.parse(s.pending[2].options.body),{...data,nickname:'New nickname',motorcycleAge:null,fuelOptionId:'',fuelEconomyKmL:null});assert.equal(s.pending[2].options.credentials,'same-origin');
    s.pending[2].resolve(Response.json({...data,nickname:'New nickname'}));await retry;
    assert.equal(s.root.currentAccount.name,'New nickname');assert.equal(s.el('accountInitial').textContent,'N');assert.equal(s.el('profileMessage').textContent,'已儲存設定。');
});

test('old motorcycle selections survive; switching brands clears the old model and zero-year age is preserved',async()=>{
    const s=setup(),opening=s.open();s.pending[0].resolve(Response.json({...data,motorcycleAge:0}));await opening;
    assert.equal(s.el('profileBrand').value,'Test');assert.equal(s.el('profileModel').value,'Model');assert.equal(s.el('profileAge').value,0);
    assert.ok(s.el('profileBrand').children.some(x=>x.value==='Test'));
    s.el('profileBrand').value='Yamaha';s.el('profileBrand').handlers.change();assert.equal(s.el('profileModel').value,'');
    assert.ok(s.el('profileModel').children.some(x=>x.value==='CYGNUS X'));
    assert.ok(!s.el('profileModel').children.some(x=>x.value==='YZF-R3'));
    assert.equal(s.el('profileMotorcyclePlaceholder').hidden,false);
    s.el('profileModel').value='CYGNUS X';s.el('profileModel').handlers.change();assert.equal(s.el('profileMotorcyclePlaceholder').hidden,true);assert.equal(s.el('profileMotorcyclePhoto').hidden,false);
    s.el('profileAge').value='0';const saving=s.save();assert.equal(JSON.parse(s.pending[1].options.body).motorcycleAge,0);
    s.pending[1].resolve(Response.json({...data,motorcycleAge:0}));await saving;
});

test('avatar failure reports partial save and retains the selected photo for retry',async()=>{
    const s=setup(),opening=s.open();s.pending[0].resolve(Response.json(data));await opening;
    s.root.AvatarProcessing={prepare:async()=>new Blob(['fixture'],{type:'image/jpeg'})};
    s.el('profileAvatarFile').files=[{}];await s.el('profileAvatarFile').handlers.change();
    const preview=s.el('profilePhoto').src;assert.ok(preview.startsWith('blob:'));assert.equal(s.el('accountPhoto').src,undefined);
    const saving=s.save();s.pending[1].resolve(Response.json(data));await new Promise(resolve=>setImmediate(resolve));
    assert.equal(s.pending[2].options.headers['Content-Type'],'image/jpeg');s.pending[2].resolve(Response.json({error:'unavailable'},{status:503}));await saving;
    assert.match(s.el('profileMessage').textContent,/頭貼尚未儲存/);assert.equal(s.el('profilePhoto').src,preview);
    const retry=s.save();s.pending[3].resolve(Response.json(data));await new Promise(resolve=>setImmediate(resolve));
    s.pending[4].resolve(Response.json({hasAvatar:true,avatarVersion:'saved'}));await retry;
    assert.match(s.el('accountPhoto').src,/avatar\?v=saved$/);assert.equal(s.el('profileMessage').textContent,'已儲存設定。');
    s.root.closeAccount();assert.match(s.el('accountPhoto').src,/avatar\?v=saved/);
});

test('a delayed photo conversion cannot restore a photo after account closure',async()=>{
    const s=setup(),opening=s.open();s.pending[0].resolve(Response.json(data));await opening;
    let finish;s.root.AvatarProcessing={prepare:()=>new Promise(resolve=>{finish=resolve;})};s.el('profileAvatarFile').files=[{}];
    const preparing=s.el('profileAvatarFile').handlers.change();s.root.closeAccount();s.root.currentAccount={id:'second',name:'Second'};s.root.refreshAccount(s.root.currentAccount);
    finish(new Blob(['fixture'],{type:'image/jpeg'}));await preparing;
    assert.equal(s.el('profilePhoto').src,undefined);assert.equal(s.el('accountPhoto').src,undefined);assert.equal(s.el('accountInitial').textContent,'S');
});

test('reopening a freshly loaded profile avoids a second read while a saved update refreshes the snapshot',async()=>{
    const s=setup(),opening=s.open();s.pending[0].resolve(Response.json(data));await opening;
    s.el('accountDialog').close();await s.open();assert.equal(s.pending.length,1);assert.equal(s.el('profileNickname').value,'Rider');
    s.el('profileNickname').value='Updated';const saving=s.save();s.pending[1].resolve(Response.json({...data,nickname:'Updated'}));await saving;
    s.el('accountDialog').close();await s.open();assert.equal(s.pending.length,2);assert.equal(s.el('profileNickname').value,'Updated');
});

test('generation confirmation sends no profile until confirmed, then preserves the variant across later saves',async()=>{
 const s=setup(true),opening=s.open();s.pending[0].resolve(Response.json({...data,motorcycleBrand:'Yamaha',motorcycleModel:'CYGNUS X',motorcycleAge:3}));await opening;
 const saving=s.save();assert.equal(s.pending.length,1);assert.equal(s.el('saveProfileBtn').disabled,true);assert.equal(s.picks[0].options.age,3);
 s.picks[0].resolve({model:'勁戰（第6.5代）',label:'第6.5代'});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(JSON.parse(s.pending[1].options.body).motorcycleModel,'勁戰（第6.5代）');
 s.pending[1].resolve(Response.json({...data,motorcycleBrand:'Yamaha',motorcycleModel:'勁戰（第6.5代）'}));await saving;
 assert.equal(s.el('profileModel').value,'CYGNUS X');assert.match(s.el('profileMotorcyclePhoto').src,/cygnus-2023/);
 s.el('profileNickname').value='Next';const next=s.save();assert.equal(s.picks.length,2);assert.equal(s.picks[1].options.model,'勁戰（第6.5代）');assert.equal(s.pending.length,2);
 s.picks[1].resolve({model:'勁戰（第6.5代）',label:'第6.5代'});await new Promise(resolve=>setImmediate(resolve));assert.equal(JSON.parse(s.pending[2].options.body).motorcycleModel,'勁戰（第6.5代）');s.pending[2].resolve(Response.json(data));await next;
});
test('cancelled generation keeps the draft and sends no writes; closing the account also aborts selection',async()=>{
 const s=setup(true),opening=s.open();s.pending[0].resolve(Response.json({...data,motorcycleBrand:'Yamaha',motorcycleModel:'CYGNUS X'}));await opening;
 s.el('profileNickname').value='Draft';const saving=s.save();s.picks[0].resolve(null);await saving;
 assert.equal(s.pending.length,1);assert.equal(s.el('profileNickname').value,'Draft');assert.equal(s.el('saveProfileBtn').disabled,false);assert.match(s.el('profileMessage').textContent,/尚未儲存/);
 const stale=s.save();s.root.closeAccount();await stale;assert.equal(s.pending.length,1);assert.equal(s.el('accountDialog').open,false);
});
test('deferred and confirmed generations restore without guessing and changing brand clears the variant',async()=>{
 const s=setup(true),opening=s.open();s.pending[0].resolve(Response.json({...data,motorcycleBrand:'Yamaha',motorcycleModel:'勁戰（世代待確認）'}));await opening;
 assert.equal(s.el('profileModel').value,'CYGNUS X');assert.equal(s.el('profileMotorcyclePlaceholder').hidden,false);
 const saving=s.save();assert.equal(s.picks.length,1);assert.equal(s.pending.length,1);s.picks[0].resolve({model:'勁戰（世代待確認）',label:'稍後設定'});await new Promise(resolve=>setImmediate(resolve));assert.equal(JSON.parse(s.pending[1].options.body).motorcycleModel,'勁戰（世代待確認）');s.pending[1].resolve(Response.json(data));await saving;
 s.el('profileBrand').value='SYM';s.el('profileBrand').handlers.change();s.el('profileModel').value='CLBCU';s.el('profileModel').handlers.change();
 const next=s.save();assert.equal(JSON.parse(s.pending[2].options.body).motorcycleModel,'CLBCU');s.pending[2].resolve(Response.json(data));await next;
});
