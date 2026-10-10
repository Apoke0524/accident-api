(function(root) {
    const el=id=>document.getElementById(id);
    const form=el('authForm'),message=el('authMessage');
    let mode='login',busy=false,user=null;
    function notice(text){message.textContent=text;}
    function setBusy(value){busy=value;for(const id of ['authSubmitBtn','authLoginTab','authRegisterTab','continueAccountBtn','switchAccountBtn'])el(id).disabled=value;}
    function selectMode(next,allowBusy=false){
        if(busy&&!allowBusy)return;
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
        root.refreshAccount?.(user);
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
    el('forgotPasswordBtn').addEventListener('click',()=>{if(root.AccountSecurity)root.AccountSecurity.requestReset(el('authEmail').value);else el('forgotPasswordNote').hidden=false;});
    async function logout(){
        if(busy)return;setBusy(true);
        try{await api('sign-out',{});root.stopTracking?.();root.stopVoicePlayback?.();user=null;root.currentAccount=null;root.systemStarted=false;
            root.welcomeVoiceDone=false;el('main-app').style.visibility='hidden';el('main-app').style.pointerEvents='none';el('splash-screen').style.display='flex';el('splash-screen').style.opacity='1';
            el('authContinue').hidden=true;form.hidden=false;el('authPassword').value='';el('authPasswordConfirm').value='';selectMode('login',true);notice('已登出。');
            el('reportForm')?.reset?.();el('enableVoiceBtn').hidden=true;
            root.ReportTransport?.reset();root.loadUserReports?.();
            root.closeAccount?.();
        }catch(error){notice(error.message);el('profileMessage')&&(el('profileMessage').textContent='登出失敗，請稍後重試。');}
        finally{setBusy(false);}
    }
    el('logoutBtn').addEventListener('click',logout);el('switchAccountBtn').addEventListener('click',logout);
    el('continueAccountBtn').addEventListener('click',async()=>{
        if(busy)return;const prepared=chooseVoice();setBusy(true);
        try{
            const identity=await api('get-session');
            if(!identity?.user?.id){notice('登入已失效，請重新登入。');el('authContinue').hidden=true;form.hidden=false;return;}
            await enter(identity,prepared);notice('');
        }catch{notice('連線未完成，請再按一次繼續。');}
        finally{setBusy(false);}
    });
    el('enableVoiceBtn').addEventListener('click',()=>{
        root.playWarningVoice('hello',{onFinished:()=>{root.welcomeVoiceDone=true;}}).then(ok=>{el('enableVoiceBtn').hidden=ok;});
    });
    root.onVoiceBlocked=()=>{el('enableVoiceBtn').hidden=false;};
    el('googleLoginBtn').addEventListener('click',async()=>{
        if(busy)return;
        // A redirect works in mobile/in-app browsers without a popup. The return page
        // requires a fresh Continue gesture to enable sound in the new document.
        chooseVoice();setBusy(true);notice('正在前往 Google 登入…');
        try{
            const callback=new URL(location.href);callback.search='?auth_return=1';callback.hash='';
            const data=await api('sign-in/social',{provider:'google',callbackURL:callback.href,errorCallbackURL:callback.href,disableRedirect:true});
            if(!data.url||new URL(data.url).origin!=='https://accounts.google.com')throw new Error('Google 登入暫時無法使用。');
            location.assign(data.url);
        }catch(error){setBusy(false);notice(error.message);}
    });
    async function initialise(){
        const returned=new URL(location.href).searchParams.has('auth_return');
        if(returned)root.history.replaceState(null,'',location.pathname+location.hash);
        selectMode('login');
        try{const config=await api('config');el('googleLoginBtn').disabled=!config.googleEnabled;
            el('googleHint').textContent=config.googleEnabled?'使用 Google 即可登入或建立帳號。':'Google 登入尚在設定中，目前可使用 Email。';
            if(!config.emailEnabled){notice('登入服務尚在設定中，請稍後再試。');return;}
            const identity=await api('get-session');if(identity?.user){user=identity.user;form.hidden=true;el('authContinue').hidden=false;el('authCurrentName').textContent=`${user.name||'你的帳號'}，歡迎回來。`;
                if(returned){el('authTitle').textContent='Google 登入成功';el('authSubtitle').textContent='點「繼續開啟地圖」，同時啟用語音提醒。';}
            }else if(returned){notice('Google 登入未完成，請使用原本的登入方式或重試。');}
        }catch(error){el('googleHint').textContent='暫時無法確認 Google 登入，請重新整理。';notice(error.message);}
    }
    initialise();
})(window);
