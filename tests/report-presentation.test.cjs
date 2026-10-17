const {test}=require('node:test'),assert=require('node:assert/strict');
const presentation=require('../JS/reportPresentation.js');
test('report types stay bounded, descriptions preserve other text, and construction never offers minor crashes',()=>{
 assert.equal(presentation.displayType('早餐很好吃'),'其他');assert.equal(presentation.description('其他','淹水','外側車道'),'淹水：外側車道');
 assert.ok(presentation.situations('車禍').includes('輕微事故/不影響交通'));assert.ok(!presentation.situations('施工').some(value=>value.includes('事故')));
});
test('report age and expiration are honest about unknown timestamps and expire exactly at their deadline',()=>{
 const now=Date.parse('2026-10-13T12:00:00Z');assert.equal(presentation.age('2026-10-13T11:53:00Z',now),'7 分鐘前通報');assert.equal(presentation.age(null,now),'通報時間待確認');
 assert.equal(presentation.expired({expiresAt:'2026-10-13T12:00:00Z'},now),true);assert.equal(presentation.expired({expiresAt:'2026-10-13T12:00:01Z'},now),false);
 assert.equal(presentation.historical({createdAt:null},now),true);assert.equal(presentation.historical({freshness:'historical'},now),true);
 assert.equal(presentation.historical({createdAt:'2026-10-13T11:53:00Z',expiresAt:'2026-10-13T12:00:01Z'},now),false);
 assert.match(presentation.age('2026-10-10T00:00:00Z',now),/2026\/10\/10 通報/);
});
