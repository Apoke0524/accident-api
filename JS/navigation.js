(function(root) {
    const el=id=>document.getElementById(id),services=root.NavigationServices;
    let searchRequest=null,searchRevision=0,lastSearch=0,searchMarker=null;
    let destination=null,origin=null,routeRequest=null,routeRevision=0,routeLine=null,originMarker=null,picking=false;
    let routePlan=null,selectedRoute=null,preference='safe',active=false,offRouteUpdates=0,lastReplan=0,pendingReplan=false,lastNavigationPosition=null;
    let alternativeLines=[];
    function clearAlternatives(){alternativeLines.forEach(line=>line.remove());alternativeLines=[];}
    const labels={fastest:'最快',safe:'安全優先',balanced:'平衡'};
    let guidance=null,guideTimer=null,guideRevision=0,turnVoice=true,cameraContext=null,rideRoadContext=null;
    function stopGuidance(){guideRevision++;guidance=null;cameraContext=null;rideRoadContext=null;root.pauseNavigationCamera?.();if(guideTimer!==null)clearInterval(guideTimer);guideTimer=null;root.cancelNavigationVoice?.();if(el('turnBanner'))el('turnBanner').hidden=true;el('turnStepsDialog')?.close();}
    function paintGuide(value){if(!el('turnBanner')||!active)return;const language=root.getNavigationLanguage?.()==='en'?'en':'zh',location=root.getLocationStatus?.(),localizeStatus=text=>{if(language!=='en')return text;return ({'定位未獲允許':'Location permission denied','定位暫時無法取得':'Location temporarily unavailable','定位等候逾時':'Location request timed out','定位訊號中斷':'Location signal interrupted','定位誤差較大':'Location accuracy is low'})[text]||text;};if(!value.reliable&&location&&location.state!=='active')value={...value,text:localizeStatus(location.title)+' · '+(language==='en'?'Turn guidance paused':'暫停轉向提醒')};el('turnBanner').hidden=false;el('turnInstruction').textContent=value.text;el('turnDistance').textContent=value.distance||(language==='en'?'Turn guidance':'路口導航');el('turnRemaining').textContent=value.reliable?(language==='en'?'Remaining '+root.TurnGuidance.metres(value.remainingMetres,'en')+' · about '+Math.ceil(value.remainingSeconds/60)+' min':'剩餘 '+root.TurnGuidance.metres(value.remainingMetres)+' · 約 '+Math.ceil(value.remainingSeconds/60)+' 分鐘'):(language==='en'?'Turn guidance requires reliable location':'轉向提醒以可靠定位為準');
        if(!value.reliable){cameraContext=null;root.cancelNavigationVoice?.();}
        if(value.speech){const revision=guideRevision,engine=guidance;if(turnVoice&&root.playNavigationVoice)Promise.resolve(root.playNavigationVoice(value.speech.text,{isRelevant:()=>active&&turnVoice&&revision===guideRevision&&engine.isRelevant(value.speech),onInterrupted:()=>engine.speechFailed(value.speech)})).then(started=>{if(!started)engine.speechFailed(value.speech);});else engine.speechFailed(value.speech);}
        for(let i=0;i<(el('turnStepsList')?.children.length||0);i++)el('turnStepsList').children[i].setAttribute('aria-current',i===value.index?'step':'false');
    }
    root.onNavigationLocationState=state=>{if(active&&state.state!=='active')paintGuide({reliable:false,text:state.title,distance:'',speech:null});};
    function startGuidance(){stopGuidance();if(!root.TurnGuidance||!selectedRoute||!active)return;const language=root.getNavigationLanguage?.()==='en'?'en':'zh';guidance=root.TurnGuidance.create(selectedRoute,{language:()=>language});el('turnStepsList').replaceChildren();guidance.steps.forEach(s=>{const row=document.createElement('li');row.textContent=root.TurnGuidance.instruction(s,language)+' · '+root.TurnGuidance.metres(s.distance,language);el('turnStepsList').append(row);});
        const initial=lastNavigationPosition?guidance.update(lastNavigationPosition,Date.now()):null;
        paintGuide(initial||(guidance.available?{text:language==='en'?'Waiting for reliable location to start turn guidance':'等待可靠定位，準備路口導航'}:guidance.update(null)));
        guideTimer=setInterval(()=>{if(guidance?.available&&!routeRequest){const status=guidance.health();if(status)paintGuide(status);}},1000);
    }
    el('turnSteps')?.addEventListener('click',()=>el('turnStepsDialog').showModal());el('turnStepsClose')?.addEventListener('click',()=>el('turnStepsDialog').close());
    el('turnVoice')?.addEventListener('click',()=>{turnVoice=!turnVoice;if(turnVoice&&!root.prepareNavigationVoiceFromGesture?.())turnVoice=false;if(!turnVoice)root.cancelNavigationVoice?.();el('turnVoice').textContent=turnVoice?'語音開啟':'語音關閉';el('turnVoice').setAttribute('aria-pressed',String(turnVoice));});
    root.onNavigationVoiceBlocked=()=>{turnVoice=false;if(el('turnVoice')){el('turnVoice').textContent='啟用語音';el('turnVoice').setAttribute('aria-pressed','false');}};
    root.canNavigationArrive=()=>guidance?.available?guidance.canArrive():true;
    const minutes=seconds=>(seconds/60).toFixed(1);
    function predictNavigationOrigin(position,seconds=4){
        const c=position?.coords,current={lat:c?.latitude,lng:c?.longitude};
        if(!services.pointValid(current)||!Number.isFinite(c?.speed)||c.speed<1.38||!Number.isFinite(c?.heading)||c.heading<0||c.heading>=360)return current;
        const metres=Math.min(80,c.speed*seconds),bearing=c.heading*Math.PI/180,lat=current.lat*Math.PI/180;
        const next={lat:current.lat+(metres*Math.cos(bearing))/6371000*180/Math.PI,lng:current.lng+(metres*Math.sin(bearing))/(6371000*Math.max(0.2,Math.cos(lat)))*180/Math.PI};
        return services.pointValid(next)?next:current;
    }
    root.predictNavigationOrigin=predictNavigationOrigin;
    function emission(route){const fuel=root.FuelEconomy,bike=root.BikePreferences?.read(root.currentAccount?.id);return fuel?.catalog?fuel.estimate(fuel.catalog,bike,route.distance/1000):null;}
    function emissionText(value){return value?'估算 CO₂e：約 '+Math.round(value.kg*1000)+' g':'估算 CO₂e：待補油耗資料';}
    function showEmission(){if(!selectedRoute)return;const value=emission(selectedRoute);el('routeEmission').textContent=emissionText(value);el('routeEmissionDetails').hidden=!value;
        if(value)el('routeEmissionMethod').textContent='採用'+value.source+' '+value.kmL+' km/L；距離 ÷ 油耗 × 2.3210 kg CO₂e/L。汽油使用端估算，不含製造、燃料上游排放或額外怠速；實際油耗依路況不同。';}
    root.FuelEconomy?.ready.then(()=>{if(routePlan){renderChoices();choose(selectedRoute,preference,false);}});
    root.addEventListener?.('fuel-preferences-changed',()=>{if(routePlan){renderChoices();choose(selectedRoute,preference,false);}});
    root.addEventListener?.('reports-updated',()=>{
        if(!routePlan||routeRequest||!root.routingReportsReady)return;
        try{
            root.RoutePlanning.refresh(routePlan,root.routingHistory,root.routingReports);
            // Active guidance retains its chosen path even when comparison ranks change.
            if(active&&selectedRoute&&!routePlan.choices.some(c=>c.route===selectedRoute))routePlan.choices.push({route:selectedRoute,roles:[{preference,label:'導航中'}]});
            renderChoices();
            if(!active)choose(routePlan.selection[preference],preference,false);
            for(const button of el('routeChoices').children)button.setAttribute('aria-pressed',String(button.dataset.routeId===selectedRoute?.id));
        }catch{message('通報比較暫時無法更新，保留目前路線。',true);}
    });
    function sources() {
        root.pruneExpiredReports?.();
        if(!Array.isArray(root.routingHistory)||!Array.isArray(root.routingReports)||!root.routingReportsReady)throw Error('歷史資料或通報尚未完整載入，請更新資料後重試。');
        const snapshot={history:root.routingHistory,reports:root.routingReports},quality=root.RouteRisk.sources(snapshot.history,snapshot.reports).quality;
        if(quality.invalid||quality.unknown||quality.conflictingReports)throw Error('風險資料品質異常，請更新資料後重試。');
        return snapshot;
    }
    const message=(text,attention=false)=>{el('routeMessage').textContent=text;el('routeMessage').dataset.attention=String(attention);};
    function planningFeedback(busy,replanning=false){
        document.body.classList.toggle('route-planning-busy',busy);el('routePanel').setAttribute('aria-busy',String(busy));
        if(el('routeLoading'))el('routeLoading').hidden=!busy;
        if(el('routeLoadingText'))el('routeLoadingText').textContent=replanning?'正在重新規劃，請稍候':'正在規劃路線，請稍候';
        for(const id of ['routeGpsBtn','routePickBtn','routePickConfirm','routeChangeOriginBtn'])el(id).disabled=busy;
    }
    function routeDetails(open){
        const mobile=root.matchMedia?.('(max-width:768px)').matches;
        if(mobile&&el('routeInfoDialog')){document.body.classList.remove('route-details-expanded');el('routeDetailsToggle').setAttribute('aria-expanded','false');el('routeDetailsToggle').textContent='詳情';
            if(open&&selectedRoute){el('routeInfoTitle').textContent='路線詳情 · '+labels[preference];el('routeInfoSummary').textContent=minutes(selectedRoute.duration)+' 分 · '+(selectedRoute.distance/1000).toFixed(2)+' 公里 · A1:'+selectedRoute.counts.A1+' · A2:'+selectedRoute.counts.A2+' · 通報:'+selectedRoute.counts.report;
                el('routeInfoCarbon').textContent=emission(selectedRoute)?el('routeEmissionMethod').textContent+' 數值僅供參考；幾克的差異不代表實際行駛一定更省油。':'尚未設定油耗，可到個人檔案選擇車款或填入實測油耗。';el('routeInfoGoogle').href=services.googleDirections(destination,origin);el('routeInfoDialog').showModal();
            }else el('routeInfoDialog').close();return;}
        document.body.classList.toggle('route-details-expanded',open);el('routeDetailsToggle').setAttribute('aria-expanded',String(open));el('routeDetailsToggle').textContent=open?'收起詳情':'詳情';}
    el('routeInfoClose')?.addEventListener('click',()=>el('routeInfoDialog').close());
    el('routeInfoChangeOrigin')?.addEventListener('click',()=>{el('routeInfoDialog').close();el('routeChangeOriginBtn').click();});
    el('routeDetailsToggle').addEventListener('click',()=>routeDetails(el('routeDetailsToggle').getAttribute('aria-expanded')!=='true'));
    function cancelPicking(){picking=false;map.getContainer().classList.remove('pick-route-origin');document.body.classList.remove('route-origin-picking');el('routeOriginPin').hidden=true;el('routePickActions').hidden=true;el('routePickBtn').setAttribute('aria-pressed','false');}
    function cancelRequest(){routeRevision++;routeRequest?.abort();routeRequest=null;planningFeedback(false);cancelPicking();el('routeTimeDialog')?.close();el('routeStartBtn').disabled=false;}
    function directions(){el('googleDirections').href=services.googleDirections(destination,origin);}
    root.stopNavigation=function(){
        stopGuidance();
        root.RideCapture?.finish();root.RideCapture?.cancelStart();
        cancelRequest();clearAlternatives();routeLine?.remove();routeLine=null;originMarker?.remove();originMarker=null;
        destination=null;origin=null;lastNavigationPosition=null;el('routePanel').hidden=true;
        routePlan=null;selectedRoute=null;active=false;offRouteUpdates=0;pendingReplan=false;root.resetNavigationCamera?.();
        el('routeChoices').replaceChildren();el('routeStartBtn').hidden=true;el('routeOverLimitBtn').hidden=true;
        document.body.classList.remove('route-planning-open','route-navigation-active','route-choices-ready');routeDetails(false);
    };
    function drawRoute(route,fit=true) {
        routeLine?.remove();originMarker?.remove();originMarker=null;clearAlternatives();
        if(!active)for(const choice of routePlan?.choices||[]){if(choice.route.id!==route.id)alternativeLines.push(L.polyline(choice.route.coordinates.map(([lng,lat])=>[lat,lng]),{color:'#64748b',weight:4,opacity:.45,interactive:false}).addTo(map));}
        routeLine=L.polyline(route.coordinates.map(([lng,lat])=>[lat,lng]),{color:'#1764c0',weight:5,opacity:.9}).addTo(map);
        if(!active)originMarker=L.circleMarker([origin.lat,origin.lng],{radius:6,color:'#fff',weight:2,fillColor:'#1764c0',fillOpacity:1}).addTo(map).bindTooltip('規劃起點');
        if(fit){const mobile=root.matchMedia?.('(max-width:768px)').matches,bounds=routeLine.getBounds();
            for(const line of alternativeLines)bounds.extend?.(line.getBounds());
            map.fitBounds(bounds,{paddingTopLeft:mobile?[24,96]:[el('routePanel').offsetWidth+40,110],paddingBottomRight:mobile?[24,el('routePanel').offsetHeight+36]:[70,40],maxZoom:16});}
    }
    function choose(route,nextPreference,fit=true) {
        const changed=selectedRoute!==route;
        selectedRoute=route;preference=nextPreference;drawRoute(route,fit);el('routePreference').value=preference;
        showEmission();
        for(const button of el('routeChoices').children)button.setAttribute('aria-pressed',String(button.dataset.routeId===route.id));
        el('routeStartBtn').textContent=active?'結束導航':'開始導航 · '+labels[preference];
        if(active&&changed)startGuidance();
    }
    function renderChoices() {
        el('routeChoices').replaceChildren();
        for(const choice of routePlan.choices) {
            const {route,roles}=choice,button=document.createElement('button'),title=document.createElement('strong'),stats=document.createElement('span'),note=document.createElement('small');
            button.type='button';button.className='route-choice';button.dataset.routeId=route.id;
            const time=document.createElement('span');time.className='route-choice-time';time.textContent=minutes(route.duration)+' 分';
            title.append(roles.map(r=>r.label).join(' / ')+' ',time);
            const distance=document.createElement('span'),risk=document.createElement('span');distance.className='route-choice-distance';risk.className='route-choice-risk';distance.textContent=(route.distance/1000).toFixed(2)+' 公里';risk.textContent=' · A1:'+route.counts.A1+'  A2:'+route.counts.A2;stats.append(distance,risk);
            button.setAttribute('aria-label',roles.map(r=>r.label).join('／')+'，'+time.textContent+'，'+distance.textContent+'，A1 '+route.counts.A1+'，A2 '+route.counts.A2+'，民眾通報 '+route.counts.report);
            note.textContent='通報:'+route.counts.report+' · '+(route.duration===routePlan.selection.fastest.duration?'以預估抵達時間為優先':'比最快多 '+minutes(route.duration-routePlan.selection.fastest.duration)+' 分');
            const carbon=document.createElement('small'),carbonValue=emission(route);carbon.className='route-carbon';carbon.hidden=!carbonValue;carbon.textContent=carbonValue?emissionText(carbonValue):'';
            const mini=document.createElement('span');mini.className='route-choice-counts';
            for(const [label,count]of [['A1',route.counts.A1],['A2',route.counts.A2],['通報',route.counts.report]]){const item=document.createElement('span');item.textContent=label+':'+count;mini.append(item);}
            button.append(title,stats,mini,note,carbon);button.addEventListener('click',()=>{if(routeRequest)return;choose(route,roles.some(r=>r.preference===preference)?preference:roles[0].preference,!active);});
            el('routeChoices').append(button);
        }
        el('routePreferenceLabel').hidden=!routePlan.choices.some(c=>c.roles.length>1);
        el('routeEmission').hidden=true;el('routeStartBtn').hidden=false;el('routeChangeOriginBtn').hidden=false;
        el('routeOverLimitBtn').hidden=active||!routePlan.selection.overLimitOption;
        el('routePanel').querySelector('.route-actions').hidden=true;
        document.body.classList.add('route-choices-ready');
    }
    function showTimeChoice() {
        if(active)return;
        const choice=routePlan?.selection.overLimitOption;if(!choice)return;
        el('routeTimeExplanation').textContent='這條較低暴露路線約 '+minutes(choice.duration)+' 分，超過最快路線 1.5 倍（'+minutes(routePlan.selection.timeLimitSeconds)+' 分）的上限。';
        el('routeTimeFast').textContent=minutes(routePlan.selection.fastest.duration)+' 分';
        el('routeTimeSafe').textContent=minutes(choice.duration)+' 分';
        el('routeTimeAccept').textContent='仍選擇 '+minutes(choice.duration)+' 分鐘路線';
        el('routeTimeDialog').showModal();
    }
    async function plan(point,replanning=false) {
        if(replanning){root.cancelNavigationVoice?.();if(guidance)paintGuide({text:root.getNavigationLanguage?.()==='en'?'Off route, recalculating':'偏離路線，正在重新規劃',reliable:false});}
        cancelRequest();routeDetails(false);const previousOrigin=origin;origin=point;directions();
        const revision=routeRevision,controller=new AbortController();routeRequest=controller;
        planningFeedback(true,replanning);
        const timeout=setTimeout(()=>controller.abort(),35000);message(replanning?'偏離路線，正在依「'+labels[preference]+'」重新規劃…':'正在比較機車路線…');el('routeStartBtn').disabled=!active;
        try {
            if(root.ensureHistoryForPoint)await root.ensureHistoryForPoint(origin);
            if(revision!==routeRevision)return;
            const snapshot=sources();
            const result=await root.RoutePlanning.plan({origin,destination,...snapshot,signal:controller.signal,request:services.routeCandidates});
            if(revision!==routeRevision)return;
            if(root.routingReportsReady)root.RoutePlanning.refresh(result,root.routingHistory,root.routingReports);
            routePlan=result;renderChoices();planningFeedback(false);choose(result.selection[preference],preference,!replanning);
            const same=result.choices.length===1?'三種偏好目前找到同一路徑。':'';
            message([same,...result.warnings].filter(Boolean).join(' ')||'依沿線資料比較，請選擇路線。');
            if(replanning&&preference==='safe'&&result.selection.requiresUserChoice){
                message('已重新規劃時間上限內的安全優先路線，導航與騎乘記錄持續。');
                if(turnVoice)root.playNavigationVoice?.(root.getNavigationLanguage?.()==='en'?'Route recalculated. Continuing on the route within the travel time limit.':'已重新規劃，繼續依地圖行駛。',{isRelevant:()=>active&&revision===routeRevision});
            }
        } catch(error) {
            if(revision!==routeRevision)return;
            origin=previousOrigin;directions();
            message((error.name==='AbortError'?'路線等候逾時，請重試或開啟 Google Maps。':error.message||'無法連線到路線服務，請重試。')+(routeLine?' 保留上一條參考路線。':''),true);
        } finally {clearTimeout(timeout);if(revision===routeRevision){routeRequest=null;planningFeedback(false);el('routeStartBtn').disabled=false;}}
    }
    root.startNavigation=function(lat,lng,name='選定目的地') {
        const target={lat,lng};if(!services.pointValid(target))return;
        root.stopNavigation();destination=target;origin=null;directions();map.closePopup();
        root.isFollowMode=false;el('routeDestination').textContent=name;el('routePanel').hidden=false;
        document.body.classList.add('route-planning-open');
        el('routePanel').querySelector('.route-actions').hidden=false;
        el('routeEmission').hidden=true;el('routeEmissionDetails').hidden=true;el('routeChangeOriginBtn').hidden=true;el('routePreferenceLabel').hidden=true;
        message('使用目前位置，或在地圖上選擇起點。');el('routeGpsBtn').focus();
    };
    function begin() {
        if(!selectedRoute||routeRequest||picking)return;
        try{sources();}catch(error){message(error.message,true);return;}
        if(root.prepareNavigationVoiceFromGesture?.()===false)root.onNavigationVoiceBlocked();
        const target=destination;
        const activate=()=>{if(destination!==target||!selectedRoute||routeRequest||picking)return;active=true;pendingReplan=false;offRouteUpdates=0;root.isFollowMode=true;document.body.classList.add('route-navigation-active');
            drawRoute(selectedRoute,false);el('routeOverLimitBtn').hidden=true;
            el('routeStartBtn').textContent='結束導航';startGuidance();root.followCurrentLocation?.();
            message(labels[preference]+' · '+(selectedRoute.distance/1000).toFixed(2)+' 公里 · 約 '+minutes(selectedRoute.duration)+' 分鐘');};
        if(root.RideCapture)return root.RideCapture.requestStart(target).then(ok=>{if(ok)activate();});activate();
    }
    function endNavigation(){stopGuidance();cancelRequest();active=false;root.resetNavigationCamera?.();document.body.classList.remove('route-navigation-active');if(routePlan&&selectedRoute){renderChoices();drawRoute(selectedRoute,false);}el('routeStartBtn').textContent='開始導航 · '+labels[preference];message('導航已結束。');}
    root.endNavigationForArrival=endNavigation;
    el('routeStartBtn').addEventListener('click',()=>{if(active){root.RideCapture?.finish();endNavigation();}else begin();});
    el('routeOverLimitBtn').addEventListener('click',showTimeChoice);
    el('routeTimeAccept').addEventListener('click',()=>{
        const choice=routePlan?.selection.overLimitOption;if(!choice||routeRequest)return;
        const resume=pendingReplan;
        if(!routePlan.choices.some(item=>item.route.id===choice.id))routePlan.choices.push({route:choice,roles:[{preference:'safe',label:'較低暴露 · 已確認超時'}]});
        renderChoices();choose(choice,'safe');message('已確認較低暴露路線，約 '+minutes(choice.duration)+' 分鐘。');el('routeTimeDialog').close();if(resume)begin();
    });
    el('routeTimeCancel').addEventListener('click',()=>{el('routeTimeDialog').close();pendingReplan=false;});
    el('routeChangeOriginBtn').addEventListener('click',()=>{root.RideCapture?.finish();stopGuidance();active=false;root.resetNavigationCamera?.();document.body.classList.remove('route-navigation-active');el('routePanel').querySelector('.route-actions').hidden=false;el('routeGpsBtn').focus();});
    el('routePreference').addEventListener('change',()=>{if(!routePlan||routeRequest)return;const next=el('routePreference').value;if(labels[next])choose(routePlan.selection[next],next,!active);});
    root.getNavigationState=()=>({active,preference,selectedId:selectedRoute?.id||null,planning:Boolean(routeRequest),picking});
    root.getNavigationCameraContext=()=>({active,revision:guideRevision,...(active&&!routeRequest&&cameraContext&&Date.now()-cameraContext.at<=3000?cameraContext:{reliable:false,zoom:null})});
    root.getActiveRouteCoordinates=()=>active?selectedRoute?.coordinates:null;
    root.getRideRoadContext=()=>active&&!routeRequest?rideRoadContext:null;
    root.onNavigationPosition=position=>{
        if(!active||!destination)return;
        lastNavigationPosition=position;
        if(routeRequest)return;
        const guide=guidance?.update(position);rideRoadContext=guide?.reliable?guide.roadContext:null;if(guide){cameraContext=guide.reliable&&guide.camera?{...guide.camera,reliable:true,at:Date.now()}:null;paintGuide(guide);}
        const distance=root.RoutePlanning.deviation(position,selectedRoute);
        if(distance===null){offRouteUpdates=0;return;}
        offRouteUpdates=distance>60||guide?.offRoute?offRouteUpdates+1:0;
        if(offRouteUpdates>=3&&Date.now()-lastReplan>=30000){lastReplan=Date.now();offRouteUpdates=0;void plan(predictNavigationOrigin(position),true);}
    };
    function selectPlace(place) {
        searchRequest?.abort();searchRevision++;el('searchResults').hidden=true;
        root.isFollowMode=false;map.setView([place.lat,place.lng],16);
        searchMarker?.remove();
        const card=document.createElement('div'),name=document.createElement('strong'),button=document.createElement('button');
        name.textContent=place.name;button.type='button';button.className='place-route-btn';button.textContent='規劃路線';
        button.addEventListener('click',()=>root.startNavigation(place.lat,place.lng,place.name));card.append(name,button);
        searchMarker=L.marker([place.lat,place.lng]).addTo(map).bindPopup(card).openPopup();
    }
    function searchNotice(text){el('searchResults').replaceChildren();const note=document.createElement('p');note.textContent=text;el('searchResults').append(note);el('searchResults').hidden=false;}
    el('placeSearch').addEventListener('submit',async event=>{
        event.preventDefault();const query=el('placeQuery').value.trim();
        searchRequest?.abort();const revision=++searchRevision;
        if(!query){searchNotice('請輸入地標、店名或完整地址。');return;}
        if(Date.now()-lastSearch<1000){searchNotice('請稍候一秒，再搜尋。');return;}lastSearch=Date.now();
        const controller=new AbortController();searchRequest=controller;
        const timeout=setTimeout(()=>controller.abort(),12000);searchNotice('正在搜尋…');el('searchResults').setAttribute('aria-busy','true');
        const waiting=setTimeout(()=>{if(revision===searchRevision)searchNotice('搜尋時間較長，仍在查詢；最多等候 12 秒。');},4000);
        try {
            const places=await services.search(query,controller.signal);if(revision!==searchRevision)return;
            if(!places.length){searchNotice('找不到符合的地點；試試完整店名、路名或加上行政區。');return;}
            el('searchResults').replaceChildren();
            for(const place of places) {
                const button=document.createElement('button'),title=document.createElement('strong'),address=document.createElement('small');
                button.type='button';title.textContent=place.name;address.textContent=place.address;button.append(title,address);
                if(place.precision==='street'){const hint=document.createElement('small');hint.className='place-precision';hint.textContent='路段位置・未定位到門牌';button.append(hint);}
                button.addEventListener('pointerdown',event=>event.preventDefault());
                button.addEventListener('click',event=>{event.stopPropagation?.();selectPlace(place);});el('searchResults').append(button);
            }
            const credit=document.createElement('p');credit.className='search-credit';credit.textContent=places[0]?.provider==='tomtom'?'搜尋：'+(places[0].attribution||'©TomTom'):'搜尋：Photon / OpenStreetMap';
            if(places[0]?.provider==='tomtom'){const link=document.createElement('a');link.textContent=' 資料來源';link.href='https://www.tomtom.com/legal/en_gb/product-attributions/';link.target='_blank';link.rel='noopener noreferrer';credit.append(link);}
            el('searchResults').append(credit);
        }catch(error){if(revision===searchRevision)searchNotice(error.name==='AbortError'?'搜尋等候逾時，請重新搜尋。':error.message||'搜尋無法連線，請重試。');}
        finally{clearTimeout(timeout);clearTimeout(waiting);if(revision===searchRevision){searchRequest=null;el('searchResults').setAttribute('aria-busy','false');}}
    });
    el('placeQuery').addEventListener('input',()=>{searchRevision++;searchRequest?.abort();el('searchResults').hidden=true;});
    el('placeQuery').addEventListener('keydown',event=>{if(event.key==='Escape'){searchRevision++;searchRequest?.abort();el('searchResults').hidden=true;}});
    el('routeGpsBtn').addEventListener('click',()=>{
        if(routeRequest)return;
        const point=services.routeOrigin(typeof latestPosition==='undefined'?null:latestPosition,typeof lastGpsTime==='undefined'?0:lastGpsTime);
        if(!point){message('尚無可用定位。請啟用定位，或點「地圖選起點」。');return;}
        plan(point);
    });
    el('routePickBtn').addEventListener('click',()=>{
        if(!destination||routeRequest)return;
        root.RideCapture?.finish();root.RideCapture?.cancelStart();
        cancelRequest();picking=true;active=false;root.isFollowMode=false;
        stopGuidance();
        document.body.classList.remove('route-navigation-active');document.body.classList.add('route-origin-picking');
        map.closePopup();map.getContainer().classList.add('pick-route-origin');
        el('routeOriginPin').hidden=false;el('routePickActions').hidden=false;el('routePickBtn').setAttribute('aria-pressed','true');
        if(origin)map.panTo([origin.lat,origin.lng],{animate:false});
        message('拖動地圖，或點一下道路，把藍色起點放到出發位置，再按確認。');
        el('routePickConfirm').focus();
    });
    el('routePickConfirm').addEventListener('click',()=>{
        if(!picking||!destination)return;
        const point=map.getCenter();if(!services.pointValid(point)){message('起點位置無效，請重新選點。');return;}
        if(Math.hypot(point.lat-destination.lat,point.lng-destination.lng)<0.00001){message('起點與目的地相同，請將藍色起點移到出發位置。');return;}
        void plan({lat:point.lat,lng:point.lng});
    });
    el('routePickCancel').addEventListener('click',()=>{cancelPicking();message(selectedRoute?'已取消選點，保留原參考路線。':'使用目前位置，或在地圖上選擇起點。');el('routePickBtn').focus();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&picking){cancelPicking();message('已取消起點選擇。');el('routePickBtn').focus();}});
    el('routeCloseBtn').addEventListener('click',root.stopNavigation);
    map.on('click',event=>{el('searchResults').hidden=true;if(picking&&destination){map.closePopup();map.panTo(event.latlng,{animate:false});}});
    map.on('dragstart',()=>{root.isFollowMode=false;root.pauseNavigationCamera?.();});
    map.on('zoomstart',()=>{if(!root.followCameraUpdating){root.isFollowMode=false;root.pauseNavigationCamera?.();}});

    L.Control.Locate=L.Control.extend({onAdd() {
        const container=L.DomUtil.create('div','leaflet-control location-control'),button=L.DomUtil.create('button','',container);
        button.type='button';button.id='locationControl';button.dataset.locationState='idle';button.setAttribute('aria-label','定位並回到目前位置');
        button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg><span class="location-dot" aria-hidden="true"></span>';
        L.DomEvent.disableClickPropagation(container);L.DomEvent.on(button,'click',()=>root.followCurrentLocation?.());return container;
    }});
    new L.Control.Locate({position:'bottomright'}).addTo(map);L.control.zoom({position:'bottomright'}).addTo(map);
    el('followLocationBtn').addEventListener('click',()=>root.followCurrentLocation?.());
    root.closeNavigationUI=()=>{root.stopNavigation();searchRevision++;searchRequest?.abort();searchMarker?.remove();searchMarker=null;el('searchResults').hidden=true;el('status').close();};
})(window);
