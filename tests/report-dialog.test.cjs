const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function setup(){
    const handlers={},closeHandlers={};let popupCloses=0,shows=0;
    const body={children:[],replaceChildren(...children){this.children=children;},contains(element){return element===this.children[0];}};
    const closeButton={focusCount:0,addEventListener(name,fn){closeHandlers[name]=fn;},focus(){this.focusCount++;}};
    const dialog={open:false,scrollTop:0,addEventListener(name,fn){handlers[name]=fn;},getBoundingClientRect(){return {left:100,right:500,top:100,bottom:600};},showModal(){this.open=true;shows++;},close(){this.open=false;handlers.close();}};
    const document={activeElement:null,getElementById:id=>({mapReportDialog:dialog,mapReportContent:body,mapReportClose:closeButton})[id]};
    const root={document,map:{closePopup(){popupCloses++;}}};root.window=root;
    vm.runInNewContext(fs.readFileSync(__dirname+'/../JS/reportDialog.js','utf8'),root);
    const marker=()=>({handlers:{},opens:0,on(name,fn){this.handlers[name]=fn;},reportCardOnOpen(){this.opens++;}});
    return {root,api:root.ReportDialog,dialog,body,document,marker,handlers,closeHandlers,closeButton,shows:()=>shows,popupCloses:()=>popupCloses};
}
test('marker click opens a modal report independently of map pan/zoom; refresh keeps it open and scrolled',()=>{
    const s=setup(),marker=s.marker(),card={id:1};s.api.bind(marker,card);marker.handlers.click();
    assert.equal(s.dialog.open,true);assert.equal(s.body.children[0],card);assert.equal(marker.opens,1);assert.equal(s.popupCloses(),1);
    s.dialog.scrollTop=135;s.document.activeElement=card;
    const updated={id:2};s.api.bind(marker,updated);
    assert.equal(s.api.isOpen(marker),true);assert.equal(s.shows(),1);assert.equal(s.body.children[0],updated);assert.equal(s.dialog.scrollTop,135);assert.equal(s.closeButton.focusCount,1);
    s.closeHandlers.click();assert.equal(s.api.isOpen(marker),false);
    marker.handlers.click();assert.equal(s.shows(),2);assert.equal(s.dialog.scrollTop,0);assert.equal(s.body.children[0],updated);
});
test('switching reports, matching removal and native Escape cleanup never close another report',()=>{
    const s=setup(),one=s.marker(),two=s.marker();s.api.bind(one,{});s.api.bind(two,{});
    s.api.open(one);s.dialog.scrollTop=80;s.api.open(two);assert.equal(s.dialog.scrollTop,0);
    s.api.close(one);assert.equal(s.api.isOpen(two),true);
    s.dialog.close();assert.equal(s.api.isOpen(two),false);
    s.api.open(one);s.api.close(one);assert.equal(s.dialog.open,false);
});
test('focused map markers support Enter and Space without reacting to other navigation keys',()=>{
    const s=setup(),marker=s.marker();s.api.bind(marker,{});let prevented=0;
    const key=key=>marker.handlers.keydown({originalEvent:{key,preventDefault(){prevented++;}}});
    key('ArrowLeft');assert.equal(s.dialog.open,false);key('Enter');assert.equal(s.dialog.open,true);
    s.api.close();key(' ');assert.equal(s.dialog.open,true);assert.equal(prevented,2);
});
test('backdrop closes the report but clicking content or dialog padding keeps it open',()=>{
    const s=setup(),marker=s.marker();s.api.bind(marker,{});s.api.open(marker);
    s.handlers.click({target:s.body,clientX:50,clientY:50});assert.equal(s.dialog.open,true);
    s.handlers.click({target:s.dialog,clientX:110,clientY:110});assert.equal(s.dialog.open,true);
    s.handlers.click({target:s.dialog,clientX:50,clientY:50});assert.equal(s.dialog.open,false);
});
