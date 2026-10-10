(function(root){
    const el=id=>document.getElementById(id),dialog=el('securityDialog'),form=el('securityForm');
    let config=null,mode='request',token='',busy=false,accountRevision=0,dialogRevision=0;
    async function request(path,body){
        const response=await fetch(API_BASE_URL+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000),headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
        if(!response.ok)throw Error(response.status===429?'嘗試次數過多，請稍後再試。':response.status===503?'寄信服務尚未啟用或暫時無法使用。':response.status===401?'登入已失效，請重新登入。':'連結可能已使用或過期，請重新寄送。');
        return response.json();
    }
    const ready=request('/api/auth/config').then(data=>{config=data;return data;}).catch(()=>null);
    function state(next){busy=next;for(const id of ['securitySubmit','securityEmail','securityPassword','securityPasswordConfirm'])el(id).disabled=next;}
    function open(next,value=''){
        mode=next;token=next==='request'?'':value;dialogRevision++;state(false);form.reset();form.hidden=false;el('securitySubmit').hidden=false;el('securityDone').hidden=true;el('securityMessage').textContent='';
        el('securityEmailGroup').hidden=next!=='request';el('securityEmail').required=next==='request';el('securityEmail').value=next==='request'?value:'';
        el('securityPasswordGroup').hidden=next!=='reset';el('securityPassword').required=el('securityPasswordConfirm').required=next==='reset';
        el('securityTitle').textContent=next==='verify'?'確認你的 Email':next==='reset'?'設定新密碼':'重設密碼';
        el('securityDescription').textContent=next==='verify'?'按下確認後，完成這個 Email 的驗證；不會自動登入。':next==='reset'?'請使用 8–128 字元的密碼。完成後所有裝置會登出，請重新登入。':'僅適用 Email／密碼帳號。Google 帳號請使用 Google 登入；重設連結 15 分鐘內有效。';
        el('securitySubmit').textContent=next==='verify'?'確認 Email':next==='reset'?'儲存新密碼':'寄送重設連結';
        if(el('accountDialog').open)el('accountDialog').close();dialog.showModal();
    }
    async function refresh(){
        const revision=++accountRevision,account=root.currentAccount?.id;
        el('accountSecuritySection').hidden=true;el('sendEmailVerificationBtn').hidden=el('accountResetPasswordBtn').hidden=true;el('accountSecurityStatus').textContent='';
        if(!account)return;
        try{const data=await request('/api/account/security');if(revision!==accountRevision||account!==root.currentAccount?.id)return;
            el('accountSecuritySection').hidden=!data.passwordAccount;
            el('accountSecurityStatus').textContent=data.passwordAccount?(data.emailVerified?'Email 已驗證。':'Email 尚未驗證。'):'';
            if(data.passwordAccount&&!data.mailEnabled)el('accountSecurityStatus').textContent+=' 寄信功能待 Gmail 授權完成後啟用。';
            el('sendEmailVerificationBtn').hidden=!data.passwordAccount||data.emailVerified||!data.mailEnabled;
            el('accountResetPasswordBtn').hidden=!data.passwordAccount||!data.mailEnabled;
        }catch{if(revision===accountRevision&&account===root.currentAccount?.id)el('accountSecurityStatus').textContent='無法讀取帳號安全狀態，請重新開啟設定。';}
    }
    el('accountAvatar').addEventListener('click',()=>void refresh());
    el('accountDialog').addEventListener('close',()=>{accountRevision++;});
    el('accountResetPasswordBtn').addEventListener('click',()=>open('request',root.currentAccount?.email||''));
    el('sendEmailVerificationBtn').addEventListener('click',async()=>{
        const account=root.currentAccount?.id,email=root.currentAccount?.email;if(!account||el('sendEmailVerificationBtn').disabled)return;
        el('sendEmailVerificationBtn').disabled=true;
        try{await request('/api/auth/send-verification-email',{email});if(account===root.currentAccount?.id)el('accountSecurityStatus').textContent='驗證信已交給寄信服務，請檢查收件匣與垃圾信件。連結 30 分鐘內有效。';}
        catch(error){if(account===root.currentAccount?.id)el('accountSecurityStatus').textContent=error.message;}
        finally{el('sendEmailVerificationBtn').disabled=false;}
    });
    el('securityClose').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{dialogRevision++;token='';form.reset();state(false);});
    el('securityDone').addEventListener('click',()=>location.assign(location.origin+location.pathname));
    form.addEventListener('submit',async event=>{
        event.preventDefault();if(busy||!form.reportValidity())return;
        if(mode==='reset'&&el('securityPassword').value!==el('securityPasswordConfirm').value){el('securityMessage').textContent='兩次輸入的密碼不同，請再確認一次。';return;}
        const revision=dialogRevision;state(true);el('securityMessage').textContent='正在處理…';
        try{
            await ready;if(!config?.passwordResetEnabled)throw Error('寄信功能待 Gmail 授權完成後啟用。');
            if(mode==='request')await request('/api/auth/request-password-reset',{email:el('securityEmail').value.trim().toLowerCase()});
            else if(mode==='reset')await request('/api/auth/reset-password',{token,newPassword:el('securityPassword').value});
            else await request('/api/auth/verify-email',{token});
            if(revision!==dialogRevision)return;
            el('securityMessage').textContent=mode==='request'?'如果此 Email 有密碼帳號，我們會嘗試寄出重設信。請查看收件匣與垃圾信件；若未收到，稍後再試。':mode==='reset'?'密碼已更新，所有裝置的登入已撤銷。請使用新密碼登入。':'Email 驗證完成，請回到登入頁繼續使用。';
            if(mode!=='request'){token='';el('securityPassword').value=el('securityPasswordConfirm').value='';el('securitySubmit').hidden=true;el('securityDone').hidden=false;}
        }catch(error){if(revision===dialogRevision)el('securityMessage').textContent=error.message;}
        finally{if(revision===dialogRevision)state(false);}
    });
    root.AccountSecurity={requestReset(email=''){el('securitySubmit').hidden=false;open('request',email);}};
    const incoming=new URLSearchParams(location.hash.slice(1));
    if(incoming.has('password-reset')||incoming.has('verify-email')){
        const reset=incoming.has('password-reset'),value=incoming.get(reset?'password-reset':'verify-email')||'';
        root.history.replaceState(null,'',location.pathname+location.search); // Clear the token before user interaction or any navigation.
        if(value&&value.length<=4096)open(reset?'reset':'verify',value);
    }
})(window);
