const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/motorcycleGenerations.js'),'utf8'),root);const variants=root.MotorcycleGenerations;
test('age suggests only a known release; invalid or older ages remain unselected',()=>{
 const group=variants.resolve('Yamaha','CYGNUS X').group;
 assert.equal(variants.suggest(group,3,2026).id,'6.5');assert.equal(variants.suggest(group,5,2026).id,'6');assert.equal(variants.suggest(group,0,2026).id,'7');
 for(const age of [null,undefined,'3',NaN,-1,101,20])assert.equal(variants.suggest(group,age,2026),null);
 assert.equal(variants.suggest(variants.resolve('Yamaha','NMAX').group,3,2026).id,'2022');
});
test('canonical choices and deferral survive round trips and reopen confirmation only for known families',()=>{
 for(const group of variants.groups){
  for(const choice of group.choices){const saved=variants.value(group,choice),resolved=variants.resolve(group.brand,saved);assert.equal(resolved.choice.id,choice.id);assert.equal(variants.needsConfirmation(group.brand,saved),true);assert.ok(saved.length<=60);}
  const deferred=variants.value(group,null);assert.equal(variants.resolve(group.brand,deferred).deferred,true);assert.equal(variants.needsConfirmation(group.brand,deferred),true);assert.equal(variants.needsConfirmation(group.brand,group.model),true);
 }
 assert.equal(variants.resolve('SYM','勁戰（第6.5代）'),null);assert.equal(variants.resolve('Yamaha','勁戰（第100代）'),null);assert.equal(variants.resolve('Yamaha','CYGNUS XR'),null);
 assert.equal(variants.needsConfirmation('SYM','JET SL'),false);
});
test('every preview variant uses a shipped photo or honestly leaves it empty',()=>{
 for(const group of variants.groups)for(const choice of group.choices)if(choice.image){assert.ok(fs.existsSync(path.join(__dirname,'..',choice.image.slice(1))));assert.match(choice.image,/^\/assets\/motorcycles\//);}
 assert.notEqual(variants.resolve('Yamaha','勁戰（第5代）').choice.image,variants.resolve('Yamaha','勁戰（第6代）').choice.image);
});
