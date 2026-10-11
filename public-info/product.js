(() => {
  const demo=document.querySelector('.map-demo');
  if(!demo)return;
  const names={fast:'最快',safe:'安全優先',balanced:'平衡'};
  const buttons=Array.from(demo.querySelectorAll('[data-route-choice]'));
  buttons.forEach(button=>button.addEventListener('click',()=>{
    const route=button.dataset.routeChoice;
    if(!Object.hasOwn(names,route))return;
    demo.dataset.route=route;
    buttons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
    demo.querySelector('.demo-note').textContent=names[route]+' · 介面與數據為示意，非實際導航結果';
  }));
})();
