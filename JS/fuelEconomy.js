(function(root){
 'use strict';
 const valid=value=>typeof value==='number'&&Number.isFinite(value)&&value>=5&&value<=150;
 function options(catalog,profile){return catalog.entries.filter(e=>e.brand===profile?.motorcycleBrand&&e.compatibleModels.includes(profile.motorcycleModel));}
 function estimate(catalog,profile,distanceKm){
  if(!profile?.motorcycleBrand||!profile.motorcycleModel||!Number.isFinite(distanceKm)||distanceKm<0)return null;
  const official=options(catalog,profile).find(e=>e.id===profile.fuelOptionId);
  const personal=valid(profile.fuelEconomyKmL),kmL=personal?profile.fuelEconomyKmL:official?.fuelEconomyKmL;
  if(!valid(kmL))return null;
  return {kg:distanceKm/kmL*catalog.gasolineFactorKgCO2ePerL,litres:distanceKm/kmL,kmL,source:personal?'個人實測油耗':'官方實驗室油耗',official:personal?null:official};
 }
 const api={valid,options,estimate,catalog:null,ready:Promise.resolve(null)};
 if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
 root.FuelEconomy=api;
 api.ready=fetch('data/fuel-economy.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('fuel_catalog_unavailable');return r.json();}).then(c=>{api.catalog=c;root.dispatchEvent(new CustomEvent('fuel-preferences-changed'));return c;}).catch(()=>null);
})(typeof window==='undefined'?globalThis:window);
