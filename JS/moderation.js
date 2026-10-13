(function(root){
    const el=id=>document.getElementById(id),dialog=el('moderationDialog'),button=el('moderationBtn');
    let accountId=null,revision=0,access=null;
    async function api(path,body){
        const response=await fetch(`${API_BASE_URL}/api/moderation/${path}`,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
            headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(25000)});
        if(!response.ok)throw new Error(response.status===401?'請重新登入。':response.status===403?'此帳號沒有通報管理權限。':'操作失敗，請稍後重試。');
        return response.json();
    }
    root.refreshModerationAccess=user=>{
        if(!user){accountId=null;access=null;revision++;button.hidden=true;dialog.close();el('moderationList').replaceChildren();return;}
        if(accountId===user.id&&access)return;
        accountId=user.id;button.hidden=true;const token=++revision;
        access=api('access').then(result=>{if(token===revision)button.hidden=!result.canModerate;}).catch(()=>{if(token===revision)access=null;});
    };
    async function load(){
        const token=revision;el('moderationMessage').textContent='正在讀取通報…';
        try{
            const rows=await api('reports');if(token!==revision)return;
            if(!Array.isArray(rows))throw new Error('通報資料暫時無法讀取。');
            const cards=rows.map(row=>{
                const card=document.createElement('article');card.className='moderation-card';
                const title=document.createElement('h3');const expired=!row.expiresAt||Date.parse(row.expiresAt)<=Date.now();title.textContent=`#${row.id} ${row.type} · ${row.status==='pending'?'待審核':row.status==='resolved'?'已下架':expired?'已到期':'顯示中'}`;
                const description=document.createElement('p');description.textContent=row.description||'未補充說明';
                const reason=document.createElement('textarea');reason.maxLength=500;reason.placeholder='請填寫下架或恢復原因';reason.setAttribute('aria-label',`通報 ${row.id} 管理原因`);
                const action=document.createElement('button');action.type='button';const restoring=row.status!=='active',label=row.status==='pending'?'審核通過':restoring?'恢復顯示':'下架並保留';action.textContent=label;action.disabled=restoring&&expired;
                const note=document.createElement('p');note.setAttribute('role','status');let confirmed=false;
                action.addEventListener('click',async()=>{
                    if(!reason.value.trim()){note.textContent='請填寫原因。';return;}
                    if(!confirmed){confirmed=true;action.textContent=`確認${label}`;note.textContent=restoring?'恢復後票數重新計算，原紀錄保留。':'下架後不會顯示或提醒，紀錄與照片保留。';return;}
                    action.disabled=true;reason.disabled=true;
                    try{const result=await api(`reports/${row.id}/${restoring?'restore':'resolve'}`,{reason:reason.value.trim()});
                        if(token!==revision)return;
                        if(result.status!==(restoring?'active':'resolved'))throw new Error('無法確認結果，請重試。');
                        await load();void loadUserReports();
                    }catch(error){if(token===revision){note.textContent=error.message;action.disabled=false;reason.disabled=false;}}
                });
                card.append(title,description,reason,action,note);return card;
            });
            el('moderationList').replaceChildren(...cards);el('moderationMessage').textContent=rows.length?'':'目前沒有通報。';
        }catch(error){if(token===revision)el('moderationMessage').textContent=error.message;}
    }
    button.addEventListener('click',()=>{el('accountDialog').close();dialog.showModal();void load();});
    dialog.addEventListener('close',()=>el('moderationList').replaceChildren());
})(window);
