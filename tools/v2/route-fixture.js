// Injected exclusively by the loopback fixture server; never packaged in app assets.
(function(){
 const theme=new URL(location.href).searchParams.get('theme')||'light';
 const scenario=new URL(location.href).searchParams.get('scenario');
 const authReview=new URL(location.href).searchParams.get('auth')==='review';
 const fetchOriginal=window.fetch.bind(window);window.fetch=(url,options)=>fetchOriginal(authReview&&String(url).endsWith('/api/auth/get-session')?url+'?preview=signed-out':scenario&&String(url).endsWith('/api/routes/candidates')?url+'?scenario='+encodeURIComponent(scenario):url,options);
 const media=window.matchMedia.bind(window);window.matchMedia=query=>query.includes('prefers-color-scheme')?{matches:query.includes(theme),media:query,addEventListener(){},removeEventListener(){}}:media(query);
 const position=()=>({timestamp:Date.now(),coords:{latitude:22.639,longitude:120.3028,accuracy:5,speed:0,heading:null}});
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok){ok(position());},watchPosition(ok){ok(position());return setInterval(()=>ok(position()),3000);},clearWatch(id){clearInterval(id);}}});
 document.addEventListener('DOMContentLoaded',()=>{
  const css=document.querySelector('link[href="style.css"]');css.href='/style.css?theme='+theme;
  const bar=document.createElement('aside');bar.id='localPreviewBadge';bar.style.cssText='position:fixed;top:74px;left:132px;z-index:9999;background:#fff;color:#203a4d;border-radius:8px;padding:4px;font:10px system-ui;box-shadow:0 2px 10px #0002';
  if(window.LOCAL_ROUTE_PREVIEW==='live'){bar.textContent='本機試用 · 定位模擬高雄車站 ';const test=document.createElement('button');test.textContent='試跑大社國小';test.type='button';test.onclick=()=>window.startNavigation(22.7310159,120.3459219,'大社國小（公開測試地點）');bar.append(test);const style=document.createElement('style');style.textContent='body.route-planning-open #localPreviewBadge,body:has(#searchResults:not([hidden])) #localPreviewBadge{display:none}';document.head.append(style);document.body.append(bar);return;}
  const label=document.createElement('span');label.textContent='本機固定資料測試 ';
  const button=document.createElement('button');button.textContent='車站 → 澄清湖';button.type='button';
  button.addEventListener('click',()=>{window.NavigationServices.routeOrigin=()=>({lat:22.639,lng:120.3028});window.startNavigation(22.6512,120.3494,'澄清湖');bar.style.display='none';});
  bar.append(label,button);document.body.append(bar);
 });
})();
