const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('closing an address/custom-type report clears conditional required fields for the next GPS report', () => {
    const elements = new Map();
    const element = id => {
        if (!elements.has(id)) elements.set(id, {style:{},value:'',required:false,handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}});
        return elements.get(id);
    };
    const radios = [element('gps'),element('drag'),element('address')];
    let onReady;
    const document = {
        addEventListener(name,fn){onReady=fn;},
        getElementById:element,
        getElementsByName:()=>radios
    };
    const form=element('reportForm');
    form.reset=()=>form.handlers.reset();
    const context={document,console,window:{ReportTransport:{reset(){}}}};
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../JS/reportForm.js'),'utf8'),context);
    onReady();
    radios[2].handlers.change({target:{value:'address'}});
    element('accidentType').handlers.change({target:{value:'其他'}});
    assert.equal(element('manualAddress').required,true);
    assert.equal(element('otherAccidentType').required,true);
    element('closeModalBtn').handlers.click();
    assert.equal(element('manualAddress').required,false);
    assert.equal(element('otherAccidentType').required,false);
    assert.equal(element('otherAccidentType').style.display,'none');
    assert.equal(element('addressInputContainer').style.display,'none');
});
