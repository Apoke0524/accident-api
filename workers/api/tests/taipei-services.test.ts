import test from 'node:test';
import assert from 'node:assert/strict';
import {routeInput,routeCandidates} from '../src/routing';
import {placesInput,searchPlaces} from '../src/places';
test('Taipei routing uses scooter costing and rejects cross-city endpoints or exclusions',async()=>{
 const input=routeInput({origin:{lat:25.033,lng:121.5654},destination:{lat:25.047,lng:121.517},excluded:[]});
 const data=await routeCandidates(input,{ROUTING_URL:'https://routing.example.invalid/route'},async(_,init)=>{
  const body=JSON.parse(String(init?.body));assert.equal(body.costing,'motor_scooter');assert.equal(body.costing_options.motor_scooter.use_highways,0);
  return Response.json({code:'Ok',routes:[{distance:5000,duration:600,geometry:{coordinates:[[121.5654,25.033],[121.517,25.047]]}}]});
 });assert.equal(data.candidates.length,1);
 assert.throws(()=>routeInput({...input,destination:{lat:22.63,lng:120.3}}),/outside_route_coverage/);
 assert.throws(()=>routeInput({...input,excluded:[[120.3,22.63]]}),/invalid_route_exclusions/);
 assert.throws(()=>routeInput({...input,destination:{lat:25.0,lng:121.7}}),/outside_route_coverage/);
});
test('Taipei search receives only a public city centre, not GPS or arbitrary provider parameters',async()=>{
 const input=placesInput({query:'玉山銀行',city:'TPE',latitude:25.123456,longitude:121.654321});
 await searchPlaces(input,{PLACES_PROVIDER:'tomtom',TOMTOM_API_KEY:'fixture'},async(url,init)=>{
  if(String(url).endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom'});
  const body=JSON.parse(String(init?.body));assert.deepEqual(body.preferences.geometry.coordinates,[121.5654,25.033]);assert.equal(body.latitude,undefined);assert.equal(JSON.stringify(body).includes('25.123456'),false);
  return Response.json({results:[]});
 });
 assert.throws(()=>placesInput({query:'銀行',city:'https://evil.invalid'}),/invalid_search_request/);
});
