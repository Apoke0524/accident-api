const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(){
    const elements=new Map(),events=new Map(),timers=new Map(),calls=[];
    let identity=null,blocked=false;
    const el=id=>{
        if(!elements.has(id))elements.set(id,{value:'',hidden:false,style:{},attributes:{},handlers:{},
            addEventListener(name,fn){this.handlers[name]=fn;},setAttribute(name,value){this.attributes[name]=value;},reportValidity(){return true;}});
        return elements.get(id);
    };
    el('authEmail').value='rider@example.invalid';el('authPassword').value='test-password-long';el('authPasswordConfirm').value='test-password-long';el('splashVoiceSelect').value='zh';
    const popup={closed:false,location:{replace(url){popup.url=url;}},close(){this.closed=true;}};
    const context={document:{getElementById:el},location:{href:'https://worker.test/',origin:'https://worker.test'},API_BASE_URL:'https://worker.test',URL,AbortSignal,Promise,Date,
        open(){popup.closed=false;return popup;},setInterval(fn){timers.set(1,fn);return 1;},clearInterval(id){timers.delete(id);},
        addEventListener(name,fn){events.set(name,fn);},removeEventListener(name,fn){if(events.get(name)===fn)events.delete(name);},
        changeVoicePack(){},prepareVoiceFromGesture(){calls.push('voice');return Promise.resolve(true);},forceStartSystem(){calls.push('enter');},loadUserReports(){},stopTracking(){calls.push('stop-gps');},stopVoicePlayback(){calls.push('stop-voice');},
        async fetch(url,options){const route=url.split('/api/auth/')[1];calls.push(route);
            if(route==='config')return Response.json({emailEnabled:true,googleEnabled:true});
            if(route==='get-session')return Response.json(identity);
            if(route==='sign-out'){identity=null;return Response.json({success:true});}
            if(route==='sign-in/social')return Response.json({url:'https://accounts.google.com/oauth'});
            if(blocked)return Response.json({code:'INVALID_EMAIL_OR_PASSWORD'},{status:401});
            identity={user:{id:'fixture-user',name:'Rider'}};return Response.json({user:identity.user});
        }
    };
    context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../JS/auth.js'),'utf8'),context);await flush();
    return {context,el,calls,events,timers,popup,setIdentity(value){identity=value;},block(){blocked=true;},submit(){return el('authForm').handlers.submit({preventDefault(){}});}};
}
test('registration checks confirmation and primes voice before the first network await',async()=>{
    const app=await setup();app.el('authRegisterTab').handlers.click();
    app.el('authPasswordConfirm').value='different';await app.submit();assert.match(app.el('authMessage').textContent,/密碼不同/);assert.ok(!app.calls.includes('sign-up/email'));
    app.el('authPasswordConfirm').value=app.el('authPassword').value;app.calls.length=0;await app.submit();
    assert.deepEqual(app.calls.slice(0,3),['voice','sign-up/email','get-session']);assert.ok(app.calls.includes('enter'));
    assert.equal(app.el('authPassword').value,'');assert.equal(app.context.currentAccount.id,'fixture-user');
    await app.el('logoutBtn').handlers.click();assert.equal(app.context.currentAccount,null);assert.ok(app.calls.includes('stop-gps'));assert.ok(app.calls.includes('stop-voice'));
});
test('invalid credentials never open the map and forgot password does not send a request',async()=>{
    const app=await setup();app.block();await app.submit();assert.ok(!app.calls.includes('enter'));assert.match(app.el('authMessage').textContent,/Email 或密碼不正確/);
    const before=app.calls.length;app.el('forgotPasswordBtn').handlers.click();assert.equal(app.el('forgotPasswordNote').hidden,false);assert.equal(app.calls.length,before);
});
test('Google callback ignores other origins and verifies an actual server session before opening the map',async()=>{
    const app=await setup();await app.el('googleLoginBtn').handlers.click();
    const listener=app.events.get('message');listener({origin:'https://evil.test',source:app.popup,data:'accident-auth-return'});await flush();assert.ok(!app.calls.includes('enter'));
    listener({origin:'https://worker.test',source:app.popup,data:'accident-auth-return'});await flush();assert.ok(!app.calls.includes('enter'));assert.equal(app.events.has('message'),false);assert.equal(app.timers.size,0);assert.match(app.el('authMessage').textContent,/Google 登入未完成/);
    await app.el('googleLoginBtn').handlers.click();app.setIdentity({user:{id:'google-user',name:'Rider'}});
    app.events.get('message')({origin:'https://worker.test',source:app.popup,data:'accident-auth-return'});await flush();assert.equal(app.calls.filter(c=>c==='enter').length,1);
});
test('cancelled Google popup removes its callback listener before the next attempt',async()=>{
    const app=await setup();await app.el('googleLoginBtn').handlers.click();app.popup.close();await app.timers.get(1)();assert.equal(app.events.size,0);assert.equal(app.timers.size,0);assert.equal(app.el('authSubmitBtn').disabled,false);
});
