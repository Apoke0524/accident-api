(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ReportPresentation=api;})(typeof window==='undefined'?globalThis:window,function(){
 const types=['車禍','施工','障礙物','塞車','其他'];
 const common=['全線封閉/無法通行','回堵嚴重/緩慢通行'];
 function situations(type){return [...common,...(type==='車禍'?['輕微事故/不影響交通']:type==='施工'?['部分車道施工/可通行']:type==='障礙物'?['部分車道受阻/可通行']:type==='塞車'?['車流壅塞/可通行']:['可通行/請留意'])];}
 function displayType(type){return types.includes(type)?type:'其他';}
 function expired(report,now=Date.now()){const end=Date.parse(report?.expiresAt);return Number.isFinite(end)&&end<=now;}
 function historical(report,now=Date.now()){return report?.freshness==='historical'||expired(report,now)||(Object.hasOwn(report||{},'createdAt')&&!Number.isFinite(Date.parse(report.createdAt)));}
 function age(value,now=Date.now()){const at=Date.parse(value);if(!Number.isFinite(at)||at>now+60000)return '通報時間待確認';const minutes=Math.floor(Math.max(0,now-at)/60000);return minutes<1?'剛剛通報':minutes<60?minutes+' 分鐘前通報':minutes<1440?Math.floor(minutes/60)+' 小時前通報':new Date(at).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'})+' 通報';}
 function description(type,extra,text){return (type==='其他'&&extra.trim()?extra.trim()+'：':'')+text.trim();}
 return {types,situations,displayType,expired,historical,age,description};
});
