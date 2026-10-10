const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(options={}){
    const elements=new Map(),events=new Map(),timers=new Map(),calls=[];
    let identity=options.identity||null,blocked=false,socialUrl='https://accounts.google.com/oauth';
    const el=id=>{
        if(!elements.has(id))elements.set(id,{value:'',hidden:false,style:{},attributes:{},handlers:{},
            addEventListener(name,fn){this.handlers[name]=fn;},setAttribute(name,value){this.attributes[name]=value;},reportValidity(){return true;},focus(){}});
        return elements.get(id);
    };
    el('authEmail').value='rider@example.invalid';el('authPassword').value='test-password-long';el('authPasswordConfirm').value='test-password-long';el('splashVoiceSelect').value='zh';
    el('authContinue').hidden=true;
    const popup={closed:false,location:{replace(url){popup.url=url;}},close(){this.closed=true;}};
    const context={document:{getElementById:el},location:{href:options.returned?'https://worker.test/?auth_return=1':'https://worker.test/',origin:'https://worker.test',pathname:'/',hash:'',assign(url){calls.push('redirect');context.redirect=url;}},history:{replaceState(){calls.push('clear-return');}},API_BASE_URL:'https://worker.test',URL,AbortSignal,Promise,Date,
        open(){popup.closed=false;return popup;},setInterval(fn){timers.set(1,fn);return 1;},clearInterval(id){timers.delete(id);},
        addEventListener(name,fn){events.set(name,fn);},removeEventListener(name,fn){if(events.get(name)===fn)events.delete(name);},
        changeVoicePack(){},prepareVoiceFromGesture(){calls.push('voice');return Promise.resolve(true);},forceStartSystem(){calls.push('enter');},loadUserReports(){},stopTracking(){calls.push('stop-gps');},stopVoicePlayback(){calls.push('stop-voice');},
        async fetch(url,requestOptions){const route=url.split('/api/auth/')[1];calls.push(route);
            if(route==='config')return Response.json({emailEnabled:true,googleEnabled:true,signupCodeEnabled:options.signupEnabled!==false});
            if(route==='signup-code')return Response.json({challenge:'isolated-challenge',resendAfter:60});
            if(route==='get-session')return Response.json(identity);
            if(route==='sign-out'){identity=null;return Response.json({success:true});}
            if(route==='sign-in/social')return Response.json({url:socialUrl});
            if(blocked)return Response.json({code:'INVALID_EMAIL_OR_PASSWORD'},{status:401});
            identity={user:{id:'fixture-user',name:'Rider'}};return Response.json({user:identity.user});
        }
    };
    context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../JS/auth.js'),'utf8'),context);await flush();
    return {context,el,calls,events,timers,popup,setIdentity(value){identity=value;},setSocialUrl(value){socialUrl=value;},block(){blocked=true;},submit(){return el('authForm').handlers.submit({preventDefault(){}});}};
}
test('registration checks confirmation and primes voice before the first network await',async()=>{
    const app=await setup();app.el('authRegisterTab').handlers.click();
    app.el('authPasswordConfirm').value='different';await app.submit();assert.match(app.el('authMessage').textContent,/密碼不同/);assert.ok(!app.calls.includes('sign-up/email'));
    app.el('authPasswordConfirm').value=app.el('authPassword').value;app.calls.length=0;await app.submit();
    assert.deepEqual(app.calls,['signup-code']);assert.ok(!app.calls.includes('enter'));assert.equal(app.el('signupCodeGroup').hidden,false);assert.equal(app.el('authEmail').disabled,true);assert.equal(app.el('authPassword').minLength,8);
    app.el('signupCode').value='123456';app.calls.length=0;await app.submit();assert.deepEqual(app.calls.slice(0,3),['voice','sign-up/email','get-session']);assert.ok(app.calls.includes('enter'));
    assert.equal(app.el('authPassword').value,'');assert.equal(app.context.currentAccount.id,'fixture-user');
    await app.el('logoutBtn').handlers.click();assert.equal(app.context.currentAccount,null);assert.ok(app.calls.includes('stop-gps'));assert.ok(app.calls.includes('stop-voice'));
});
test('invalid credentials never open the map and forgot password does not send a request',async()=>{
    const app=await setup();app.block();await app.submit();assert.ok(!app.calls.includes('enter'));assert.match(app.el('authMessage').textContent,/Email 或密碼不正確/);
    const before=app.calls.length;app.el('forgotPasswordBtn').handlers.click();assert.equal(app.el('forgotPasswordNote').hidden,false);assert.equal(app.calls.length,before);
});

