const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const {buildSnapshot} = require('../tools/export-accidents.cjs');

test('published snapshot has the baseline record count and a matching content digest', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/manifest.json')));
    const body = fs.readFileSync(path.join(__dirname, '../data', manifest.file));
    assert.equal(crypto.createHash('sha256').update(body).digest('hex'), manifest.sha256);
    assert.equal(JSON.parse(body).length, 5238);
    assert.equal(manifest.count, 5238);
    assert.equal(manifest.period, null); // Do not invent dates missing in the original API.
});

test('invalid coordinates abort export rather than silently dropping records', () => {
    assert.throws(() => buildSnapshot([{lat:NaN,lng:120,type:'A2'}], '2026-10-06T00:00:00Z'));
    assert.throws(() => buildSnapshot([{lat:95,lng:120,type:'A2'}], '2026-10-06T00:00:00Z'));
    assert.throws(() => buildSnapshot([{lat:null,lng:120,type:'A2'}], '2026-10-06T00:00:00Z'));
    assert.throws(() => buildSnapshot([{lat:22.7,lng:120}], '2026-10-06T00:00:00Z'),/Unknown accident class/);
    assert.throws(() => buildSnapshot([{lat:22.7,lng:120,type:'A2',occurredAt:'2025-01-01T00:00:00+08:00'}], '2026-10-06T00:00:00Z'),/must not discard provenance/);
});

test('static loading never waits for the legacy API and rejects tampered snapshots', async () => {
    const snapshot = buildSnapshot([{lat:22.73,lng:120.28,type:'A2'}], '2026-10-06T00:00:00Z');
    let tampered = false;
    const requests = [];
    const context = {window:{}, location:{href:'https://app.test/'}, crypto:crypto.webcrypto, TextEncoder, URL, AbortSignal,
        fetch:async url => { requests.push(String(url)); return String(url).includes('manifest')
            ? {ok:true,json:async()=>snapshot.manifest}
            : {ok:true,text:async()=>tampered ? '[]' : snapshot.body}; }};
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../JS/historyQuality.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../JS/dataSource.js'), 'utf8'), context);
    assert.equal((await context.window.loadHistoricalRecords()).records.length, 1);
    assert.equal(requests.some(url=>url.includes('/api/')), false);
    tampered = true;
    await assert.rejects(context.window.loadHistoricalRecords(), /版本不一致/);
});
