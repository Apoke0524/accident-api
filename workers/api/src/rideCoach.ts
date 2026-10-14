import type {Analysis} from './rideAnalysis';
import type {RouteComparison} from './rideContext';
export interface CoachEnv {GEMINI_API_KEY?:string;GEMINI_MODEL?:string;GEMINI_ENABLED?:string}
type CoachFailure='network'|'network_timeout'|'upstream_http'|'credential_rejected'|'generation_config'|'region_unavailable'|'unsupported_store'|'unsupported_schema'|'unsupported_model'|'invalid_request'|'truncated'|'blocked'|'invalid_payload'|'invalid_tip'|'unsupported_claim'|'missing_action'|'invalid_event_reference'|'quality_as_behavior';
export class CoachError extends Error {constructor(public code:string,public reason?:CoachFailure,public upstreamStatus?:number){super(code);}}
async function providerBody(response:Response,limit:number){
 const reader=response.body?.getReader();let text='',bytes=0;
 if(!reader)throw new CoachError('coach_invalid_response','invalid_payload');
 try{const decoder=new TextDecoder();while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>limit){await reader.cancel();throw Error();}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();return {text,bytes};}
 catch{throw new CoachError('coach_invalid_response','invalid_payload');}finally{reader.releaseLock();}
}
const supported=new Set(['gemini-2.5-flash-lite','gemini-3.1-flash-lite','gemini-3.5-flash-lite']);
export const coachVersion='event-coach-3';
export function coachObservations(a:Analysis){
 const items=a.events.map((e,index)=>({eventRef:index+1,category:e.type,intensity:Math.round(e.intensity*10)/10,speedKmh:e.measurements?.speedKmh,durationSeconds:e.measurements?e.measurements.durationMs/1000:undefined}));
 // Many corner events must not crowd the braking evidence out of the bounded prompt.
 return ['braking','cornering'].flatMap(type=>items.filter(e=>e.category===type).sort((a,b)=>b.intensity-a.intensity||a.eventRef-b.eventRef).slice(0,3));
}
// Conservative text checks also catch invented events hidden under the maintain category.
// These are additional guards, not a semantic guarantee against hallucinations.
function unsupportedClaim(text:string,a:Analysis){
 return /超速|酒駕|違規|疲勞|疲倦|事故機率|(?:速度|車速).{0,4}(?:過快|太快|偏高|過高)|入彎.{0,4}(?:太快|過快)/.test(text)||!a.counts.braking&&/急煞|急剎|急刹/.test(text)||!a.counts.cornering&&/過彎|轉向|傾角|傾斜/.test(text);
}
// Match concrete riding actions and common paraphrases, not a mandatory politeness word.
// Evidence binding and unsupported-claim checks remain independent of this wording check.
function practicalAdvice(text:string){
 // Judge an action and its riding target within a clause; intervening natural
 // language (e.g. "減緩轉向時的傾角變化") must not make concrete advice fail.
 return text.split(/[，,；;。.!！？?]/).some(clause=>
  /減速|降速|(?:放慢|降低|調整|控制|減緩|放鬆|保持|維持|穩住|平順|平穩|輕柔|柔順|緩慢|穩定).{0,18}(?:車速|速度|傾角|轉向|傾斜|車身|操作|油門|煞車|制動|剎車|刹車|重心)|(?:增加|加大|拉開|保持|保留|留出).{0,18}(?:車距|跟車距離)|(?:提早|提前|輕柔|平順|平穩|柔順).{0,18}(?:煞車|制動|剎車|刹車)|(?:操作|控制|煞車|制動|油門|傾角|轉向|車速|速度|車身|重心).{0,18}(?:平順|平穩|輕柔|柔順|緩慢|穩定|放慢|降低|減緩)|避免.{0,10}(?:突然|快速|急劇).{0,10}(?:轉向|傾角|傾斜|煞車|制動|油門|操作)/.test(clause)
 );
}
export function coachInput(a:Analysis,comparison?:RouteComparison){
 if(!a.scoreReady||a.score===null)throw new CoachError('coach_data_insufficient');
 // Explicit allowlist: no identifier, timestamp, vehicle, coordinates or raw sensor arrays.
 return {durationMinutes:Math.round(a.durationSeconds/60),distanceKm:Math.round(a.distanceKm*10)/10,score:a.score,brakingScore:a.brakingScore,corneringScore:a.corneringScore,
  braking:{count:a.counts.braking},cornering:{count:a.counts.cornering},scoringStatus:a.scoringStatus||'experimental',observations:coachObservations(a),
  ...(comparison?.status==='available'&&comparison.previousRides>=1&&comparison.previousRides<=5?{previousRoutes:{count:comparison.previousRides,currentRates:comparison.current,previousRates:comparison.previous}}:{})};
}
export async function generateCoach(a:Analysis,env:CoachEnv,send:typeof fetch=fetch,comparison?:RouteComparison){
 const input=coachInput(a,comparison),model=env.GEMINI_MODEL||'gemini-3.1-flash-lite';
 if(env.GEMINI_ENABLED!=='1'||!env.GEMINI_API_KEY||!supported.has(model))throw new CoachError('coach_not_configured');
 const body=JSON.stringify({store:false,systemInstruction:{parts:[{text:'你是騎乘教練。只依提供的匿名觀測摘要，用繁體中文給 1–3 項簡短建議。分數是固定演算法結果，不改分數、不評估事故機率。scoringStatus 為 experimental 時，事件只是尚未完成實車校準的試驗觀測，必須以「手機觀測」或「參考」措辭，不宣稱已確認駕駛行為；只評論有效觀測區間，不能代表整趟行程。不得把資料覆蓋率、訊號或專注程度當成騎乘行為。每項事件建議的 eventRef 必須逐字複製 observations 中的 eventRef 整數（不可改成陣列位置、不得使用 ref 欄位），category 必須與該筆事件一致，並給出具體操作方式（例如入彎前減速、彎中平順操作、增加跟車距離）。每項建議至少包含一項可執行的操作：減速、降低車速、保持平順操作、減緩傾角變化或拉開跟車距離；不可只重述事件或說「小心、注意、參考」。不能捏造路名、路況或速度限制；事件位置由系統另行標示。轉向／傾斜事件不是彎道速度判定，沒有彎道半徑或適當速度基準，即使提供 speedKmh 也不能宣稱入彎速度過快、車速太快或速度偏高；請只依動作觀測給出預防性操作建議。已記錄事件時不可用 maintain 給空泛建議。只評論已記錄的急煞或轉向／傾斜動作；不能推測路況、超速、疲勞、加速或法律違規。category 只能是 braking、cornering、maintain。braking/cornering 的次數為 0 時不能給該類事件建議；沒有 observations 時只給 maintain 一項，不輸出 eventRef，說明未觀測到事件不等於安全保證。previousRoutes 如有提供，是同一使用者相近且同方向路線的每公里觀測次數對照；只能作為提醒重點的參考。精確對照數字與地點由系統另行顯示，建議文字不要重算或重述歷史數字，不得宣稱騎乘更安全、風險下降或操作已改善。沒有 previousRoutes 時不得暗示知道使用者過去的騎乘或常騎路線。每項一句話，不輸出網址或 Markdown。'}]},contents:[{role:'user',parts:[{text:JSON.stringify(input)}]}],generationConfig:{temperature:.2,maxOutputTokens:512,responseMimeType:'application/json',responseSchema:{type:'OBJECT',properties:{tips:{type:'ARRAY',minItems:1,maxItems:3,items:{type:'OBJECT',properties:{category:{type:'STRING',enum:input.observations.length?[...new Set(input.observations.map(e=>e.category))]:['maintain']},text:{type:'STRING',description:'一句繁體中文的具體騎乘建議，不評論資料覆蓋率或專注程度。'},eventRef:{type:'INTEGER',description:'複製 observations 中同 category 事件的 eventRef 整數；不是 observations 陣列的索引。'}},required:input.observations.length?['category','text','eventRef']:['category','text']}}},required:['tips']}}});
 let response:Response;
 try{response=await send('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body,signal:AbortSignal.timeout(45000)});}catch(error){throw new CoachError('coach_unavailable',(error as Error)?.name==='TimeoutError'?'network_timeout':'network');}
 if(response.status===429)throw new CoachError('coach_quota_exceeded','upstream_http',429);
 if(!response.ok){
  let reason:CoachFailure='upstream_http';
  if(response.status===400){
   reason='invalid_request';
   try{const message=String(JSON.parse((await providerBody(response,8192)).text).error?.message||'');reason=/api.?key|credential|consumer/i.test(message)?'credential_rejected':/token|thinking/i.test(message)?'generation_config':/location|region|country/i.test(message)?'region_unavailable':/\bstore\b/i.test(message)?'unsupported_store':/response.?schema/i.test(message)?'unsupported_schema':/model/i.test(message)?'unsupported_model':'invalid_request';}catch{}
  }
  throw new CoachError('coach_unavailable',reason,response.status);
 }
 // Bound response size without logging Google's error bodies or API credentials.
 const {text,bytes}=await providerBody(response,32768);
 try{
  const payload=JSON.parse(text),candidate=payload.candidates?.[0];if(candidate?.finishReason!=='STOP')throw new CoachError('coach_invalid_response',candidate?.finishReason==='MAX_TOKENS'?'truncated':'blocked');
  const content=candidate.content.parts.filter((p:{thought?:boolean})=>!p.thought).map((p:{text?:string})=>p.text||'').join('');
  const tips=JSON.parse(content).tips;if(!Array.isArray(tips)||tips.length<1||tips.length>3)throw Error();
  const observations=coachObservations(a);
  const checked=tips.map(t=>{
   if(!t||!['braking','cornering','maintain'].includes(t.category)||typeof t.text!=='string'||!t.text.trim()||t.text.length>200||/[<>]|https?:\/\//i.test(t.text)||t.category==='braking'&&!a.counts.braking||t.category==='cornering'&&!a.counts.cornering)throw new CoachError('coach_invalid_response','invalid_tip');
   if(unsupportedClaim(t.text,a))throw new CoachError('coach_invalid_response','unsupported_claim');
   if(/覆蓋|觀測率|Hz|訊號|樣本|專注|資料品質/.test(t.text))throw new CoachError('coach_invalid_response','quality_as_behavior');
   const evidence=observations.find(e=>e.eventRef===t.eventRef&&e.category===t.category);
   if(observations.length&&(!evidence||t.category==='maintain')||!observations.length&&(t.category!=='maintain'||t.eventRef!==undefined))throw new CoachError('coach_invalid_response','invalid_event_reference');
   if(observations.length&&!practicalAdvice(t.text))throw new CoachError('coach_invalid_response','missing_action');
   return {category:t.category,text:t.text.trim(),...(evidence?{eventRef:evidence.eventRef}: {})};
  });
  const usage=payload.usageMetadata||{},token=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
  return {version:coachVersion,model,tips:checked,usage:{inputTokens:token(usage.promptTokenCount),outputTokens:token(usage.candidatesTokenCount),totalTokens:token(usage.totalTokenCount),requestBytes:new TextEncoder().encode(body).length,responseBytes:bytes}};
 }catch(error){throw error instanceof CoachError?error:new CoachError('coach_invalid_response','invalid_payload');}
}