test('a rejected signup code retains the verification step; leaving it clears the password',async()=>{
    const app=await setup();app.el('authRegisterTab').handlers.click();await app.submit();
    const fetch=app.context.fetch;app.context.fetch=async(url,options)=>url.endsWith('/sign-up/email')?Response.json({error:'invalid_signup_code'},{status:400}):fetch(url,options);
    app.el('signupCode').value='000000';await app.submit();
    assert.equal(app.el('signupCodeGroup').hidden,false);assert.equal(app.el('authEmail').disabled,true);assert.ok(!app.calls.includes('enter'));assert.match(app.el('authMessage').textContent,/驗證碼不正確/);
    await app.el('signupCodeResend').handlers.click();assert.equal(app.calls.filter(x=>x==='signup-code').length,1);
    app.el('authLoginTab').handlers.click();assert.equal(app.el('authPassword').value,'');assert.equal(app.el('authEmail').disabled,false);assert.equal(app.el('signupCodeGroup').hidden,true);
});

test('registration cannot bypass an unavailable signup mail service',async()=>{
    const app=await setup({signupEnabled:false});app.el('authRegisterTab').handlers.click();app.calls.length=0;await app.submit();
    assert.deepEqual(app.calls,[]);assert.match(app.el('authMessage').textContent,/暫時無法使用/);assert.equal(app.el('signupCodeGroup').hidden,true);
});
test('Google redirects only to Google and a forged return never opens the map',async()=>{
    const app=await setup();await app.el('googleLoginBtn').handlers.click();
    assert.equal(app.context.redirect,'https://accounts.google.com/oauth');assert.ok(!app.calls.includes('enter'));
    const evil=await setup();evil.setSocialUrl('https://evil.test/oauth');await evil.el('googleLoginBtn').handlers.click();assert.equal(evil.context.redirect,undefined);assert.equal(evil.el('authSubmitBtn').disabled,false);
    const forged=await setup({returned:true});assert.ok(!forged.calls.includes('enter'));assert.equal(forged.el('authContinue').hidden,true);assert.match(forged.el('authMessage').textContent,/Google 登入未完成/);
});
test('verified Google return requires a fresh gesture and rechecks session before voice and map entry',async()=>{
    const app=await setup({returned:true,identity:{user:{id:'google-user',name:'Rider'}}});
    assert.equal(app.el('authForm').hidden,true);assert.equal(app.el('authContinue').hidden,false);assert.ok(!app.calls.includes('enter'));assert.match(app.el('authTitle').textContent,/Google 登入成功/);
    app.calls.length=0;await app.el('continueAccountBtn').handlers.click();assert.deepEqual(app.calls.slice(0,3),['voice','get-session','enter']);
    await app.el('logoutBtn').handlers.click();assert.equal(app.el('authTitle').textContent,'歡迎回來');assert.equal(app.el('authForm').hidden,false);
    const expired=await setup({returned:true,identity:{user:{id:'google-user'}}});expired.setIdentity(null);await expired.el('continueAccountBtn').handlers.click();assert.ok(!expired.calls.includes('enter'));assert.equal(expired.el('authForm').hidden,false);
});
test('a transient Continue request failure retains the signed-in welcome and permits retry without bypassing session verification',async()=>{
    const app=await setup({identity:{user:{id:'google-user',name:'Rider'}}}),fetch=app.context.fetch;
    app.context.fetch=async()=>{throw new TypeError('Failed to fetch');};
    await app.el('continueAccountBtn').handlers.click();
    assert.equal(app.el('authContinue').hidden,false);assert.equal(app.el('authForm').hidden,true);
    assert.equal(app.el('continueAccountBtn').disabled,false);assert.ok(!app.calls.includes('enter'));
    assert.match(app.el('authMessage').textContent,/再按一次繼續/);assert.doesNotMatch(app.el('authMessage').textContent,/Failed to fetch/);
    app.context.fetch=fetch;app.calls.length=0;await app.el('continueAccountBtn').handlers.click();
    assert.deepEqual(app.calls.slice(0,3),['voice','get-session','enter']);assert.equal(app.el('authMessage').textContent,'');
});
