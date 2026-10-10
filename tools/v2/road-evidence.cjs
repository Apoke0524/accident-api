// OSM/engine screening only. No result certifies Taiwanese white-plate legality.
const {segmentDistanceM}=require('./route-exposure.cjs');
function decodeShape(encoded){
 if(typeof encoded!=='string'||!encoded.length)throw Error('invalid_encoded_shape');
 let cursor=0,lat=0,lng=0;const result=[];
 function value(){let bits=0,shift=0,part;
  do{if(cursor>=encoded.length||shift>30)throw Error('invalid_encoded_shape');part=encoded.charCodeAt(cursor++)-63;
   if(part<0||part>63)throw Error('invalid_encoded_shape');bits|=(part&31)<<shift;shift+=5;
  }while(part>=32);
  return bits&1?~(bits>>>1):bits>>>1;
 }
 while(cursor<encoded.length){lat+=value();lng+=value();const p=[lng/1e6,lat/1e6];if(Math.abs(p[0])>180||Math.abs(p[1])>90)throw Error('invalid_encoded_shape');result.push(p);}
 if(result.length<2)throw Error('invalid_encoded_shape');return result;
}
function screenTrace(data){
 if(!data||!Array.isArray(data.edges)||!data.edges.length)throw Error('missing_road_evidence');
 const coordinates=decodeShape(data.shape),issues=[],roadClasses={},roads=[];
 for(const [index,e] of data.edges.entries()){
  if(!e||!Number.isSafeInteger(e.way_id)||e.way_id<=0||!Number.isInteger(e.begin_shape_index)||!Number.isInteger(e.end_shape_index)||e.begin_shape_index<0||e.end_shape_index<=e.begin_shape_index||e.end_shape_index>=coordinates.length)throw Error('invalid_road_evidence');
  roadClasses[e.road_class||'unknown']=(roadClasses[e.road_class||'unknown']||0)+1;
  const flags=[];
  if(e.road_class==='motorway')flags.push('motorway_review');
  if(e.road_class==='trunk'||e.use==='ramp')flags.push('major_road_or_ramp_review');
  if(!['road','turn_channel','alley','culdesac','ramp'].includes(e.use))flags.push('non_standard_road_review');
  if(!['motorway','trunk','primary','secondary','tertiary','unclassified','residential','service_other'].includes(e.road_class)||!['forward','backward','both'].includes(e.traversability)||typeof e.forward!=='boolean')flags.push('missing_direction_metadata');
  if(e.bridge||e.tunnel)flags.push('bridge_or_tunnel_review');
  if(flags.length)issues.push({edgeIndex:index,wayId:e.way_id,flags});
  roads.push({wayId:e.way_id,begin:e.begin_shape_index,end:e.end_shape_index,names:e.names||[],roadClass:e.road_class,use:e.use,forward:e.forward,flags});
 }
 const covered=new Uint8Array(coordinates.length-1);
 for(const r of roads)for(let i=r.begin;i<r.end;i++)covered[i]=1;
 if(covered.some(x=>!x))issues.push({flags:['incomplete_geometry_coverage']});
 return {status:issues.length?'needs_review':'no_screening_flags',legalNetworkVerified:false,
  graphVersion:data.osm_changeset??null,coordinates,roadClasses,roads,issues};
}
function locateRisk(point,data,{maximumDistanceM=30,ambiguityGapM=10}={}){
 if(!Array.isArray(point)||point.length<2||point.some(v=>!Number.isFinite(v))||Math.abs(point[0])>180||Math.abs(point[1])>90||!Number.isFinite(maximumDistanceM)||maximumDistanceM<=0||!Number.isFinite(ambiguityGapM)||ambiguityGapM<0)throw Error('invalid_risk_location');
 if(!Array.isArray(data?.edges))return {status:'missing_evidence',wayId:null};
 const candidates=new Map();
 for(const e of data.edges){
  const id=e?.edge_info?.way_id,lng=e?.correlated_lon,lat=e?.correlated_lat;
  // Profile filtering is not a legal certificate. Unknown access cannot establish a match.
  if(!Number.isSafeInteger(id)||id<=0||e.edge?.access?.moped!==true||typeof lng!=='number'||typeof lat!=='number'||!Number.isFinite(lng)||!Number.isFinite(lat)||Math.abs(lng)>180||Math.abs(lat)>90)continue;
  const distanceM=segmentDistanceM(point,[lng,lat],[lng,lat]);
  const previous=candidates.get(id);if(!previous||distanceM<previous.distanceM)candidates.set(id,{wayId:id,distanceM,names:e.edge_info.names||[]});
 }
 const ranked=[...candidates.values()].sort((a,b)=>a.distanceM-b.distanceM||a.wayId-b.wayId);
 if(!ranked.length)return {status:'no_model_access_evidence',wayId:null};
 if(ranked[0].distanceM>maximumDistanceM)return {status:'too_far',wayId:null,nearestDistanceM:ranked[0].distanceM};
 if(ranked.length>1&&ranked[1].distanceM<=maximumDistanceM&&ranked[1].distanceM-ranked[0].distanceM<ambiguityGapM)return {status:'ambiguous_roads',wayId:null,candidates:ranked.slice(0,2)};
 return {status:'provisional_way_match',...ranked[0],legalNetworkVerified:false,directionKnown:false};
}
module.exports={decodeShape,screenTrace,locateRisk};
