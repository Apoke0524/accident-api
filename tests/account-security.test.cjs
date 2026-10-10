const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function setup({hash='',enabled=true,security}={}){
 const elements=new Map(),calls=[],el=id=>{if(!elements.has(id))elements.set(id,{value:'',hidden:false,disabled:false,handlers:{},addEventListener(n,fn){this.handlers[n]=fn;},reset(){for(const id of ['securityEmail','securityPassword','securityPasswordConfirm'])el(id).value='';},reportValidity(){return true;},showModal(){this.open=true;},close(){this.open=false;this.handlers.close?.();}});return elements.get(id);};
 const root={API_BASE_URL:'https://worker.test',currentAccount:{id:'first',email:'rider@example.invalid'},document:{getElementById:el},location:{hash,origin:'https://worker.test',pathname:'/',search:'',assign(){}},history:{replaceState(...args){calls.push({clear:args[2]});}},URLSearchParams,AbortSignal,
  async fetch(url,options){calls.push({url,options});if(url.endsWith('/config'))return Response.json({passwordResetEnabled:enabled});if(url.endsWith('/security'))return security?security():Response.json({passwordAccount:true,emailVerified:false,mailEnabled:enabled});return Response.json({status:true});}};
 root.window=root;vm.createContext(root);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../JS/accountSecurity.js'),'utf8'),root);await flush();
 return {root,el,calls,submit:()=>el('securityForm').handlers.submit({preventDefault(){}})};
}
test('reset request gives the same neutral message and sends email without a redirect or identity information',async()=>{
 const s=await setup();s.root.AccountSecurity.requestReset('rider@example.invalid');await s.submit();
 const sent=s.calls.find(c=>c.url?.endsWith('/request-password-reset'));assert.deepEqual(JSON.parse(sent.options.body),{email:'rider@example.invalid'});assert.match(s.el('securityMessage').textContent,/如果此 Email/);
});
test('reset link clears browser history before interaction, confirms matching passwords and sends token only in the POST body',async()=>{
 const s=await setup({hash:'#password-reset=isolated-token'});assert.ok(s.calls.some(c=>c.clear==='/'));assert.equal(s.el('securityDialog').open,true);assert.ok(!s.calls.some(c=>c.url?.includes('isolated-token')));
 s.el('securityPassword').value='new-test-password';s.el('securityPasswordConfirm').value='different';await s.submit();assert.match(s.el('securityMessage').textContent,/密碼不同/);
 s.el('securityPasswordConfirm').value='new-test-password';await s.submit();assert.deepEqual(JSON.parse(s.calls.find(c=>c.url?.endsWith('/reset-password')).options.body),{token:'isolated-token',newPassword:'new-test-password'});
 assert.equal(s.el('securityPassword').value,'');assert.equal(s.el('securitySubmit').hidden,true);assert.equal(s.el('securityDone').hidden,false);
 s.root.AccountSecurity.requestReset();assert.equal(s.el('securitySubmit').hidden,false);
});
test('email verification link requires a deliberate confirmation and never sends a password',async()=>{
 const s=await setup({hash:'#verify-email=isolated-proof'});assert.ok(!s.calls.some(c=>c.options?.method==='POST'));assert.equal(s.el('securityEmail').required,false);await s.submit();
 assert.deepEqual(JSON.parse(s.calls.find(c=>c.url?.endsWith('/verify-email')).options.body),{token:'isolated-proof'});assert.match(s.el('securityMessage').textContent,/驗證完成/);
});
test('unconfigured mail never sends reset requests or claims a message was delivered',async()=>{
 const s=await setup({enabled:false});s.root.AccountSecurity.requestReset('rider@example.invalid');await s.submit();assert.match(s.el('securityMessage').textContent,/待 Gmail 授權/);assert.ok(!s.calls.some(c=>c.url?.endsWith('/request-password-reset')));
});
test('late account security responses cannot expose previous account actions after switching or closing',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r),s=await setup({security:()=>pending});s.el('accountAvatar').handlers.click();s.root.currentAccount={id:'second',email:'other@example.invalid'};resolve(Response.json({passwordAccount:true,emailVerified:false,mailEnabled:true}));await flush();assert.equal(s.el('sendEmailVerificationBtn').hidden,true);
});

test('Google-only profiles omit email verification and password-reset controls',async()=>{
 const s=await setup({security:()=>Response.json({passwordAccount:false,emailVerified:true,mailEnabled:true})});s.el('accountAvatar').handlers.click();await flush();
 assert.equal(s.el('accountSecuritySection').hidden,true);assert.equal(s.el('accountSecurityStatus').textContent,'');assert.equal(s.el('sendEmailVerificationBtn').hidden,true);assert.equal(s.el('accountResetPasswordBtn').hidden,true);
});
