// Isolated, disposable PGlite database. Never connects to Neon or production accounts.
import {createRequire} from 'node:module';
import {prepareDatabase} from '../../workers/api/tests/fixtures';
import {createApp,type Database,type Env} from '../../workers/api/src/index';
const {createServer}=createRequire(import.meta.url)('./serve-route-app.cjs');
async function main(){
const pg=await prepareDatabase();
await pg.query("INSERT INTO auth_user (id,name,email,created_at,updated_at) VALUES ('local-route-review','路線測試','review@example.invalid',now(),now())");
const store:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]};
const app=createApp(()=>store,()=>({handler:async()=>new Response(null,{status:404}),api:{getSession:async()=>({user:{id:'local-route-review',name:'路線測試',email:'review@example.invalid'},session:{id:'local-only'}})}}));
const env:Env={RIDES_ENABLED:'1'};
const server=createServer({rides:(request:Request)=>app.fetch(request,env)});
const cleanup=setInterval(()=>void app.scheduled({},env),3600000);
server.listen(8795,'127.0.0.1',()=>console.log('Isolated rider-data preview: http://127.0.0.1:8795/?theme=light'));
process.on('SIGTERM',()=>{clearInterval(cleanup);server.close(()=>void pg.close());});
}
void main().catch(()=>{console.error('Cannot start isolated rider preview.');process.exitCode=1;});
