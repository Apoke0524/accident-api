import {HttpError} from './index';
import type {Analysis} from './rideAnalysis';
import {roadLabel} from './rideContext';
import {subsetReportFont} from './reportFontSubset';

export interface ReportFont {bytes:Uint8Array;metrics:Uint8Array;meta:{name:string;length:number;ascent:number;descent:number;bbox:number[]}}
export interface PdfEnv {ASSETS?:{fetch(input:Request):Promise<Response>}}
const utf8=new TextEncoder();
const bytes=(s:string)=>utf8.encode(s);
const join=(parts:Uint8Array[])=>{const output=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){output.set(p,at);at+=p.length;}return output;};
let cachedFont:Promise<ReportFont>|undefined;
export async function reportFont(env:PdfEnv):Promise<ReportFont>{
 if(!env.ASSETS)throw new HttpError(503,'report_export_unavailable');
 if(!cachedFont)cachedFont=(async()=>{
  const responses=await Promise.all(['font.bin','metrics.bin','metadata.json'].map(name=>env.ASSETS!.fetch(new Request('https://assets.internal/assets/report-fonts/'+name))));
  if(responses.some(r=>!r.ok))throw Error();
  const font={bytes:new Uint8Array(await responses[0].arrayBuffer()),metrics:new Uint8Array(await responses[1].arrayBuffer()),meta:await responses[2].json() as ReportFont['meta']};
  if(font.metrics.length!==262144||font.bytes.length>10*1024*1024||font.bytes.length!==font.meta.length||font.meta.name!=='RideReportSans-Regular'||font.meta.bbox.length!==4)throw Error();
  return font;
 })().catch(()=>{cachedFont=undefined;throw new HttpError(503,'report_export_unavailable');});
 return cachedFont;
}
// Fixed PDF operators and Unicode hex strings; no HTML, remote images,
// Javascript, URLs or client-supplied fonts/files.
class Pdf {
 objects:Uint8Array[]=[];
 add(value:string|Uint8Array){this.objects.push(typeof value==='string'?bytes(value):value);return this.objects.length;}
 set(id:number,value:string){this.objects[id-1]=bytes(value);}
 stream(data:Uint8Array,extra=''){return this.add(join([bytes(`<< /Length ${data.length} ${extra} >>\nstream\n`),data,bytes('\nendstream')]));}
 save(root:number){const parts=[bytes('%PDF-1.7\n% report\n')],offsets=[0];let size=parts[0].length;
  this.objects.forEach((object,i)=>{offsets.push(size);const part=join([bytes(`${i+1} 0 obj\n`),object,bytes('\nendobj\n')]);parts.push(part);size+=part.length;});
  parts.push(bytes(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root ${root} 0 R >>\nstartxref\n${size}\n%%EOF\n`));
  return join(parts);
 }
}
const quality:Record<string,string>={calibration_pending:'手機架與事件門檻尚待實測校準',observation_too_short:'有效觀測未滿 30 秒',motion_rate_low:'動作資料不足',motion_gap:'動作資料中斷',gps_gap:'定位資料有缺口',gps_insufficient:'定位品質不足',background_interruption:'曾切換背景或鎖屏',non_monotonic_samples:'資料時間順序異常',distance_too_short:'有效距離未滿 100 公尺',raw_expired:'原始軌跡已到期',analysis_coverage_low:'有效感測區間不足（須達 30 秒、50% 覆蓋及 100 公尺）',analysis_capacity:'行程較長，完整事件分析待開放'};
const number=(value:unknown,digits=1)=>typeof value==='number'&&Number.isFinite(value)?value.toFixed(digits):'尚未判定';
export function ridePdf(font:ReportFont,trip:{started_at:unknown;ended_at:unknown;status:unknown},report:{analysis:unknown;coach?:unknown;coach_status?:unknown}):Uint8Array{
 const a=report.analysis as Analysis;
 if(!a||!Array.isArray(a.events)||a.events.length>4000||!Array.isArray(a.reasons)||!Number.isFinite(a.distanceKm)||!Number.isFinite(a.durationSeconds))throw new HttpError(503,'report_export_unavailable');
 const pdf=new Pdf(),catalog=pdf.add(''),pagesRoot=pdf.add('');
 const glyphMap=pdf.stream(font.metrics.slice(0,131072));
 const fontFile=pdf.add('');
 const descriptor=pdf.add(`<< /Type /FontDescriptor /FontName /${font.meta.name} /Flags 4 /FontBBox [${font.meta.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${font.meta.ascent} /Descent ${font.meta.descent} /CapHeight 700 /StemV 80 /FontFile2 ${fontFile} 0 R >>`);
 const metrics=new DataView(font.metrics.buffer,font.metrics.byteOffset,font.metrics.byteLength),used=new Set<number>();
 const clean=(text:string)=>Array.from(String(text).replace(/[\s\x00-\x1f\x7f]/g,' ')).map(c=>{let n=c.codePointAt(0)!;if(n>65535||metrics.getUint16(n*2)===0)n=0x25a1;used.add(n);return String.fromCharCode(n);}).join('');
 const width=(text:string,size:number)=>Array.from(text).reduce((sum,c)=>sum+metrics.getUint16(131072+c.charCodeAt(0)*2)*size/1000,0);
 const hex=(text:string)=>Array.from(text).map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
 const cid=pdf.add(''),unicode=pdf.add(''),type0=pdf.add(`<< /Type /Font /Subtype /Type0 /BaseFont /${font.meta.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${unicode} 0 R >>`);
 const pageIds:number[]=[],commands:string[][]=[];let page:string[]=[],y=0;
 const text=(s:string,x:number,top:number,size=11,color='.15 .23 .31')=>{const t=clean(s);page.push(`${color} rg BT /F ${size} Tf 1 0 0 1 ${x} ${842-top} Tm <${hex(t)}> Tj ET`);};
 const rect=(x:number,top:number,w:number,h:number,color:string)=>page.push(`${color} rg ${x} ${842-top-h} ${w} ${h} re f`);
 const date=(v:unknown)=>{const d=new Date(typeof v==='number'?v:String(v));return Number.isFinite(d.getTime())?d.toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'尚未記錄';};
 function newPage(){page=[];commands.push(page);rect(0,0,595,8,'.09 .34 .64');text('機車安全預警  /  RIDING REPORT',40,38,10);y=72;}
 function space(height:number){if(y+height>778)newPage();}
 function paragraph(s:string,size=11,color='.15 .23 .31'){
  const chars=Array.from(clean(s));let line='';
  for(const c of chars){if(line&&width(line+c,size)>515){space(size*1.7);text(line,40,y,size,color);y+=size*1.7;line='';}line+=c;}
  if(line){space(size*1.7);text(line,40,y,size,color);y+=size*1.7;}
 }
 function section(s:string){space(44);y+=14;text(s,40,y,16);y+=28;}
 newPage();paragraph('你的騎乘報告',28);y+=6;paragraph(date(trip.started_at)+' - '+date(trip.ended_at),10);paragraph('所有時間採台灣時間 · '+(trip.status==='complete'?'行程完成':'行程中斷'),10);y+=16;
 const cards=[['有效距離',number(a.distanceKm,2)+' 公里'],['記錄時間',number(a.durationSeconds/60)+' 分鐘'],['急煞',a.counts.braking===null?'尚未判定':a.counts.braking+' 次'],['過彎動作',a.counts.cornering===null?'尚未判定':a.counts.cornering+' 次']];
 for(let i=0;i<cards.length;i++){const x=40+i*131;rect(x,y,122,68,'.93 .96 .99');text(cards[i][0],x+10,y+21,10);text(cards[i][1],x+10,y+47,14);}y+=90;
 paragraph(a.scoreReady?(a.scoringStatus==='experimental'?'騎乘參考分數 ':'騎乘表現 ')+number(a.score,0)+' / 100':a.reasons.includes('calibration_pending')?'事件評分尚未開放':'這趟資料不足，暫不評分',20);
 paragraph('手機感測結果僅供參考，可能漏判或誤判；事件門檻尚未完成實車校準。',10);
 paragraph('減速平順度：'+(a.scoreReady?number(a.brakingScore,0)+' / 100':'尚未判定')+'   過彎平順度：'+(a.scoreReady?number(a.corneringScore,0)+' / 100':'尚未判定'),11);
 if(a.scoreReady&&Number.isFinite(a.brakingScore)&&Number.isFinite(a.corneringScore)){y+=8;for(const [label,value,color]of [['減速',a.brakingScore,'.09 .34 .64'],['過彎',a.corneringScore,'.45 .28 .66']] as const){text(label,40,y+10,10);rect(78,y,430,10,'.93 .96 .99');rect(78,y,430*Math.max(0,Math.min(100,value!))/100,10,color);text(String(value),518,y+10,10);y+=22;}y+=8;paragraph('分數越高，觀測到的操作越平順；不代表安全保證。',9);}
 if(!a.scoreReady)paragraph('仍可回顧距離與時間；「尚未判定」不代表沒有急煞或過彎事件。',10);
 for(const reason of a.reasons)paragraph('• '+(quality[reason]||'資料品質不足'),10);
 if(a.recording)paragraph((a.recording.permission==='granted'?'使用 GPS 與手機動作記錄':'僅有定位記錄')+'；最長定位中斷約 '+number(a.recording.maxGpsGapMs/1000)+' 秒。',10);
 if(Number.isFinite(a.coveragePercent))paragraph('這趟可分析的記錄：'+a.coveragePercent+'%；記錄缺口不計次、不計分。',10);
 section('給你的重點建議');
 const coach=report.coach as {tips?:{text:string;eventRef?:number}[]}|null;
 if(report.coach_status==='ready'&&Array.isArray(coach?.tips))coach.tips.slice(0,3).forEach((tip,i)=>{paragraph((i+1)+'. '+String(tip.text).slice(0,300));if(tip.eventRef&&a.events[tip.eventRef-1]){const e=a.events[tip.eventRef-1],location=roadLabel(e);paragraph('對應事件 '+tip.eventRef+(location?' · '+location:Number.isFinite(e.distanceKm)?' · 有效行程約第 '+number(e.distanceKm)+' 公里處':'')+'；位置請對照下方示意與明細。',10);}});
 else paragraph(a.scoreReady?'尚未生成 AI 建議；你可以在 App 中先生成，再重新匯出。':'這趟資料尚未達標，不會生成 AI 建議。');
 paragraph('AI 建議可能有誤，僅供騎乘後參考；分數不代表事故機率或安全保證。',10);
 const comparison=a.comparison;
 if(comparison?.status==='available'&&comparison.current&&comparison.previous){section('相近路線回顧');
  paragraph('與同方向、軌跡相近的前 '+comparison.previousRides+' 次行程對照。',11);
  paragraph('急煞／公里：這次 '+number(comparison.current.brakingPerKm)+' 次；先前 '+number(comparison.previous.brakingPerKm)+' 次。',11);
  paragraph('過彎動作／公里：這次 '+number(comparison.current.corneringPerKm)+' 次；先前 '+number(comparison.previous.corneringPerKm)+' 次。',11);
  paragraph('系統計算的觀測次數對照；記錄條件可能不同，不代表安全改善。',9);
 }
 space(270);section('行程與事件位置示意');
 const track=Array.isArray(a.track)?a.track.slice(0,512).filter(s=>Array.isArray(s)&&s.length&&s.length<=512&&s.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180)):[];
 if(track.reduce((n,s)=>n+s.length,0)>512)throw new HttpError(503,'report_export_unavailable');
 const positions=track.flat().concat(a.events.map(e=>[e.latitude,e.longitude]));
 if(positions.length){space(185);rect(40,y,515,150,'.95 .97 .99');const lng=positions.map(p=>p[1]),lat=positions.map(p=>p[0]),minX=Math.min(...lng),maxX=Math.max(...lng),minY=Math.min(...lat),maxY=Math.max(...lat);
  const spanX=(maxX-minX)*Math.cos(minY*Math.PI/180),spanY=maxY-minY,scale=Math.min(455/Math.max(.0001,spanX),115/Math.max(.0001,spanY));
  const offsetX=(455-spanX*scale)/2,offsetY=(115-spanY*scale)/2;
  const project=(p:number[])=>[65+offsetX+(p[1]-minX)*Math.cos(minY*Math.PI/180)*scale,842-(y+130-offsetY-(p[0]-minY)*scale)];
  for(const segment of track){const projected=segment.map(project);page.push(`q .09 .34 .64 RG 2 w ${projected.map((p,i)=>`${p[0].toFixed(2)} ${p[1].toFixed(2)} ${i?'l':'m'}`).join(' ')} S Q`);}
  const labels:{x:number;top:number}[]=[];
  a.events.forEach((e,i)=>{const x=65+offsetX+(e.longitude-minX)*Math.cos(minY*Math.PI/180)*scale,top=y+130-offsetY-(e.latitude-minY)*scale;rect(x-3,top-3,6,6,e.type==='braking'?'.72 .31 .11':'.45 .28 .66');if(i<20&&!labels.some(p=>Math.abs(p.x-x)<16&&Math.abs(p.top-top)<12)){text(String(i+1),x+5,top+3,8);labels.push({x,top});}});y+=172;
  paragraph('藍線：行程概略軌跡 · 橘色：急煞 · 紫色：過彎動作 · 上方為北。',10);if(a.events.length)paragraph('密集位置省略重疊編號；完整資料請看事件明細。',10);
 }else paragraph(a.scoreReady?'未觀測到事件；不等於安全保證。':'資料不足／待校準，尚未判定事件。');
 if(positions.length&&!a.events.length)paragraph(a.scoreReady?'未觀測到事件；不等於安全保證。':'事件尚未判定；概略軌跡仍可回顧。',10);
 paragraph('位置僅為示意；定位缺口不連線，不含道路底圖或完整 GPS 軌跡。',10);
 if(a.events.length){space(150);section('事件明細');}
 a.events.forEach((e,i)=>{space(95);paragraph(`${i+1}. ${e.type==='braking'?'急煞':'過彎動作'} · ${date(e.at)}`,12);
  paragraph(e.type==='braking'?'手機與定位資料觀測到一段較突然的減速。':'手機資料觀測到持續的過彎動作，不表示過彎速度過快。',10);
  paragraph('當時速度：約 '+number(e.measurements?.speedKmh)+' km/h · 持續約 '+number((e.measurements?.durationMs||0)/1000)+' 秒',10);
  paragraph('觀測強度：'+(e.intensity>=2?'較強':e.intensity>=1.5?'明顯':'接近判定門檻')+'（不代表危險程度）',10);
  if(roadLabel(e))paragraph(roadLabel(e)!+'（依當時導航與定位對照）。',10);
  else if(Number.isFinite(e.distanceKm))paragraph('有效行程約第 '+number(e.distanceKm)+' 公里處。',10);
  paragraph('事件位置：'+number(e.latitude,5)+', '+number(e.longitude,5)+'；道路位置可回 App 查看。',9);y+=8;
 });
 commands.forEach((p,i)=>{page=p;text('私人報告 · 僅供本人參考',40,814,9);text(`${i+1} / ${commands.length}`,510,814,9);const content=pdf.stream(bytes(p.join('\n')));pageIds.push(pdf.add(`<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F ${type0} 0 R >> >> /Contents ${content} 0 R >>`));});
 const codes=[...used].sort((a,b)=>a-b);
 const subset=subsetReportFont(font.bytes,codes.map(code=>metrics.getUint16(code*2)));pdf.stream(subset.bytes,`/Filter /FlateDecode /Length1 ${subset.length}`);pdf.objects[fontFile-1]=pdf.objects.pop()!;
 pdf.set(cid,`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.meta.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /CIDToGIDMap ${glyphMap} 0 R /DW 1000 /W [${codes.map(n=>`${n} [${metrics.getUint16(131072+n*2)}]`).join(' ')}] >>`);
 let cmap='/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /ReportUnicode def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n';
 for(let at=0;at<codes.length;at+=100){const chunk=codes.slice(at,at+100);cmap+=`${chunk.length} beginbfchar\n`+chunk.map(n=>{const h=n.toString(16).padStart(4,'0');return `<${h}> <${h}>`;}).join('\n')+'\nendbfchar\n';}
 cmap+='endcmap CMapName currentdict /CMap defineresource pop end end';pdf.stream(bytes(cmap));pdf.objects[unicode-1]=pdf.objects.pop()!;
 pdf.set(pagesRoot,`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map(id=>id+' 0 R').join(' ')}] >>`);
 pdf.set(catalog,`<< /Type /Catalog /Pages ${pagesRoot} 0 R >>`);
 const output=pdf.save(catalog);if(output.length>8*1024*1024)throw new HttpError(413,'report_export_too_large');return output;
}
