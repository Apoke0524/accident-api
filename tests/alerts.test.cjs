const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../JS', name), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function setup() {
    let now = 100000;
    let timerId = 0;
    const timers = new Map();
    const audio = [];
    const plays = [];
    const failures = [];
    const events = {};
    const context = {
        console: { log() {}, warn() {}, error() {} }, Math, isNaN, Date: { now: () => now },
        document: {
            createElement: () => ({ classList: { add() {}, remove() {} } }),
            head: { appendChild() {} }, body: { appendChild() {} }, addEventListener() {}, getElementById: id => id === 'status' ? {textContent:''} : ['main-app','splash-screen'].includes(id)?{style:{}}:null
        },
        navigator: { geolocation: { watchPosition() { return 1; } } },
        setTimeout(fn, delay) { const id = ++timerId; timers.set(id, {fn, delay}); return id; },
        clearTimeout(id) { timers.delete(id); }, setInterval() {},
        map: { distance: () => 30, on: (name, fn) => { events[name] = fn; } },
        Audio: class {
            constructor(src) { this.src = src; this.listeners = new Map(); audio.push(this); }
            addEventListener(name, fn) { this.listeners.set(name, fn); }
            removeEventListener(name) { this.listeners.delete(name); }
            pause() { this.paused = true; }
            emit(name) { this.listeners.get(name)?.(); }
            play() {
                plays.push({src:this.src,muted:this.muted});
                const failure = failures.shift();
                if (failure === 'throw') throw new Error('Synchronous failure');
                if (failure === 'reject') return Promise.reject(new Error('Playback blocked'));
                if (failure === 'hang') return new Promise(() => {});
                return Promise.resolve();
            }
        }
    };
    context.window = context;
    vm.createContext(context);
    vm.runInContext(source('voiceAlert.js'), context);
    vm.runInContext(source('ridingCamera.js'),context);
    vm.runInContext(source('geolocation.js'), context);
    vm.runInContext('welcomeVoiceDone=true; lastGpsTime=Date.now(); currentSpeed=25; currentHeading=0; currentLat=22.7; currentLng=120.3; accidentPoints=[{lat:22.7002,lng:120.3}];', context);
    return { context, audio, plays, failures, timers, events, run: code => vm.runInContext(code, context), advance: ms => { now += ms; } };
}

test('simultaneous hotspot and overspeed both play, with cooldown only after start', async () => {
    const app = setup();
    app.run('checkAndPlayAlerts()');
    assert.equal(app.run('Object.keys(hotspotCooldowns).length'), 0);
    await flush();
    assert.match(app.audio[0].src, /accident_hotspot/);
    assert.equal(app.run('Object.keys(hotspotCooldowns).length'), 1);
    app.audio[0].emit('ended');
    await flush();
    assert.match(app.plays[1].src, /over_speed/);
    assert.equal(app.audio.length,1,'reuse the player unlocked by the login gesture');
});

test('road-speed risk warnings gain 100 m without announcing distant or rear hazards',()=>{
 const app=setup();app.context.map.distance=()=>190;app.run('currentSpeed=50/3.6');assert.equal(app.run('checkCollisionRisk(22.7,120.3,0)'),false);
 app.context.map.distance=()=>180;assert.equal(app.run('checkCollisionRisk(22.7,120.3,0)'),true);
 app.run('currentSpeed=60/3.6');app.context.map.distance=()=>200;assert.equal(app.run('checkCollisionRisk(22.7,120.3,0)'),true);
 app.context.map.distance=()=>310;assert.equal(app.run('checkCollisionRisk(22.7,120.3,0)'),false);
 app.context.map.distance=()=>180;assert.equal(app.run('checkCollisionRisk(22.7,120.3,180)'),false);
 app.run('currentSpeed=0');app.context.map.distance=()=>100;assert.equal(app.run('checkCollisionRisk(22.7,120.3,0)'),false);
});

