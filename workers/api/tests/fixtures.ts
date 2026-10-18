import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {readFile} from 'node:fs/promises';
import type {AuthFactory} from '../src/auth';

export const fixtureAuth:AuthFactory=()=>({handler:async()=>new Response(null,{status:404}),api:{getSession:async()=>({user:{id:'test-user',email:'fixture@example.invalid',name:'fixture'},session:{id:'fixture'}})}});
export const writeHeaders={Origin:'https://worker.test'};
export async function prepareDatabase(){
    const pg=new PGlite({extensions:{pgcrypto}});
    await pg.exec('CREATE TABLE user_reports (id SERIAL PRIMARY KEY, accident_type TEXT, location_name TEXT, situation TEXT, description TEXT, image_url TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION)');
    for(const file of ['001-binary-photos.sql','002-auth.sql','003-owned-reports.sql','004-rider-profile.sql','005-report-resolution.sql','006-avatar-motorcycle-age.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
    await pg.exec(await readFile(new URL('../migrations/007-rides.sql',import.meta.url),'utf8'));
    await pg.exec(await readFile(new URL('../migrations/008-ride-reports.sql',import.meta.url),'utf8'));
    await pg.exec(await readFile(new URL('../migrations/009-fuel-preferences.sql',import.meta.url),'utf8'));
    await pg.exec(await readFile(new URL('../migrations/010-report-lifecycle.sql',import.meta.url),'utf8'));
    await pg.exec(await readFile(new URL('../migrations/011-government-demo.sql',import.meta.url),'utf8'));
    await pg.exec("INSERT INTO auth_user (id,name,email,created_at,updated_at) VALUES ('test-user','fixture','fixture@example.invalid',now(),now())");
    return pg;
}
