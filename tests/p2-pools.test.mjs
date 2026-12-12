import test from 'node:test';
import assert from 'node:assert/strict';
import {inventorySummaries,catalogForViewer} from '../src/inventory-summary.mjs';
import {publicAsset,applyAsset} from '../src/library.mjs';
import {emptyState} from '../src/accounts.mjs';
import {mutate} from '../src/inventory.mjs';
import {parseCards,mergeSource} from '../src/link-source.mjs';
import {sourceMatch,confirmed,confirmCard} from '../public/link-review-core.mjs';
import {relinkDrafts} from '../public/pool-navigation-state.mjs';
const url='https://cards.shiishopping.com/#collection/existing-0192';
const old=publicAsset({id:'asset-one',active:1,payload:JSON.stringify({category:'原分类',series:'原系列',ip:'dt',source:{url},members:'["Dew"]',member_images:'{}'})});
const renamed={...old,series:'新系列',category:'新分类',ip:'DewTee'};
const intake=(s,a,name)=>mutate(s,'intake',{rows:[applyAsset({name,member_quantities:{Dew:2},cost_mode:'total',total_cost:'11.33'},a)]});
test('catalog labels change by ID without rewriting prior purchases or duplicating styles',()=>{
 const s=emptyState();intake(s,old);
 const before=structuredClone(s),[summary]=inventorySummaries(s,[renamed]);
 assert.equal(summary.name,'新系列 · DewTee');assert.equal(summary.category,'新分类');assert.deepEqual(s,before);
 intake(s,renamed);assert.equal(s.items.length,1);assert.equal(s.batches.length,2);assert.deepEqual(s.batches[0],before.batches[0]);
 assert.equal(s.items[0].name,before.items[0].name);
});
test('personal names and unlinked items are preserved; viewer-specific purchase flags',()=>{
 const s=emptyState();intake(s,old,'我的纪念册');
 assert.equal(inventorySummaries(s,[renamed])[0].name,'我的纪念册');
 assert.equal(catalogForViewer(s,[renamed])[0].has_intake,true);
 assert.equal(catalogForViewer(emptyState(),[renamed])[0].has_intake,false);
 delete s.items[0].shared_id;delete s.items[0].pool_id;
 assert.equal(catalogForViewer(s,[old])[0].has_intake,false);
 assert.equal(inventorySummaries(s,[renamed])[0].series,'原系列');
});
test('exact source duplicate distinguishes catalog, stock, private scope and in-progress records',()=>{
 const record={id:'a',source_id:'existing-0192'},assets=[old,{...renamed,id:'personal',scope:'private',private_pool_id:'private-a',has_intake:true}];
 assert.equal(sourceMatch(url,[],assets).inStock,false);
 assert.equal(sourceMatch(url,[record],[]).record.id,'a');
 assert.equal(sourceMatch(url,[{...record,saved:{scope:'private',id:'private-a'}}],assets).inStock,true);
 for(const value of [url+'?bad',url.replace('cards.','x.'),url.replace('0192','0129')])assert.equal(sourceMatch(value,[],assets),null);
});
test('rename carries pending request, quantities and prices; no combining drafts on collision',()=>{
 const d={pending:{request_key:'key',rows:[{shared_id:old.id}]},quantities:{[old.variants[0].id]:2},costs:{[old.variants[0].id]:3}};
 const a={old:d},p=[{id:'next',assets:[renamed]}];relinkDrafts(a,p);assert.deepEqual(a,{next:d});
 const b={old:d,next:{note:'independent'}};relinkDrafts(b,p);assert.equal(b.old,d);assert.equal(b.next.note,'independent');
});
test('default regular only on unambiguous solo version, preserve explicit and manually confirmed variants',()=>{
 const card={id:'a',name:'Dew',artist_ids:['x'],collection_id:'set'},artists=[{id:'x',name:'Dew'}];
 const read=(rows,assets=[old])=>parseCards({id:'set'},rows,artists,assets);
 const [one]=read([card]);assert.equal(one.version,'普卡');assert.equal(confirmed(one),false);
 assert.equal(read([card],[])[0].version,'');assert.equal(read([{...card,rarity:'SR'}])[0].version,'SR');
 assert.deepEqual(read([card,{...card,id:'b',secret_card:true}]).map(c=>c.version),['','隐藏']);
 const manual=confirmCard({...one,version:'特别版'});const [merged]=mergeSource([manual],[one]).cards;
 assert.equal(merged.version,'特别版');assert.ok(confirmed(merged));
});
test('published title alone needs no card review; changed cards require explicit confirmation', async()=>{
 const {needsReview,editable}=await import('../public/link-review-core.mjs');
 const p={name:'原系列',saved:{scope:'public'},cards:[{id:'1',member:'A',version:'普卡'},{id:'2',member:'B',version:'普卡'}]};
 p.published_snapshot=editable(p);p.name='新标题';assert.equal(p.cards.filter(c=>needsReview(p,c)).length,0);
 p.cards[0].version='隐藏';assert.deepEqual(p.cards.filter(c=>needsReview(p,c)).map(c=>c.id),['1']);
 confirmCard(p.cards[0]);assert.equal(needsReview(p,p.cards[0]),false);
});

