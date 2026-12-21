// Always in memory. Only reads a public metadata snapshot. No remote bindings.
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

import {scope,plan,reference,apply,rollbackSimulation,fingerprint} from './catalog-plan.mjs';
import {publicAsset} from '../src/library.mjs';
import {catalogAsset} from '../src/catalog-directory.mjs';
import {pools,matches} from '../public/pool-center-core.mjs';
import {sourceMatch} from '../public/link-review-core.mjs';
import {emptyState} from '../src/accounts.mjs';

const [folder,baseline,out]=process.argv.slice(2);
const frozen=scope(folder);
const existing=JSON.parse(fs.readFileSync(baseline))[0].results.map(x=>({
 id:x.id,active:1,payload:JSON.stringify({...x,identity:JSON.parse(x.identity_info||'null'),member_images:'{}'})
}));
const db=new DatabaseSync(':memory:');
for(const file of fs.readdirSync('migrations').sort())db.exec(fs.readFileSync('migrations/'+file,'utf8'));
const insert=db.prepare('INSERT INTO shared_assets VALUES(?,?,1,0)');
for(const r of existing)insert.run(r.id,r.payload);
const s=emptyState(),a=publicAsset(existing[0]);
s.items.push({id:1,shared_id:a.id,member_images:'{"demo":"local-old"}',pool_id:a.pool_id,cp_id:a.cp_id});
s.batches.push({id:1,item_id:1,variant_id:a.variants[0].id,remaining:3,cost:100,qty:5});
s.sales.push({id:1,item_id:1,qty:2});s.allocations.push({sale_id:1,batch_id:1,qty:2});
db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('mock','mock','mock','-','-','user','active',0,0,1,JSON.stringify(s));
const digest=()=>fingerprint(db);
const before=digest(),original=db.prepare('SELECT * FROM shared_assets ORDER BY rowid').all();
const first=plan(frozen,existing);
fs.mkdirSync(out,{recursive:true});
const write=(name,v)=>fs.writeFileSync(out+'/'+name,JSON.stringify(v,null,1)+'\n');
write('diff.json',first.audit);
assert.deepEqual(before,digest());
assert.equal(first.counts.候选,6149);assert.ok(!first.counts.冲突);
assert.throws(()=>apply(db,frozen,{interruptAfter:3}),/演练中断/);
assert.deepEqual(digest(),before);
const applied=apply(db,frozen),after=digest(),second=apply(db,frozen);
assert.equal(second.additions.length,0);assert.deepEqual(after,digest());
assert.deepEqual(db.prepare('SELECT * FROM shared_assets ORDER BY rowid LIMIT ?').all(original.length),original);
for(const k in before)if(k!=='shared_assets')assert.deepEqual(after[k],before[k]);
const cards=db.prepare('SELECT * FROM shared_assets').all().map(publicAsset).map(catalogAsset);
const all=pools(cards).filter(p=>p.category==='小卡');
assert.equal(all.length,126);
assert.equal(all.filter(p=>matches(p,{collectible:'套卡'})).length,39);
assert.equal(all.filter(p=>matches(p,{query:'FANIVAL'})).length,0);
for(const row of frozen.series){
 const pool=all.find(p=>p.name===row.系列名称);
 assert.equal(pool.collectible,row.收藏分类);
 assert.equal(pool.assets.flatMap(a=>a.variants).length,+row.款数);
}
for(const row of frozen.pools){
 const hit=sourceMatch(row.图鉴链接,[],cards);
 assert.equal(hit?.asset.series,row.系列名称);
}
assert.equal(cards.flatMap(a=>Object.keys(a.catalog_refs||{})).length,8049);
const old=JSON.parse(db.prepare('SELECT payload FROM accounts').get().payload);
assert.equal(old.batches[0].variant_id,publicAsset(original[0]).variants[0].id);
// This database is disposable and has no user writes. Only undo the exact newly inserted rows.
rollbackSimulation(db,applied.additions,before);
assert.deepEqual(digest(),before);
const report={isolated:true,verifiedLinks:152,series:all.length,counts:first.counts,second:second.counts,addedGroups:applied.additions.length,
 images:Object.fromEntries([...new Set(first.audit.map(x=>x.image))].map(k=>[k,first.audit.filter(x=>x.image===k).length])),
 before,after,rollback:digest(),originalRowsPreserved:true};
write('report.json',report);
write('reference.json',reference(frozen));
console.log(report.counts,report.second,report.addedGroups,Object.keys(before).length);
