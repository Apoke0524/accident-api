const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('bike cache is account-scoped, stores only selections, preserves zero and tolerates unavailable storage',()=>{
    const values=new Map(),root={localStorage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}};root.window=root;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/bikePreferences.js'),'utf8'),root);
    root.BikePreferences.write('first',{motorcycleBrand:'Yamaha',motorcycleModel:'CYGNUS X',motorcycleAge:0,email:'private@example.invalid',avatarKey:'private'});
    assert.equal(root.BikePreferences.read('first').motorcycleAge,0);assert.equal(root.BikePreferences.read('second'),null);
    assert.deepEqual(Object.keys(JSON.parse([...values.values()][0])).sort(),['motorcycleAge','motorcycleBrand','motorcycleModel']);
    values.set('accident-bike-v1:first','not json');assert.equal(root.BikePreferences.read('first'),null);
    root.localStorage.getItem=()=>{throw Error('Storage disabled');};root.localStorage.setItem=()=>{throw Error('Storage full');};
    assert.equal(root.BikePreferences.read('first'),null);assert.doesNotThrow(()=>root.BikePreferences.write('first',{motorcycleBrand:'SYM',motorcycleModel:'JET SL',motorcycleAge:3}));
});
