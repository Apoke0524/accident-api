const {test}=require('node:test'),assert=require('node:assert/strict'),fuel=require('../JS/fuelEconomy.js'),catalog=require('../data/fuel-economy.json');
const official=catalog.entries.find(e=>e.testModel==='GQR125AA'),bike={motorcycleBrand:'Yamaha',motorcycleModel:'CYGNUS X',fuelOptionId:official.id,fuelEconomyKmL:null};
test('fuel estimates use confirmed official variant or personal input, never CC or age guesses',()=>{
 const estimate=fuel.estimate(catalog,bike,47.6);assert.equal(estimate.litres,1);assert.equal(estimate.kg,2.321);assert.equal(estimate.source,'官方實驗室油耗');
 assert.equal(fuel.estimate(catalog,{...bike,fuelOptionId:'',motorcycleAge:3},10),null);
 assert.equal(fuel.estimate(catalog,{...bike,motorcycleBrand:'SYM'},10),null);
 const personal=fuel.estimate(catalog,{...bike,fuelEconomyKmL:40},40);assert.equal(personal.litres,1);assert.equal(personal.official,null);
 for(const distance of [-1,NaN,Infinity])assert.equal(fuel.estimate(catalog,bike,distance),null);
 assert.equal(fuel.estimate(catalog,bike,0).kg,0);
 for(const value of [0,-1,151,'40',Infinity,NaN])assert.equal(fuel.valid(value),false);
});
test('published evidence has unique IDs, explicit confirmation, source, compatible family and valid units',()=>{
 assert.equal(new Set(catalog.entries.map(e=>e.id)).size,catalog.entries.length);
 for(const entry of catalog.entries){assert.equal(entry.requiresConfirmation,true);assert.ok(entry.compatibleModels.includes(entry.model));assert.ok(entry.displacementCc>0&&entry.displacementCc<=250);assert.ok(fuel.valid(entry.fuelEconomyKmL));assert.equal(new URL(entry.sourceUrl).hostname,'www.moeaea.gov.tw');}
 assert.equal(catalog.entries.find(e=>e.testModel==='SR25JG')?.fuelEconomyKmL,42);
});
