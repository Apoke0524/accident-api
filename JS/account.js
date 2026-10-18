(function(root){
    const el=id=>document.getElementById(id),dialog=el('accountDialog'),form=el('profileForm');
    const fields={nickname:'profileNickname',commuteOut:'profileCommuteOut',commuteBack:'profileCommuteBack',motorcycleBrand:'profileBrand',motorcycleModel:'profileModel'};
    const catalog=root.MotorcycleCatalog||{brands:[],models:[]};
    const generations=root.MotorcycleGenerations;
    const modelOrder=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
    let revision=0,identityRevision=0,photoRevision=0,loading=false,saving=false,processing=false;
    let savedAvatar='',draftAvatar=null,draftUrl='',identityId='',profileEpoch=0,profileSnapshot=null,profilePromise=null;
    let selectedMotorcycle='',pendingFuelSelection='';
    function controls(){
        const busy=loading||saving||processing;el('saveProfileBtn').disabled=busy;
        for(const id of [...Object.values(fields),'profileAge','chooseAvatarBtn','removeAvatarBtn','profileFuelOption','profileFuelEconomy'])el(id).disabled=busy;
        el('profileModel').disabled=busy||!el('profileBrand').value;
        el('profileFuelOption').disabled=busy||!root.FuelEconomy?.catalog||!el('profileModel').value;
        el('profileFuelEconomy').disabled=busy||!el('profileModel').value;
    }
    function showPhoto(id,url){
        const image=el(id);image.hidden=true;image.onload=()=>{image.hidden=false;};image.onerror=()=>{image.hidden=true;};
        if(url)image.src=url;else image.removeAttribute('src');
    }
    function avatarUrl(data){return data.hasAvatar?API_BASE_URL+'/api/profile/avatar?v='+encodeURIComponent(data.avatarVersion||''):'';}
    function renderDraft(){showPhoto('profilePhoto',draftAvatar===false?'':draftUrl||savedAvatar);el('removeAvatarBtn').hidden=!(draftUrl||(savedAvatar&&draftAvatar!==false));}
    function clearDraft(){photoRevision++;if(draftUrl)URL.revokeObjectURL(draftUrl);draftAvatar=null;draftUrl='';el('profileAvatarFile').value='';processing=false;}
    function commitAvatar(data){identityRevision++;savedAvatar=avatarUrl(data);if(profileSnapshot)Object.assign(profileSnapshot.data,{hasAvatar:data.hasAvatar,avatarVersion:data.avatarVersion});showPhoto('accountPhoto',savedAvatar);renderDraft();}
    function identity(user){
        el('accountName').textContent=user?.name||'我的帳號';el('accountEmail').textContent=user?.email||'';
        const initial=[...(user?.name||'人').trim()][0]?.toUpperCase()||'人';
        el('accountInitial').textContent=initial;el('profileInitial').textContent=initial;
        root.refreshModerationAccess?.(user);
        root.refreshReportHistoryAccess?.(user);
    }
    async function request(path,options={}){
        const response=await fetch(API_BASE_URL+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000),...options});
        if(!response.ok)throw Error(response.status===401?'登入已失效，請重新登入。':response.status===400?'請確認暱稱、時間、車齡與照片。':'設定暫時無法儲存或讀取，請稍後重試。');
        return response.json();
    }
    const profile=body=>request('/api/profile',body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    function rememberProfile(account,data){profileSnapshot={account,data,at:Date.now()};root.BikePreferences?.write(account,data);if(typeof CustomEvent!=='undefined')root.dispatchEvent?.(new CustomEvent('fuel-preferences-changed'));}
    function readProfile(account){
        if(profileSnapshot?.account===account&&Date.now()-profileSnapshot.at<60000)return Promise.resolve(profileSnapshot.data);
        if(profilePromise?.account===account)return profilePromise.promise;
        const epoch=profileEpoch,promise=profile().then(data=>{if(epoch===profileEpoch&&root.currentAccount?.id===account)rememberProfile(account,data);return data;});
        profilePromise={account,promise};promise.then(()=>{if(profilePromise?.promise===promise)profilePromise=null;},()=>{if(profilePromise?.promise===promise)profilePromise=null;});return promise;
    }
    root.refreshAccount=user=>{
        identity(user);const id=user?.id||'';
        if(id===identityId)return;
        identityId=id;const token=++identityRevision;savedAvatar='';showPhoto('accountPhoto','');
        if(id)readProfile(id).then(data=>{if(token===identityRevision&&root.currentAccount?.id===id){savedAvatar=avatarUrl(data);showPhoto('accountPhoto',savedAvatar);}}).catch(()=>{});
    };
    root.closeAccount=()=>{revision++;root.GenerationPicker?.cancel();clearDraft();selectedMotorcycle='';pendingFuelSelection='';dialog.close();form.reset();el('profileMessage').textContent='';
        if(!root.currentAccount){identityRevision++;profileEpoch++;profileSnapshot=null;profilePromise=null;identityId='';savedAvatar='';showPhoto('accountPhoto','');showPhoto('profilePhoto','');}
        identity(root.currentAccount);renderDraft();
    };
    function option(select,value,label){const item=document.createElement('option');item.value=value;item.textContent=label;select.append(item);}
    function setChoices(select,choices,value,prompt){
        select.replaceChildren();option(select,'',prompt);
        for(const choice of choices)option(select,choice,choice);
        if(value&&!choices.includes(value))option(select,value,value+'（原設定）');
        select.value=value||'';
    }
    function fuelDetails(){
        const entry=root.FuelEconomy?.catalog?.entries.find(e=>e.id===el('profileFuelOption').value);
        const note=el('profileFuelEvidence');note.replaceChildren();
        if(!entry){note.textContent='請依車身或手冊的型式確認，不由車齡自動套用；也可直接填個人油耗。';return;}
        note.textContent=entry.testModel+' · '+entry.displacementCc+' cc · '+entry.fuelEconomyKmL+' km/L（官方測試）\n'+entry.variantLabel+'。年份與配備請自行核對。';
        const link=document.createElement('a');link.textContent=' 查看官方依據 ↗';link.href=entry.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';note.append(link);
    }
    function fuelOptions(data){
        const selected=data?.fuelOptionId??(pendingFuelSelection||el('profileFuelOption').value);
        pendingFuelSelection=root.FuelEconomy?.catalog?'':selected;
        const list=root.FuelEconomy?.catalog?root.FuelEconomy.options(root.FuelEconomy.catalog,{motorcycleBrand:el('profileBrand').value,motorcycleModel:selectedMotorcycle||el('profileModel').value}):[];
        el('profileFuelOption').replaceChildren();option(el('profileFuelOption'),'','不確定／尚未設定');
        for(const item of list)option(el('profileFuelOption'),item.id,item.testModel+' · '+item.fuelEconomyKmL+' km/L');
        el('profileFuelOption').value=list.some(item=>item.id===selected)?selected:'';
        if(data)el('profileFuelEconomy').value=data.fuelEconomyKmL??'';
        fuelDetails();controls();
    }
    el('profileFuelOption').addEventListener('change',()=>{pendingFuelSelection='';fuelDetails();});
    root.FuelEconomy?.ready.then(()=>fuelOptions());
    function models(value=''){selectedMotorcycle=value;const bike=generations?.resolve(el('profileBrand').value,value);setChoices(el('profileModel'),catalog.models.filter(m=>m.brand===el('profileBrand').value).map(m=>m.name).sort(modelOrder.compare),bike?.group.model||value,el('profileBrand').value?'選擇車型':'先選擇品牌');motorcycle();controls();}
    function motorcycle(){
        const model=catalog.models.find(m=>m.brand===el('profileBrand').value&&m.name===el('profileModel').value);
        const bike=generations?.resolve(el('profileBrand').value,selectedMotorcycle),image=bike?.confirmed?bike.choice.image:bike?.deferred?'':model?.image;
        el('profileMotorcyclePlaceholder').toggleAttribute('hidden',Boolean(image));el('profileMotorcyclePhoto').hidden=!image;
        el('profileMotorcyclePhoto').toggleAttribute('data-transparent',Boolean(bike?.confirmed?bike.choice.transparent:model?.transparent));
        if(image){el('profileMotorcyclePhoto').src=image;el('profileMotorcyclePhoto').alt=(bike?bike.group.name+' '+(bike.choice?.label||'參考車圖'):model.brand+' '+model.name);}
    }
    el('profileMotorcyclePhoto').addEventListener('error',()=>{el('profileMotorcyclePhoto').hidden=true;el('profileMotorcyclePlaceholder').removeAttribute('hidden');});
    el('profileBrand').addEventListener('change',()=>{models();fuelOptions({fuelOptionId:'',fuelEconomyKmL:null});});el('profileModel').addEventListener('change',()=>{selectedMotorcycle=el('profileModel').value;motorcycle();fuelOptions({fuelOptionId:'',fuelEconomyKmL:null});});
    el('chooseAvatarBtn').addEventListener('click',()=>{if(!loading&&!saving&&!processing)el('profileAvatarFile').click();});
    el('removeAvatarBtn').addEventListener('click',()=>{clearDraft();draftAvatar=false;renderDraft();controls();el('profileMessage').textContent='儲存後將恢復文字頭貼。';});
    el('profileAvatarFile').addEventListener('change',async()=>{
        const file=el('profileAvatarFile').files?.[0];if(!file||!root.currentAccount||loading||saving)return;
        const token=revision,photo=++photoRevision,account=root.currentAccount.id;
        processing=true;controls();el('profileMessage').textContent='正在準備頭貼…';
        try{
            const blob=await root.AvatarProcessing.prepare(file);
            if(token!==revision||photo!==photoRevision||root.currentAccount?.id!==account)return;
            if(draftUrl)URL.revokeObjectURL(draftUrl);draftAvatar=blob;draftUrl=URL.createObjectURL(blob);renderDraft();
            el('profileMessage').textContent='頭貼將裁成正方形；按儲存設定後套用。';
        }catch(error){if(token===revision&&photo===photoRevision)el('profileMessage').textContent=error.message;}
        finally{if(token===revision&&photo===photoRevision){processing=false;el('profileAvatarFile').value='';controls();}}
    });
    el('accountAvatar').addEventListener('click',async()=>{
        if(!root.currentAccount)return;clearDraft();pendingFuelSelection='';form.reset();identity(root.currentAccount);
        const cached=root.BikePreferences?.read(root.currentAccount.id);
        setChoices(el('profileBrand'),catalog.brands,cached?.motorcycleBrand||'','選擇品牌');models(cached?.motorcycleModel||'');el('profileAge').value=cached?.motorcycleAge??'';renderDraft();dialog.showModal();
        const token=++revision,account=root.currentAccount.id;loading=true;controls();el('profileMessage').textContent='正在讀取設定…';
        try{
            const data=await readProfile(account);if(token!==revision||root.currentAccount?.id!==account)return;
            for(const [key,id]of Object.entries(fields))if(!['motorcycleBrand','motorcycleModel'].includes(key))el(id).value=data[key]??'';
            setChoices(el('profileBrand'),catalog.brands,data.motorcycleBrand||'','選擇品牌');models(data.motorcycleModel||'');
            el('profileAge').value=data.motorcycleAge??'';fuelOptions(data);root.currentAccount.name=data.nickname;identity(root.currentAccount);commitAvatar(data);el('profileMessage').textContent='';
        }catch(error){if(token===revision)el('profileMessage').textContent=error.message;}
        finally{if(token===revision){loading=false;controls();}}
    });
    form.addEventListener('submit',async event=>{
        event.preventDefault();if(loading||saving||processing||!form.reportValidity()||!root.currentAccount)return;
        const token=revision,account=root.currentAccount.id;
        const body=Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,el(id).value.trim()]));
        body.motorcycleAge=el('profileAge').value===''?null:Number(el('profileAge').value);
        body.motorcycleModel=selectedMotorcycle||body.motorcycleModel;
        saving=true;controls();el('profileMessage').textContent='正在儲存…';let textSaved=false;
        try{
            if(generations?.needsConfirmation(body.motorcycleBrand,body.motorcycleModel)){
                el('profileMessage').textContent='請確認你的機車，確認後才會儲存。';
                const result=await root.GenerationPicker.choose({brand:body.motorcycleBrand,model:body.motorcycleModel,age:body.motorcycleAge,saving:true});
                if(token!==revision||root.currentAccount?.id!==account)return;
                if(!result){el('profileMessage').textContent='尚未儲存，設定草稿已保留。';return;}
                selectedMotorcycle=body.motorcycleModel=result.model;motorcycle();
            }
            body.fuelOptionId=el('profileFuelOption').value||'';
            body.fuelEconomyKmL=el('profileFuelEconomy').value===''?null:Number(el('profileFuelEconomy').value);
            el('profileMessage').textContent='正在儲存…';
            const data=await profile(body);if(token!==revision||root.currentAccount?.id!==account)return;
            textSaved=true;profileEpoch++;profilePromise=null;rememberProfile(account,data);root.currentAccount.name=data.nickname;identity(root.currentAccount);commitAvatar(data);
            if(draftAvatar!==null){
                const photo=await request('/api/profile/avatar',draftAvatar===false?{method:'DELETE'}:{method:'POST',headers:{'Content-Type':'image/jpeg'},body:draftAvatar});
                if(token!==revision||root.currentAccount?.id!==account)return;
                clearDraft();commitAvatar(photo);
            }
            el('profileMessage').textContent='已儲存設定。';
        }catch(error){if(token===revision)el('profileMessage').textContent=(textSaved?'文字設定已儲存；頭貼尚未儲存，可重試。 ':'')+error.message;}
        finally{if(token===revision){saving=false;controls();}}
    });
    dialog.addEventListener('close',()=>{revision++;root.GenerationPicker?.cancel();clearDraft();loading=false;saving=false;controls();});
    el('layersBtn').addEventListener('click',()=>el('map-legend').showModal());
    document.querySelectorAll('[data-close-dialog]').forEach(button=>button.addEventListener('click',()=>el(button.dataset.closeDialog).close()));
    for(const id of ['accountDialog','map-legend','status'])el(id).addEventListener('click',event=>{
        if(event.target!==el(id))return;const rect=el(id).getBoundingClientRect();
        if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)el(id).close();
    });
})(window);
