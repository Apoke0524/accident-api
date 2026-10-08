(function(root){
    const el=id=>document.getElementById(id),dialog=el('accountDialog'),form=el('profileForm');
    const fields={nickname:'profileNickname',commuteOut:'profileCommuteOut',commuteBack:'profileCommuteBack',motorcycleBrand:'profileBrand',motorcycleModel:'profileModel'};
    let revision=0,loading=false,saving=false;
    function controls(){el('saveProfileBtn').disabled=loading||saving;for(const id of Object.values(fields))el(id).disabled=loading||saving;}
    function identity(user){
        el('accountName').textContent=user?.name||'我的帳號';el('accountEmail').textContent=user?.email||'';
        el('accountInitial').textContent=[...(user?.name||'人').trim()][0]?.toUpperCase()||'人';
        root.refreshModerationAccess?.(user);
    }
    root.refreshAccount=identity;
    root.closeAccount=()=>{revision++;dialog.close();form.reset();el('profileMessage').textContent='';identity(null);};
    async function profile(body){
        const response=await fetch(`${API_BASE_URL}/api/profile`,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',
            headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
        if(!response.ok)throw new Error(response.status===401?'登入已失效，請重新登入。':response.status===400?'請確認暱稱、時間與機車資料。':'設定暫時無法儲存或讀取，請稍後重試。');
        return response.json();
    }
    el('accountAvatar').addEventListener('click',async()=>{
        if(!root.currentAccount)return;
        identity(root.currentAccount);dialog.showModal();
        const token=++revision,account=root.currentAccount.id;
        loading=true;controls();el('profileMessage').textContent='正在讀取設定…';
        try{const data=await profile();if(token!==revision||root.currentAccount?.id!==account)return;
            for(const [key,id]of Object.entries(fields))el(id).value=data[key]||'';
            root.currentAccount.name=data.nickname;identity(root.currentAccount);el('profileMessage').textContent='';
        }catch(error){if(token===revision)el('profileMessage').textContent=error.message;}
        finally{if(token===revision){loading=false;controls();}}
    });
    form.addEventListener('submit',async event=>{
        event.preventDefault();if(loading||saving||!form.reportValidity()||!root.currentAccount)return;
        const token=revision,account=root.currentAccount.id;
        const body=Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,el(id).value.trim()]));
        saving=true;controls();el('profileMessage').textContent='正在儲存…';
        try{const data=await profile(body);if(token!==revision||root.currentAccount?.id!==account)return;
            root.currentAccount.name=data.nickname;identity(root.currentAccount);el('profileMessage').textContent='已儲存設定。';
        }catch(error){if(token===revision)el('profileMessage').textContent=error.message;}
        finally{if(token===revision){saving=false;controls();}}
    });
    dialog.addEventListener('close',()=>{revision++;loading=false;saving=false;controls();});
    el('layersBtn').addEventListener('click',()=>el('map-legend').showModal());
    document.querySelectorAll('[data-close-dialog]').forEach(button=>button.addEventListener('click',()=>el(button.dataset.closeDialog).close()));
    for(const id of ['accountDialog','map-legend','status'])el(id).addEventListener('click',event=>{
        if(event.target!==el(id))return;const rect=el(id).getBoundingClientRect();
        if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)el(id).close();
    });
})(window);
