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
