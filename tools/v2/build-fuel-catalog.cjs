// Research never becomes runtime data until its numeric test row is independently checked.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const context={};vm.runInNewContext(read('JS/motorcycleGenerations.js'),context);vm.runInNewContext(read('JS/motorcycleCatalog.js'),context);
const checked=JSON.parse(read('docs/v2/fuel-verified-tests.json')),guide=checked.source;
const rows=new Map(Object.entries(checked.rows));
const entries=[],excluded=[];
for(const brand of ['yamaha','sym','kymco']){
 const file='docs/v2/fuel-'+brand+'-research.json';if(!fs.existsSync(path.join(root,file))){if(process.argv.includes('--partial'))continue;throw Error('Missing '+brand+' research');}
 for(const e of JSON.parse(read(file)).entries){
  const row=rows.get(e.testModel),models=context.MotorcycleCatalog.models.filter(m=>m.brand===e.brand&&m.name===e.model);
  if(!row||row.cc!==e.displacementCc||row.kmL!==e.fuelEconomyKmL||!models.length||e.mappingConfidence==='low'){excluded.push(e.id);continue;}
  const group=context.MotorcycleGenerations.resolve(e.brand,e.model)?.group;
  const compatibleModels=[e.model,...(group?group.aliases:[])];
  // Photo generation is not evidence of a fuel test version; the rider explicitly confirms test code.
  if(group)compatibleModels.push(context.MotorcycleGenerations.value(group,null),...group.choices.map(c=>context.MotorcycleGenerations.value(group,c)));
  entries.push({id:e.id,brand:e.brand,model:e.model,compatibleModels:[...new Set(compatibleModels)],testModel:e.testModel,displacementCc:row.cc,fuelEconomyKmL:row.kmL,sourceUrl:guide,sourceTitle:'能源署115年4月油耗指南',sourceYear:2026,variantLabel:e.variantLabel,requiresConfirmation:true});
 }
}
const catalog={schemaVersion:1,verifiedAt:'2026-10-10',gasolineFactorKgCO2ePerL:2.3210,factorSourceUrl:'https://service.cca.gov.tw/File/Get/cca/zh-tw/TNW6AjRp4XWTeGr',scope:'汽油使用端估算，不含製造與燃料上游排放；官方油耗為實驗室測試值，非實際行車結果。',entries};
fs.writeFileSync(path.join(root,'data/fuel-economy.json'),JSON.stringify(catalog,null,2)+'\n');
console.log(JSON.stringify({verified:entries.length,byBrand:Object.fromEntries(['Yamaha','KYMCO','SYM'].map(b=>[b,entries.filter(e=>e.brand===b).length])),excluded}));
