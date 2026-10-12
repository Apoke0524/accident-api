(function(root){
 function encode(records){
  const sites=[],indices=new Map(),ids=new Set();
  const rows=records.map(r=>{
   if(!indices.has(r.site)){indices.set(r.site,sites.length);sites.push(r.site);}
   const id=r.eventId.slice(8,32);if(ids.has(id))throw Error('Public event identifier collision');ids.add(id);
   return [r.type==='A1'?1:2,Math.round(r.lat*1e6),Math.round(r.lng*1e6),indices.get(r.site),Math.round(Date.parse(r.occurredAt)/1000),id];
  });
  return {format:'tdx-columns-v1',sites,rows};
 }
 function decode(value){
  if(value?.format!=='tdx-columns-v1'||!Array.isArray(value.sites)||!Array.isArray(value.rows)||value.rows.length>200000||value.sites.some(s=>typeof s!=='string'||s.length>800))throw Error('歷史資料壓縮格式錯誤');
  return value.rows.map(r=>{
   if(!Array.isArray(r)||r.length!==6||![1,2].includes(r[0])||!r.slice(1,5).every(Number.isSafeInteger)||r[1]<24950000||r[1]>25250000||r[2]<121450000||r[2]>121680000||r[3]<0||r[3]>=value.sites.length||r[4]<1451577600||r[4]>=1672502400||!/^[a-f0-9]{24}$/.test(r[5]))throw Error('歷史資料壓縮列錯誤');
   return {type:'A'+r[0],lat:r[1]/1e6,lng:r[2]/1e6,site:value.sites[r[3]],occurredAt:new Date(r[4]*1000).toISOString(),eventId:'tdx-tpe-'+r[5],city:'TPE',weather:''};
  });
 }
 root.HistoryCodec={encode,decode};
 if(typeof module==='object'&&module.exports)module.exports=root.HistoryCodec;
})(typeof window==='object'?window:globalThis);
