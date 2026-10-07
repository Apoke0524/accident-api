(function(root) {
    const el=id=>document.getElementById(id);
    const form=el('authForm'),message=el('authMessage');
    let mode='login',busy=false,user=null,popup=null,popupTimer=null,popupListener=null,requestGeneration=0;
    function notice(text){message.textContent=text;}
    function setBusy(value){busy=value;for(const id of ['authSubmitBtn','authLoginTab','authRegisterTab','continueAccountBtn','switchAccountBtn'])el(id).disabled=value;}
    function selectMode(next){
        if(busy)return;
        mode=next;const register=mode==='register';
        el('authLoginTab').setAttribute('aria-pressed',String(!register));el('authRegisterTab').setAttribute('aria-pressed',String(register));
        el('authTitle').textContent=register?'建立你的帳號':'歡迎回來';
        el('authSubtitle').textContent=register?'註冊後，開始使用地圖與語音提醒。':'登入帳號，開始使用地圖與語音提醒。';
        el('authSubmitBtn').textContent=register?'註冊並開啟地圖':'登入並開啟地圖';
        el('authPassword').autocomplete=register?'new-password':'current-password';
        el('authPassword').minLength=register?12:1;el('authPasswordConfirm').required=register;
        el('confirmPasswordGroup').hidden=!register;el('passwordHint').hidden=!register;notice('');
    }
    async function api(path,body){
        const response=await fetch(`${API_BASE_URL}/api/auth/${path}`,{method:body===undefined?'GET':'POST',
            credentials:'same-origin',cache:'no-store',headers:body===undefined?undefined:{'Content-Type':'application/json'},
            body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
        let data;try{data=await response.json();}catch{throw new Error('登入服務暫時無法使用，請稍後重試。');}
        if(!response.ok){
            if(response.status===429)throw new Error('嘗試次數過多，請稍後再試。');
            if(response.status===503||response.status>=500)throw new Error('登入服務暫時無法使用，請稍後重試。');
            const code=data?.code||data?.error;
            if(['USER_ALREADY_EXISTS','USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL','ACCOUNT_NOT_LINKED'].includes(code))throw new Error('此 Email 已有帳號，請使用原本的登入方式。');
            if(path==='sign-in/email')throw new Error('Email 或密碼不正確，請重新確認。');
            throw new Error('未能完成登入，請確認輸入內容後重試。');
        }
        return data;
    }
    function chooseVoice(){root.changeVoicePack?.(el('splashVoiceSelect').value);return root.prepareVoiceFromGesture?.()||Promise.resolve(false);}
    async function enter(identity,prepared){
        if(!identity?.user?.id)throw new Error('未能確認登入狀態，請重新登入。');
        user=identity.user;root.currentAccount=user;
        el('accountName').textContent=user.name||'已登入';
        await prepared;
        root.forceStartSystem();
        root.loadUserReports?.();
    }
    form.addEventListener('submit',async event=>{
        event.preventDefault();if(busy||!form.reportValidity())return;
        if(mode==='register'&&el('authPassword').value!==el('authPasswordConfirm').value){notice('兩次輸入的密碼不同，請再確認一次。');return;}
        const prepared=chooseVoice(); // Run before any await while this click is still a user gesture.
        setBusy(true);notice(mode==='register'?'正在建立帳號…':'正在登入…');
        const email=el('authEmail').value.trim().toLowerCase(),password=el('authPassword').value;
        try{
            await api(mode==='register'?'sign-up/email':'sign-in/email',{email,password,...(mode==='register'?{name:email.split('@')[0]}:{})});
            const identity=await api('get-session');
            el('authPassword').value='';el('authPasswordConfirm').value='';
            await enter(identity,prepared);notice('');
        }catch(error){notice(error.name==='TimeoutError'?'連線逾時；若剛註冊，可稍後改用登入確認。':error.message||'連線失敗，請稍後再試。');}
        finally{setBusy(false);}
    });
    el('authLoginTab').addEventListener('click',()=>selectMode('login'));
    el('authRegisterTab').addEventListener('click',()=>selectMode('register'));
    el('togglePasswordBtn').addEventListener('click',()=>{
        const show=el('authPassword').type==='password';el('authPassword').type=show?'text':'password';
        el('togglePasswordBtn').textContent=show?'隱藏':'顯示';el('togglePasswordBtn').setAttribute('aria-label',show?'隱藏密碼':'顯示密碼');el('togglePasswordBtn').setAttribute('aria-pressed',String(show));
    });
    el('forgotPasswordBtn').addEventListener('click',()=>{el('forgotPasswordNote').hidden=false;});
    async function logout(){
        if(busy)return;setBusy(true);
        try{await api('sign-out',{});root.stopTracking?.();root.stopVoicePlayback?.();user=null;root.currentAccount=null;root.systemStarted=false;
            root.welcomeVoiceDone=false;el('main-app').style.visibility='hidden';el('main-app').style.pointerEvents='none';el('splash-screen').style.display='flex';el('splash-screen').style.opacity='1';
            el('authContinue').hidden=true;form.hidden=false;el('authPassword').value='';el('authPasswordConfirm').value='';notice('已登出。');
            el('reportForm')?.reset?.();el('enableVoiceBtn').hidden=true;
            root.ReportTransport?.reset();root.loadUserReports?.();
        }catch(error){notice(error.message);el('accountName').textContent='登出失敗，請重試';}
        finally{setBusy(false);}
    }
    el('logoutBtn').addEventListener('click',logout);el('switchAccountBtn').addEventListener('click',logout);
    el('continueAccountBtn').addEventListener('click',async()=>{
        if(busy)return;const prepared=chooseVoice();setBusy(true);
        try{await enter(await api('get-session'),prepared);}catch(error){notice(error.message);el('authContinue').hidden=true;form.hidden=false;}
        finally{setBusy(false);}
    });
    el('enableVoiceBtn').addEventListener('click',()=>{
        root.playWarningVoice('hello',{onFinished:()=>{root.welcomeVoiceDone=true;}}).then(ok=>{el('enableVoiceBtn').hidden=ok;});
    });
    root.onVoiceBlocked=()=>{el('enableVoiceBtn').hidden=false;};
    function finishPopup(){
        if(popupTimer)clearInterval(popupTimer);popupTimer=null;
        if(popupListener)root.removeEventListener('message',popupListener);popupListener=null;
        popup?.close();popup=null;
    }
    el('googleLoginBtn').addEventListener('click',async()=>{
        if(busy)return;const prepared=chooseVoice();
        popup=root.open('about:blank','accident-google-login','popup,width=480,height=680');
        if(!popup){notice('登入視窗未能開啟，請允許此網站開啟彈出視窗後重試。');return;}
        setBusy(true);notice('請在 Google 視窗完成登入…');
        const generation=++requestGeneration;
        const loginPopup=popup;
        let finishing=false;
        async function confirmReturn(){
            if(finishing||generation!==requestGeneration)return;finishing=true;finishPopup();
            try{const identity=await api('get-session');if(!identity?.user)throw new Error('Google 登入未完成，請使用原本的登入方式或重試。');await enter(identity,prepared);notice('');}
            catch(error){notice(error.message);}finally{setBusy(false);}
        }
        try{
            const callback=new URL(location.href);callback.search='?auth_return=1';callback.hash='';
            const data=await api('sign-in/social',{provider:'google',callbackURL:callback.href,errorCallbackURL:callback.href,disableRedirect:true});
            if(!data.url||new URL(data.url).origin!=='https://accounts.google.com')throw new Error('Google 登入暫時無法使用。');
            popup.location.replace(data.url);const started=Date.now();
            popupTimer=setInterval(async()=>{
                if(generation!==requestGeneration)return;
                if(loginPopup.closed){await confirmReturn();}
                else if(Date.now()-started>180000&&!finishing){finishing=true;finishPopup();setBusy(false);notice('Google 登入等候逾時，請重新嘗試。');}
            },800);
            popupListener=event=>{
                if(event.origin!==location.origin||event.source!==loginPopup||event.data!=='accident-auth-return')return;
                confirmReturn();
            };
            root.addEventListener('message',popupListener);
        }catch(error){finishing=true;finishPopup();setBusy(false);notice(error.message);}
    });
    async function initialise(){
        if(new URL(location.href).searchParams.has('auth_return')&&root.opener){root.opener.postMessage('accident-auth-return',location.origin);root.close();return;}
        selectMode('login');
        try{const config=await api('config');el('googleLoginBtn').disabled=!config.googleEnabled;
            el('googleHint').textContent=config.googleEnabled?'使用 Google 即可登入或建立帳號。':'Google 登入尚在設定中，目前可使用 Email。';
            if(!config.emailEnabled){notice('登入服務尚在設定中，請稍後再試。');return;}
            const identity=await api('get-session');if(identity?.user){user=identity.user;form.hidden=true;el('authContinue').hidden=false;el('authCurrentName').textContent=`${user.name||'你的帳號'}，歡迎回來。`;}
        }catch(error){el('googleHint').textContent='暫時無法確認 Google 登入，請重新整理。';notice(error.message);}
    }
    initialise();
})(window);