test('rejected audio does not consume point cooldown and permits another attempt', async () => {
    const app = setup();
    app.run('currentSpeed=5');
    app.failures.push('reject');
    app.run('checkAndPlayAlerts()');
    await flush();
    assert.equal(app.run('Object.keys(hotspotCooldowns).length'), 0);
    app.run('checkAndPlayAlerts()');
    await flush();
    assert.equal(app.plays.length, 2);
    assert.equal(app.run('Object.keys(hotspotCooldowns).length'), 1);
});

test('media errors after start release the player', async () => {
    const app = setup();
    assert.equal(await app.context.playWarningVoice('over_speed'), true);
    app.audio[0].emit('error');
    assert.equal(await app.context.playWarningVoice('user_report'), true);
    assert.equal(app.plays.length, 2);
});

test('queued hazards are discarded after leaving the danger area', async () => {
    const app = setup();
    await app.context.playWarningVoice('hello');
    app.run('checkAndPlayAlerts(); currentLat=23; lastGpsTime=0');
    app.audio[0].emit('ended');
    await flush();
    assert.equal(app.audio.length, 1);
    assert.equal(app.run('Object.keys(hotspotCooldowns).length'), 0);
});

test('rapid location updates coalesce queued report warnings', async () => {
    const app = setup();
    app.run('currentSpeed=5; userReportedData=[{id:1,lat:22.7001,lng:120.3}]');
    await app.context.playWarningVoice('hello');
    for (let i=0; i<20; i++) app.run('checkAndPlayAlerts()');
    app.audio[0].emit('ended');
    await flush();
    assert.equal(app.plays.length, 2);
    assert.match(app.plays[1].src, /user_report/);
    app.audio[0].emit('ended');
    await flush();
    assert.equal(app.plays.length, 2,'one mixed risk zone does not play a second historical warning');
    assert.equal(app.run('Object.keys(hotspotCooldowns).length'),1);
});

test('welcome finishes on the actual ended event, not after a guessed delay', async () => {
    const isolated = setup();
    isolated.context.currentAccount={id:'test-user'};
    vm.runInContext(source('splashScreen.js'), isolated.context);
    isolated.context.forceStartSystem();
    await flush();
    assert.equal(isolated.context.welcomeVoiceDone, false);
    isolated.audio[0].emit('ended');
    assert.equal(isolated.context.welcomeVoiceDone, true);
});

test('failed welcome releases its completion gate', async () => {
    const app = setup();
    app.failures.push('reject');
    app.context.currentAccount={id:'test-user'};
    vm.runInContext(source('splashScreen.js'), app.context);
    app.context.forceStartSystem();
    await flush();
    assert.equal(app.context.welcomeVoiceDone, true);
});

test('synchronous play failure and stalled start recover without blocking warnings', async () => {
    const app = setup();
    app.failures.push('throw');
    assert.equal(await app.context.playWarningVoice('over_speed'), false);
    app.failures.push('hang');
    const stalled = app.context.playWarningVoice('accident_hotspot');
    [...app.timers.values()].find(timer => timer.delay === 5000).fn();
    assert.equal(await stalled, false);
    assert.equal(await app.context.playWarningVoice('user_report'), true);
});

test('expired queued warnings are not played', async () => {
    const app = setup();
    await app.context.playWarningVoice('hello');
    const queued = app.context.playWarningVoice('accident_hotspot');
    app.advance(10001);
    app.audio[0].emit('ended');
    assert.equal(await queued, false);
    assert.equal(app.audio.length, 1);
});