import {financeGroups,financePreview} from '../src/bulk-finance.mjs';
import {reviewIssues,suggestRegular} from '../public/link-review-core.mjs';
const ppw=publicAsset({id:'asset-one',active:1,payload:JSON.stringify({category:'原分类',series:'原系列',ip:'PPW',members:'["Pond","Phuwin"]',member_images:'{}'})});
test('PPW pair secret does not count as a second solo version; choosing PPW keeps manual edits',()=>{
 const people=[{name:'Pond',id:1},{name:'Phuwin',id:2}];
 const cards=['Pond','Phuwin','PondPhuwin - Secret'].map((name,i)=>({name,collection_id:'pool',id:'c'+i,artist_ids:i===2?[1,2]:[i+1]}));
 const read=(assets,rows=cards)=>parseCards({id:'pool'},rows,people,assets).map(c=>({...c,id:c.source_id}));
 const rows=read([ppw]);assert.deepEqual(rows.map(c=>c.version),['普卡','普卡','隐藏']);
 rows[2].group='PPW';assert.deepEqual(reviewIssues({cards:rows.map(confirmCard)}),[]);
 const jasper={ip:'JASPER',members:'["Pond"]'};
 const [c]=read([ppw,jasper]);assert.equal(c.version,'');assert.equal(suggestRegular(c),false);
 c.group='ppw';assert.equal(suggestRegular(c),true);assert.equal(c.version,'普卡');
 c.version='A';assert.equal(suggestRegular(c),false);assert.equal(c.version,'A');
 c.version='';confirmCard(c);assert.equal(suggestRegular(c),false);
 const multi=read([ppw],[...cards,{...cards[0],id:'c4'}]);assert.equal(multi[0].version,'');assert.equal(suggestRegular(multi[0]),false);
});
test('cost scope follows repeat renames, prevents same-name private or unrelated fills and preserves receipt on replay',()=>{
 const s=emptyState(),current={...ppw,series:'新系列',category:'新分类'},latest={...current,series:'再次改名'};
 const mine={...latest,scope:'private',private_pool_id:'mine',pool_id:'private-mine',id:'private-one',cp_id:'private-ppw'};
 const other={...latest,series:'无关系列',id:'other',pool_id:'pool-other'};
 const add=a=>mutate(s,'intake',{rows:[applyAsset({member_quantities:{Pond:2,Phuwin:1},cost_mode:'total',total_cost:''},a)]});
 add(ppw);const original=structuredClone(s.items[0]),ids=s.batches.map(b=>b.id);
 const edit={category:current.category,series:current.series,ids,total:'1.00',kind:'cost',request_key:'cost-rename-request-001'};
 const oldPreview=financePreview(s,edit,[current]);assert.equal(oldPreview.qty,3);
 add(current);add(mine);add(other);const assets=[latest,mine,other];
 assert.equal(s.items.length,3);const groups=financeGroups(s,assets);assert.equal(groups.length,3);
 assert.throws(()=>mutate(s,'bulk-cost',{...edit,token:oldPreview.token},assets));
 const req={...edit,series:latest.series,anchor:groups.find(g=>g.scope==='public'&&g.series===latest.series).anchor};
 const baseline=structuredClone(s);
 for(const id of [s.batches[4].id,s.batches[6].id])assert.throws(()=>financePreview(s,{...req,ids:[...ids,id],_assets:[latest]},assets));
 assert.throws(()=>financePreview(s,{...req,anchor:undefined},assets));assert.deepEqual(s,baseline);
 const p=financePreview(s,req,assets);assert.deepEqual(p.lines.map(l=>l.total_cost),[67,33]);
 const save=()=>mutate(s,'bulk-cost',{...req,token:p.token},assets);save();const once=structuredClone(s);save();assert.deepEqual(s,once);
 assert.deepEqual(s.batches.slice(2),baseline.batches.slice(2));assert.equal(s.items[0].name,original.name);
 assert.equal(s.cost_entries.length,1);assert.equal(s.cost_entries[0].total,100);
 assert.equal(financePreview(s,{...req,ids:s.batches.slice(2,4).map(b=>b.id)},assets).qty,3);
});
