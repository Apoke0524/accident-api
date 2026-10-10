const test=require('node:test'),assert=require('node:assert/strict'),{decodeShape,screenTrace,locateRisk}=require('../tools/v2/road-evidence.cjs');
const trace={shape:'??@@',edges:[{way_id:17,begin_shape_index:0,end_shape_index:1,road_class:'residential',use:'road',forward:true,traversability:'both'}]};
const point=[120.28,22.73];
function edge(id,lng=point[0],access=true){return {edge_info:{way_id:id,names:['測試道路']},correlated_lon:lng,correlated_lat:point[1],edge:{access:{moped:access}}};}
test('Valhalla precision-six shape decoding handles signed deltas and rejects truncated or invalid geometry',()=>{
 assert.deepEqual(decodeShape('??@@'),[[0,0],[-.000001,-.000001]]);
 for(const value of ['', '?', '!!', '_'])assert.throws(()=>decodeShape(value));
});
test('complete road metadata is a screening result, never a legality certificate',()=>{
 const s=screenTrace(trace);assert.equal(s.status,'no_screening_flags');assert.equal(s.legalNetworkVerified,false);assert.equal(s.roads[0].wayId,17);
});
test('major road, ramp, bridge and missing direction evidence require review',()=>{
 const s=screenTrace({...trace,edges:[{...trace.edges[0],road_class:'motorway',use:'ramp',bridge:true,forward:undefined}]});
 assert.equal(s.status,'needs_review');assert.ok(s.issues[0].flags.includes('motorway_review'));assert.ok(s.issues[0].flags.includes('bridge_or_tunnel_review'));assert.ok(s.issues[0].flags.includes('missing_direction_metadata'));
});
test('invalid edge spans or IDs cannot silently attach the entire route to a road',()=>{
 assert.throws(()=>screenTrace({...trace,edges:[{...trace.edges[0],end_shape_index:2}]}));assert.throws(()=>screenTrace({...trace,edges:[{...trace.edges[0],way_id:null}]}));assert.throws(()=>screenTrace({edges:[]}));
});
test('paired directions of one way are not mistaken for two ambiguous parallel roads',()=>{
 const m=locateRisk(point,{edges:[edge(17),edge(17)]});assert.equal(m.status,'provisional_way_match');assert.equal(m.wayId,17);assert.equal(m.directionKnown,false);assert.equal(m.legalNetworkVerified,false);
});
test('similar-distance parallel roads and junctions remain unresolved',()=>{
 const m=locateRisk(point,{edges:[edge(17),edge(18,point[0]+.00004)]});assert.equal(m.status,'ambiguous_roads');assert.equal(m.wayId,null);
});
test('far, missing, denied or unknown access is never guessed to be the nearest usable way',()=>{
 assert.equal(locateRisk(point,{}).status,'missing_evidence');
 assert.equal(locateRisk(point,{edges:[{...edge(17),edge:{access:{}}}]}).status,'no_model_access_evidence');
 assert.equal(locateRisk(point,{edges:[edge(17,point[0],false)]}).wayId,null);assert.equal(locateRisk(point,{edges:[edge(17,point[0]+.01)]}).status,'too_far');
 assert.throws(()=>locateRisk([NaN,22],{}));
});
