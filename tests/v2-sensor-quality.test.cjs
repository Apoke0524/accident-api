const test=require('node:test'),assert=require('node:assert/strict'),{create}=require('../JS/sensorQuality.js');
const motion={acceleration:{x:0,y:0,z:0},rotationRate:{alpha:0,beta:0,gamma:0}};
test('live sensor status recovers after an old gap without removing the trip diagnostics',()=>{
 const q=create(),gps=t=>q.gpsSample({coords:{latitude:22.73,longitude:120.28,accuracy:5},timestamp:t,receivedAt:t},t);
 for(let t=0;t<=4000;t+=40){q.motionSample(motion,t);if(t%1000===0)gps(t);}assert.equal(q.currentStatus(4000),'ready');
 assert.equal(q.currentStatus(7000),'motion_unavailable');assert.equal(q.currentStatus(8000),'gps_unavailable');
 for(let t=10000;t<=14000;t+=40){q.motionSample(motion,t);if(t%1000===0)gps(t);}
 assert.equal(q.currentStatus(14000),'ready');assert.ok(q.summary(14000).reasons.includes('motion_gap'));assert.ok(q.summary(14000).reasons.includes('gps_gap'));
 q.visibility('hidden',14000);q.visibility('visible',16000);assert.equal(q.currentStatus(16000),'initializing');
 for(let t=16000;t<=20000;t+=40){q.motionSample(motion,t);if(t%1000===0)gps(t);}
 assert.equal(q.currentStatus(20000),'ready');assert.ok(q.summary(20000).reasons.includes('background_interruption'));
});
test('live status rejects low-rate and missing motion fields even with a fresh GPS fix',()=>{
 for(const kind of ['sparse','missing']){const q=create();for(let t=0;t<=4000;t+=kind==='sparse'?200:40)q.motionSample(kind==='missing'?{acceleration:motion.acceleration,rotationRate:null}:motion,t);q.gpsSample({coords:{latitude:22.73,longitude:120.28,accuracy:5},timestamp:4000,receivedAt:4000},4000);assert.equal(q.currentStatus(4000),'motion_unavailable');}
});
function good(){const q=create();for(let t=0;t<=30000;t+=50){q.motionSample(motion,t);if(t%1000===0)q.gpsSample({coords:{latitude:22.73,longitude:120.28,accuracy:5},timestamp:t,receivedAt:t},t);}return q;}
test('no samples never produces a riding score or complete report',()=>{const s=create().summary();assert.equal(s.candidateForCalibration,false);assert.equal(s.score,null);assert.equal(s.scoreReady,false);});
test('stationary zeros are valid samples but even complete synthetic data is not calibrated scoring',()=>{const s=good().summary();assert.equal(s.candidateForCalibration,true);assert.equal(s.motionHz,20);assert.equal(s.score,null);assert.equal(s.scoreReady,false);});
test('gravity-only or null rotation data is insufficient rather than silently treated as zero',()=>{const q=create();for(let t=0;t<=30000;t+=50)q.motionSample({accelerationIncludingGravity:motion.acceleration,rotationRate:null},t);assert.ok(q.summary().reasons.includes('motion_fields_missing'));});
test('background interruption invalidates continuity even after enough foreground samples',()=>{const q=good();q.visibility('hidden');q.visibility('visible');assert.equal(q.summary().candidateForCalibration,false);assert.ok(q.summary().reasons.includes('background_interruption'));});
test('sensor gap and duplicate/out-of-order timestamps cannot inflate quality',()=>{const q=good();q.motionSample(motion,29999);q.motionSample(motion,31000);assert.ok(q.summary().reasons.includes('non_monotonic_samples'));assert.ok(q.summary().reasons.includes('motion_gap'));});
test('GPS without finite coordinates, poor accuracy or stale timestamp cannot support events',()=>{const q=create();for(let t=0;t<=30000;t+=50){q.motionSample(motion,t);if(t%1000===0)q.gpsSample({coords:{latitude:null,longitude:120.28,accuracy:60},timestamp:0,receivedAt:10000},t);}assert.equal(q.summary().validGpsSamples,0);assert.equal(q.summary().candidateForCalibration,false);});
test('sparse GPS samples fail even if their individual fixes are valid',()=>{const q=create();for(let t=0;t<=30000;t+=50)q.motionSample(motion,t);for(const t of [0,30000])q.gpsSample({coords:{latitude:22.73,longitude:120.28,accuracy:5},timestamp:t,receivedAt:t},t);assert.ok(q.summary().reasons.includes('gps_gap'));});
test('summary excludes exact location and raw accelerations; invalid provisional config rejected',()=>{assert.throws(()=>create({minimumValidRatio:2}));const s=JSON.stringify(good().summary());assert.ok(!s.includes('latitude'));assert.ok(!s.includes('longitude'));assert.ok(!s.includes('acceleration'));});
test('samples stopping after a valid period cannot remain healthy indefinitely',()=>{assert.ok(good().summary(40000).reasons.includes('motion_gap'));assert.ok(good().summary(40000).reasons.includes('gps_gap'));});
test('GPS arriving only near the end cannot hide missing start coverage',()=>{const q=create();for(let t=0;t<=30000;t+=50)q.motionSample(motion,t);for(const t of [29000,30000])q.gpsSample({coords:{latitude:22.73,longitude:120.28,accuracy:5},timestamp:t,receivedAt:t},t);assert.ok(q.summary().reasons.includes('gps_gap'));});

test('same millisecond callbacks are duplicates, not reversed time; genuine reversal remains diagnosed',()=>{const q=create();const e={acceleration:{x:0,y:0,z:0},rotationRate:{alpha:0,beta:0,gamma:0}};q.motionSample(e,1000);q.motionSample(e,1000);q.motionSample(e,1040);assert.equal(q.summary(1040).motionSamples,2);assert.ok(!q.summary(1040).reasons.includes('non_monotonic_samples'));q.motionSample(e,1039);assert.ok(q.summary(1040).reasons.includes('non_monotonic_samples'));});
