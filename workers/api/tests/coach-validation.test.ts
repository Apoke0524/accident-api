import test from 'node:test';
import assert from 'node:assert/strict';
import {generateCoach,coachInput,CoachError} from '../src/rideCoach';
import {analysisConfig,type Analysis} from '../src/rideAnalysis';

const env={GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'};
const analysis:Analysis={version:analysisConfig.version,durationSeconds:600,distanceKm:4,gpsSamples:600,motionSamples:15000,reasons:[],scoreReady:true,score:88,brakingScore:100,corneringScore:86,counts:{braking:0,cornering:1},scoringStatus:'experimental',events:[{type:'cornering',at:1000,latitude:22.64,longitude:120.3,intensity:1.2,detail:'fixture',measurements:{speedKmh:30,durationMs:900}}]};
const response=(tip:unknown)=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[tip]})}]}}]});

test('event advice accepts concrete paraphrases without requiring a fixed invitation word',async()=>{
 for(const text of [
  '手機觀測到轉向動作，請在入彎前放慢車速，彎中保持輕柔控制。',
  '手機觀測僅供參考，入彎前降速，彎中柔順控制油門。',
  '手機觀測到轉向動作，入彎前調整車速，轉向時讓傾角變化更平穩。',
  '手機觀測僅供參考，轉向操作應平穩，減少突然改變傾角。',
  '手機觀測僅供參考，留出跟車距離，提早輕柔煞車。',
  '手機觀測到轉向動作，建議減緩轉向時的傾角變化，保持車身穩定。',
  '手機觀測僅供參考，建議放慢轉向速度，避免突然改變傾角。',
  '手機觀測僅供參考，彎中保持適當且平穩的車身傾斜角度。',
 ]){
  const result=await generateCoach(analysis,env,async()=>response({category:'cornering',eventRef:1,text}));
  assert.equal(result.tips[0].text,text);assert.equal(result.tips[0].eventRef,1);
 }
});

test('prompt and JSON schema use the same original event references after severity sorting',async()=>{
 const a:Analysis={...analysis,counts:{braking:1,cornering:4},events:[
  {...analysis.events[0],intensity:1},
  {...analysis.events[0],type:'braking',intensity:2},
  {...analysis.events[0],intensity:1.2},
  {...analysis.events[0],intensity:2.5},
  {...analysis.events[0],intensity:2},
 ]};
 const input=coachInput(a);assert.deepEqual(input.observations.map(e=>e.eventRef),[2,4,5,3]);
 for(const e of input.observations){assert.equal('ref' in e,false);assert.equal('latitude' in e,false);assert.equal('at' in e,false);}
 await generateCoach(a,env,async(_url,init)=>{
  const body=JSON.parse(String(init?.body)),sent=JSON.parse(body.contents[0].parts[0].text);
  assert.deepEqual(sent.observations,input.observations);
  const schema=body.generationConfig.responseSchema.properties.tips.items;
  assert.deepEqual(schema.properties.category.enum,['braking','cornering']);
  assert.ok(schema.required.includes('eventRef'));assert.match(body.systemInstruction.parts[0].text,/逐字複製/);
  return response({category:'cornering',eventRef:4,text:'手機觀測僅供參考，入彎前放慢車速，彎中輕柔控制。'});
 });
 await generateCoach(analysis,env,async(_url,init)=>{
  const body=JSON.parse(String(init?.body));assert.deepEqual(body.generationConfig.responseSchema.properties.tips.items.properties.category.enum,['cornering']);
  return response({category:'cornering',eventRef:1,text:'手機觀測僅供參考，入彎前減速。'});
 });
});

test('wording flexibility does not admit generic advice, invented evidence or quality-based behavior claims',async()=>{
 const valid={category:'cornering',eventRef:1,text:'手機觀測僅供參考，入彎前減速、彎中平順操作。'};
 for(const [tip,reason] of [
  [{...valid,text:'手機觀測到轉向動作，請繼續努力。'},'missing_action'],
  [{...valid,text:'手機觀測到轉向動作，保持良好習慣。'},'missing_action'],
  [{...valid,text:'手機觀測到轉向動作，建議維持這份參考紀錄。'},'missing_action'],
  [{...valid,eventRef:999},'invalid_event_reference'],
  [{...valid,eventRef:'1'},'invalid_event_reference'],
  [{...valid,eventRef:undefined,ref:1},'invalid_event_reference'],
  [{...valid,text:'由於覆蓋率為93%，建議減速並保持專注。'},'quality_as_behavior'],
  [{...valid,text:'手機觀測到這次急煞，建議提前減速。'},'unsupported_claim'],
  [{...valid,text:'這次超速，建議減速。'},'unsupported_claim'],
  [{...valid,text:'手機觀測顯示入彎速度過快，請在入彎前確實減速以確保車身穩定。'},'unsupported_claim'],
  [{...valid,text:'手機觀測到入彎太快，請降低車速。'},'unsupported_claim'],
  [{...valid,category:'maintain'},'invalid_event_reference'],
 ] as const){
  await assert.rejects(()=>generateCoach(analysis,env,async()=>response(tip)),error=>error instanceof CoachError&&error.code==='coach_invalid_response'&&error.reason===reason);
 }
 const empty:Analysis={...analysis,counts:{braking:0,cornering:0},events:[]};
 await assert.rejects(()=>generateCoach(empty,env,async()=>response({category:'maintain',eventRef:1,text:'未觀測到事件不等於安全保證。'})),error=>error instanceof CoachError&&error.reason==='invalid_event_reference');
 await generateCoach(empty,env,async(_url,init)=>{
  const body=JSON.parse(String(init?.body));assert.deepEqual(body.generationConfig.responseSchema.properties.tips.items.properties.category.enum,['maintain']);
  return response({category:'maintain',text:'未觀測到事件不等於安全保證。'});
 });
});