test('map zoom before the first GPS fix is safe', () => {
    const app = setup();
    vm.runInContext(source('mapDisplay.js'), app.context);
    assert.doesNotThrow(() => app.events.zoomstart());
    assert.doesNotThrow(() => app.events.zoomend());
});
test('remaining in a historical area does not repeat its warning after the cooldown',async()=>{
    const app=setup(); app.run('currentSpeed=5; checkAndPlayAlerts()'); await flush();
    app.audio[0].emit('ended'); await flush();
    app.advance(90000); app.run('lastGpsTime=Date.now();checkAndPlayAlerts()'); await flush();
    assert.equal(app.audio.length,1);
    app.context.map.distance=()=>300;
    app.run('checkAndPlayAlerts()');
    app.context.map.distance=()=>30;
    app.run('checkAndPlayAlerts()'); await flush();
    assert.equal(app.plays.length,2);
});
test('poor GPS accuracy or missing heading pauses motion-based warnings',async()=>{
    const app=setup();
    app.run('latestPosition={coords:{accuracy:100,heading:0}};checkAndPlayAlerts()'); await flush();
    assert.equal(app.audio.length,0);
    app.run('latestPosition={coords:{accuracy:5,heading:null}};checkAndPlayAlerts()'); await flush();
    assert.equal(app.audio.length,0);
});
test('voice priming runs synchronously, reuses the player, and a stalled prime cannot block login',async()=>{
    const app=setup();
    const prime=app.context.prepareVoiceFromGesture();assert.equal(app.plays.length,1);assert.equal(app.plays[0].muted,true);
    assert.equal(await prime,true);assert.equal(app.audio[0].muted,false);
    assert.equal(await app.context.playWarningVoice('hello'),true);assert.equal(app.audio.length,1);app.audio[0].emit('ended');
    app.failures.push('hang');const stalled=app.context.prepareVoiceFromGesture();[...app.timers.values()].find(timer=>timer.delay===1500).fn();assert.equal(await stalled,false);
    assert.equal(await app.context.playWarningVoice('user_report'),true);
});

test('a queued alert is discarded when a new GPS fix has unknown speed',async()=>{
 const app=setup();await app.context.playWarningVoice('hello');app.run('checkAndPlayAlerts();latestPosition={coords:{accuracy:5,heading:0}};currentSpeed=null;latestUsable=true;');
 app.audio[0].emit('ended');await flush();assert.equal(app.plays.length,1);assert.equal(app.run('Object.keys(hotspotCooldowns).length'),0);
});

test('single A2 areas below map priority still warn; dense forward areas share one cooldown',async()=>{
 const app=setup();app.run("currentSpeed=5;accidentPoints=[];voiceHistoryPoints=[{id:'a',lat:22.7002,lng:120.3,a1:0,a2:1},{id:'b',lat:22.7003,lng:120.3,a1:0,a2:2}];checkAndPlayAlerts()");
 await flush();assert.equal(app.plays.length,1);assert.match(app.plays[0].src,/accident_hotspot/);assert.equal(app.run('Object.keys(hotspotCooldowns).length'),2);
 app.audio[0].emit('ended');app.advance(90000);app.run('lastGpsTime=Date.now();checkAndPlayAlerts()');await flush();assert.equal(app.plays.length,1);
});
test('navigation ignores nearby hazards away from route, behind rider and resolved reports',async()=>{
 const app=setup();app.context.RouteRisk=require('../JS/routeRisk.js');app.context.getActiveRouteCoordinates=()=>[[120.305,22.7],[120.305,22.71]];
 app.run("currentSpeed=5;userReportedData=[{id:1,lat:22.7001,lng:120.3,status:'resolved'}];checkAndPlayAlerts()");await flush();assert.equal(app.plays.length,0);
 app.context.getActiveRouteCoordinates=()=>null;app.run("accidentPoints=[{id:'behind',lat:22.6998,lng:120.3}];checkAndPlayAlerts()");await flush();assert.equal(app.plays.length,0);
});

test('map-visible historical reports never play a live road warning',async()=>{
 const app=setup();app.run("currentSpeed=5;accidentPoints=[];voiceHistoryPoints=[];userReportedData=[{id:1,lat:22.7001,lng:120.3,status:'active',active:false,freshness:'historical'}];checkAndPlayAlerts()");
 await flush();assert.equal(app.plays.length,0);
});
