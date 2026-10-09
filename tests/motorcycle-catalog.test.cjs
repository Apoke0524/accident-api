const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('official catalog points each selected model to an existing asset and keeps missing photos optional',()=>{
    const root={};root.window=root;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../JS/motorcycleCatalog.js'),'utf8'),root);
    const models=root.MotorcycleCatalog.models,keys=new Set();
    assert.equal(models.filter(m=>!m.legacy).length,60);
    assert.deepEqual(Array.from(models.filter(m=>m.legacy),m=>m.name).sort(),['Racing S 125','VJR 125']);
    for(const model of models){
        const key=model.brand+':'+model.name;assert.ok(!keys.has(key));keys.add(key);
        const expected={Yamaha:'www.yamaha-motor.com.tw',KYMCO:'www.kymco.com.tw',SYM:'tw.sym-global.com'}[model.brand];
        assert.equal(new URL(model.source).hostname,expected);assert.ok(model.name.length<=60);
        if(model.image){assert.match(model.image,/^\/assets\/motorcycles\/[a-z0-9_-]+\.(png|webp)$/);assert.ok(fs.existsSync(path.join(__dirname,'..',model.image.slice(1))));}
    }
    assert.equal(models.filter(m=>m.image).length,62);assert.equal(models.find(m=>m.name==='MMBCU').image,'/assets/motorcycles/sym-mmbcu.webp');
    assert.ok(!models.some(m=>['PW50','YZF-R3','CUXiE','MAXSYM TL'].includes(m.name)));
});
