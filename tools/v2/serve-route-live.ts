// Loopback trial only. No DB, account writes, production config, or saved credentials.
import {createRequire} from 'node:module';
import {routeInput,routeCandidates} from '../../workers/api/src/routing';
import {placesInput,searchPlaces,placesConfig,PlacesError} from '../../workers/api/src/places';
const {createServer}=createRequire(import.meta.url)('./serve-route-app.cjs');
const env={PLACES_PROVIDER:'tomtom',TOMTOM_API_KEY:''};
let lastRoute=0,searches=0;
const server=createServer({live:true,config:()=>placesConfig(env),setKey:(key:string)=>{env.TOMTOM_API_KEY=key;searches=0;},
 places:async(body:unknown)=>{if(searches>=100)throw new PlacesError(429,'places_quota_exceeded');const input=placesInput(body);searches++;return searchPlaces(input,env);},
 route:async(body:unknown)=>{const input=routeInput(body);const wait=Math.max(0,1100-(Date.now()-lastRoute));if(wait)await new Promise(resolve=>setTimeout(resolve,wait));lastRoute=Date.now();return routeCandidates(input,{ROUTING_URL:'https://valhalla1.openstreetmap.de/route',ROUTING_CLIENT_ID:'accident-api-local-feasibility'});}});
server.listen(8794,'127.0.0.1',()=>console.log('Live local trial: http://127.0.0.1:8794/?theme=light | key entry: /local/places-key (memory only; 100 search cap)'));
