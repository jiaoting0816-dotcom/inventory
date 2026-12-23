import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {plan,apply,rollbackSimulation,fingerprint} from '../scripts/catalog-plan.mjs';
import {catalogAsset,sourceDiff,directoryMedia} from '../src/catalog-directory.mjs';
import {importPost} from '../src/link-import.mjs';
import {publicAsset} from '../src/library.mjs';
import {pools,matches,buildRows,blankDraft} from '../public/pool-center-core.mjs';
import {sourceMatch} from '../public/link-review-core.mjs';
import index from '../src/catalog-reference.json' with {type:'json'};
const pool='mq6nw5k95zwzt';
const row={处置:'候选',系列号:'S005',系列名称:'日本快闪 · Collectible',候选归属:'TayNew',候选成员或合照:'Tay',版本:'普卡',来源池ID:pool,来源卡面ID:'fake-card',原卡号:'#007',图片处理:'保号待补'};
const sample={rows:[row,{...row,版本:'隱藏',来源卡面ID:'secret',原卡号:'#008'}]};
const base=plan(sample,[]).additions;
const tables=db=>db.exec(readFileSync('migrations/0003_shared_library.sql','utf8'));
test('approved reference has 152 sources in 126 series, 1900 old references, 17 quarantined',()=>{
 const series=new Map(Object.values(index.sources).map(([name,type,date,raw,k])=>[k,type]));
 assert.equal(Object.keys(index.sources).length,152);assert.equal(series.size,126);
 assert.equal(Object.keys(index.lookups).length,1900);assert.equal(index.quarantined.length,17);
 assert.equal([...series.values()].filter(x=>x==='套卡').length,39);
 for(const k of ['S005','S007','S024','S025','S026','S058'])assert.equal(series.get(k),'套卡');
 for(const k of ['S006','S008','S046','S047','S049','S096','S117'])assert.equal(series.get(k),'随机卡');
});
test('public category and link are based on frozen source, not rarity or private names',()=>{
 const a=catalogAsset(publicAsset(base[0])),priv={...a,scope:'private',private_pool_id:'own',catalog_refs:undefined,collectible:undefined};
 const all=pools([a,priv]),p=all.find(x=>x.scope==='public');
 assert.equal(all.length,2);assert.equal(p.collectible,'套卡');
 assert.ok(matches(p,{role:'tn',query:'Collectible Japan #007'}));
 assert.ok(!matches(p,{collectible:'随机卡'}));assert.ok(!matches(p,{query:'FANIVAL'}));
 const hit=sourceMatch('https://cards.shiishopping.com/#collection/'+pool,[],[priv,a]);
 assert.equal(hit.asset.id,a.id);assert.equal(hit.inStock,false);
 const d=blankDraft();d.quantities[a.variants[0].id]='3';
 assert.equal(buildRows(p,d)[0].member_quantities['Tay · 普卡'],3);
 assert.equal(plan(sample,base).counts.已存在,2);
});
test('duplicate source checks reject cross-pool card ID and changed number/ID, not a reused number in another source',()=>{
 for(const patch of [{来源池ID:'different'},{来源卡面ID:'different'},{原卡号:'#001'}]){
  assert.equal(plan({rows:[{...row,...patch}]},base).counts.冲突,1);
 }
 assert.equal(plan({rows:[{...row,来源池ID:'other',系列号:'X',系列名称:'other',来源卡面ID:'another'}]},base).counts.候选,1);
 const rows=['fake-card','changed','new',index.quarantined[0]].map((id,i)=>({collection_id:pool,id,coll_num:['007','008','010','011'][i]}));
 const result=sourceDiff(pool,rows,base.map(publicAsset).map(catalogAsset));
 assert.equal(result.existing,1);assert.equal(result.added.length,1);assert.equal(result.conflicts.length,2);
});
test('interruption, resume, replay, rollback and later references',()=>{
 const db=new DatabaseSync(':memory:');tables(db);db.exec('create table business (ref text)');
 const before=fingerprint(db);
 assert.throws(()=>apply(db,sample,{interruptAfter:1}));assert.deepEqual(before,fingerprint(db));
 const first=apply(db,sample);assert.equal(apply(db,sample).additions.length,0);
 rollbackSimulation(db,first.additions,before);assert.deepEqual(before,fingerprint(db));
 apply(db,sample);db.prepare('INSERT INTO business VALUES (?)').run(first.additions[0].id);
 assert.throws(()=>rollbackSimulation(db,first.additions,before),/后续引用/);
 assert.equal(apply(db,sample).counts.已存在,2);db.close();
});
test('second writer cannot plan against a partial transaction',()=>{
 const path=mkdtempSync(tmpdir()+'/catalog-test-')+'/isolation.sqlite';
 const a=new DatabaseSync(path),b=new DatabaseSync(path);tables(a);
 a.exec('BEGIN IMMEDIATE');assert.throws(()=>apply(b,sample),/locked/);
 a.exec('ROLLBACK');apply(a,sample);assert.equal(apply(b,sample).additions.length,0);a.close();b.close();
});
test('owner-only diff, typed image validation and no redirect or write on failure',async()=>{
 await assert.rejects(importPost({}, {role:'user'},'catalog-diff',{}),e=>e.status===403);
 let fetches=0;
 const read=async()=>{fetches++;return new Response('not a photo',{headers:{'Content-Type':'image/webp'}})};
 assert.equal(await directoryMedia('https://example.com/cards/test.webp',read),null);assert.equal(fetches,0);
 const url='https://img.cards.shiishopping.com/cards/demo.webp';
 assert.equal(await directoryMedia(url,read),null);assert.equal(fetches,1);
 assert.equal(await directoryMedia(url,async()=>new Response('a',{headers:{'Content-Type':'text/html'}})),null);
 assert.equal(await directoryMedia(url,async()=>Response.redirect(url)),null);
});
test('public catalog images use Workers-compatible requests and never follow redirects',async()=>{
 const url='https://img.cards.shiishopping.com/cards/demo.webp';
 const bytes=Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==','base64');
 const calls=[];
 const read=async (href,options)=>{
  calls.push([href,options.redirect]);
  return new Response(bytes,{headers:{'Content-Type':'image/webp'}});
 };
 const image=await directoryMedia(url,read);
 assert.deepEqual(calls,[[url,'manual']]);
 assert.equal(image.httpMetadata.contentType,'image/webp');
 assert.deepEqual(image.body,new Uint8Array(bytes));
 const redirected=await directoryMedia(url,async(href,options)=>{
  calls.push([href,options.redirect]);
  return new Response(bytes,{status:302,headers:{Location:'https://example.org/other.webp','Content-Type':'image/webp'}});
 });
 assert.equal(redirected,null);
 assert.deepEqual(calls,[[url,'manual'],[url,'manual']]);
});
test('new duplicate source slots and moved IDs are all isolated, never first-wins',()=>{
 const rows=[row,{...row,来源卡面ID:'other',原卡号:'7',候选成员或合照:'New'}];
 assert.equal(plan({rows},[]).counts.冲突,2);
 const incoming=rows.map(r=>({collection_id:pool,id:r.来源卡面ID,coll_num:r.原卡号}));
 const diff=sourceDiff(pool,incoming,[]);
 assert.deepEqual(diff.added,[]);assert.equal(diff.conflicts.length,2);
 const moved=sourceDiff(pool,[incoming[0],{...incoming[0],collection_id:'different'}],[]);
 assert.equal(moved.conflicts.length,1);
});
test('all suspect identities stay held, prefixed printed numbers remain distinct',()=>{
 for(const patch of [{原卡号:'999',来源卡面ID:'fake-card'},{原卡号:'',来源卡面ID:'x'},{来源卡面ID:''},{来源池ID:''}]){
  const altered={...row,...patch};
  const {counts}=plan({rows:[altered]},[]);
  if(patch.原卡号!=='999')assert.equal(counts.冲突,1);
 }
 const rows=['N-01','SR-01','SSR-01'].map((s,i)=>({collection_id:pool,coll_num:s,id:'test'+i}));
 assert.equal(sourceDiff(pool,rows,[]).added.length,3);
 const duplicate=sourceDiff(pool,[...rows,{...rows[0],coll_num:'999'}],[]);
 assert.equal(duplicate.added.length,2);assert.equal(duplicate.conflicts.length,2);
 assert.equal(sourceDiff(pool,[{...rows[0],coll_num:''}],[]).added.length,0);
 assert.equal(plan({rows:[row,{...row,原卡号:'999'}]},[]).counts.冲突,2);
});
test('unknown manual cards in the same CP are held even when labels differ',()=>{
 const manual={id:'manual',active:1,payload:JSON.stringify({category:'小卡',series:row.系列名称,ip:'tn',members:'["Tay · 普卡"]',member_images:'{}'})};
 const data={rows:[{...row,候选成员或合照:'Tay Tawan'}]};
 const result=plan(data,[manual]);
 assert.equal(result.additions.length,0);assert.equal(result.counts.冲突,1);
});
test('only the same stable group folds, with original variants, drafts, media and submit targets',async()=>{
 const {entryGroups,entryCards}=await import('../public/pool-entry-filter.mjs');
 const a={id:'first',ip:'kingman',pool_id:'doll',cp_id:'kingman',members:'["kingman"]',variants:[{name:'kingman',id:'original'}],member_images:'{"kingman":"/old"}'};
 const b={...a,ip:'King Man',id:'second',members:'["King Man · SR"]',variants:[{name:'King Man · SR',id:'sr'}]};
 const [g,...others]=entryGroups([a,b,{...a,id:'other',pool_id:'else'},{...a,id:'alien',cp_id:'else'}]);
 assert.equal(others.length,2);assert.equal(entryCards(g,'kingman').length,2);assert.equal(entryCards(g,'SR').length,1);
 assert.equal(entryCards(g,'kingman')[0].image,'/old');
 const draft=blankDraft();draft.quantities={original:'2',sr:'3'};draft.costs={original:'8',sr:'9'};
 const before=structuredClone(draft);
 const rows=buildRows({name:'娃卡',assets:[a,b]},draft);
 assert.deepEqual(rows.map(r=>[r.shared_id,r.variant_quantities,r.total_cost]),[['first',{original:2},'16.00'],['second',{sr:3},'27.00']]);
 assert.deepEqual(draft,before);
});
test('a team matching the hidden card label still shows every underlying asset',async()=>{
 const {entryGroups,entryCards}=await import('../public/pool-entry-filter.mjs');
 const a={id:'1',pool_id:'p',cp_id:'felizz',ip:'felizz',members:'["Sangt"]'};
 const [view]=entryGroups([a,{...a,id:'2',members:'["FELIZZ · 隐藏"]'}]);
 assert.equal(entryCards(view,'felizz').length,2);
 assert.equal(entryCards(view,'隐藏').length,1);
});
