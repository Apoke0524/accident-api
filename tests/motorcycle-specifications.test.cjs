const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const data=require('../data/motorcycle-specifications.json');
test('specifications retain model scope, source provenance, and unknown values',()=>{
 const s={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/motorcycleCatalog.js'),'utf8'),s);
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/motorcycleGenerations.js'),'utf8'),s);
 const keys=new Set();
 for(const row of data.rows){
  const key=row.brand+':'+row.catalogModel;assert.ok(!keys.has(key),key);keys.add(key);
  if(row.displacementCc!==null){assert.ok(Number.isFinite(row.displacementCc)&&row.displacementCc>0);const host=new URL(row.displacementSource).hostname;assert.match(host,/(?:yamaha-motor\.com\.tw|sym-global\.com|sanyang\.com\.tw|kymco\.com\.tw|moeaea\.gov\.tw)$/);}
  assert.equal(row.fuelEconomyKmL,null); // No fuel economy inferred from displacement.
 }
 for(const model of s.MotorcycleCatalog.models)assert.ok(keys.has(model.brand+':'+model.name));
 for(const group of s.MotorcycleGenerations.groups)for(const choice of group.choices)assert.ok(keys.has(group.brand+':'+s.MotorcycleGenerations.value(group,choice)));
 const vjr=data.rows.find(r=>r.choiceId==='vjr-125-2022');assert.equal(vjr.displacementCc,null);assert.match(vjr.ambiguity,/disagree/);
 assert.equal(data.rows.find(r=>r.choiceId==='fiddle-dx-2021').displacementCc,150.1);
 assert.equal(data.rows.find(r=>r.choiceId==='fiddle-dx-158-2025').displacementCc,158);
});
