import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
test('TDX migration is additive and idempotent; preserves distinct events and quarantines coordinates',async()=>{
 const pg=new PGlite();try{
  await pg.exec('CREATE TABLE accident_data(id integer primary key); INSERT INTO accident_data VALUES(1)');
  const migration=await readFile(new URL('../migrations/0013_historical_accidents.sql',import.meta.url),'utf8');
  await pg.exec(migration);await pg.exec(migration);
  await pg.query(`INSERT INTO historical_accident_datasets VALUES('fixture','TPE','https://tdx.transportdata.tw','2016-01-01','2022-12-31',$1,3,2,'{}',false,now())`,['a'.repeat(64)]);
  const insert=`INSERT INTO historical_accident_records VALUES('fixture',$1,'A2','2022-12-01T00:00:00+08:00',$2,$3,'公開路口',null,$4) ON CONFLICT DO NOTHING`;
  for(const id of ['a','b'])await pg.query(insert,['tdx-tpe-'+id.repeat(64),25.03,121.56,null]);
  await pg.query(insert,['tdx-tpe-'+'a'.repeat(64),25.03,121.56,null]);
  await pg.query(insert,['tdx-tpe-'+'c'.repeat(64),0,0,'missingCoordinate']);
  await assert.rejects(pg.query(insert,['tdx-tpe-'+'d'.repeat(64),22.63,120.3,null]));
  assert.equal((await pg.query<{count:number}>('SELECT count(*)::int AS count FROM historical_accident_records')).rows[0].count,3);
  assert.equal((await pg.query('SELECT * FROM accident_data')).rows.length,1);
  const verified=await pg.query(`UPDATE historical_accident_datasets SET complete=true WHERE id='fixture' AND expected_count=(SELECT count(*) FROM historical_accident_records) AND mapped_count=(SELECT count(*) FROM historical_accident_records WHERE coordinate_issue IS NULL) RETURNING complete`);
  assert.equal(verified.rows.length,1);
 }finally{await pg.close();}
});
