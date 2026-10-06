const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
test('multipart retries reuse an idempotency key, edited reports receive a new key',async()=>{
    const requests=[];
    const context={FormData,crypto:require('node:crypto').webcrypto,AbortSignal,window:{},fetch:async(url,init)=>{
        if(url.endsWith('/api/capabilities'))return Response.json({photoUpload:'multipart'});
        requests.push(init.body); return Response.json({error:'database_unavailable'},{status:503});
    }};
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../JS/reportTransport.js'),'utf8'),context);
    const payload={type:'施工',latitude:22.7,longitude:120.2,timestamp:1,imageUrl:''};
    await context.window.ReportTransport.send('https://test',payload,null);
    await context.window.ReportTransport.send('https://test',{...payload,timestamp:2},null);
    assert.equal(requests[0].get('requestKey'),requests[1].get('requestKey'));
    await context.window.ReportTransport.send('https://test',{...payload,type:'障礙物'},null);
    assert.notEqual(requests[1].get('requestKey'),requests[2].get('requestKey'));
    assert.equal(JSON.parse(requests[0].get('report')).imageUrl,'');
    context.window.ReportTransport.reset();
    await context.window.ReportTransport.send('https://test',payload,null);
    assert.notEqual(requests[0].get('requestKey'),requests[3].get('requestKey'));
});
