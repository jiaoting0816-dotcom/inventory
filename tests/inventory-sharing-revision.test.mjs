import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState} from '../src/accounts.mjs';
import {mutate,previewSummarySale} from '../src/inventory.mjs';
import {inventorySummaries} from '../src/inventory-summary.mjs';
import {previewBatchDeletions} from '../src/batch-deletion.mjs';
import {allowedStock} from '../src/inventory-shares.mjs';
import {imageCorrectionKey} from '../src/catalog-images.mjs';
import {shareImage} from '../src/share-images.mjs';

function fixture(){
 const s=emptyState();
 const item={category:'小卡',series:'2026.11 示例',ip:'clover',name:'示例',members:'["keen"]',member_images:'{}',variants:[{id:'keen-1',name:'keen'}]};
 s.items=[{...item,id:1},{...item,id:2}];
 s.batches=[[1,1,'2026-11-03',4,480,false],[2,2,'2026-11-02',2,200,false],[3,1,'2026-11-01',3,100,true]].map(([id,item_id,date,qty,cost,reserved])=>({
  id,item_id,date,qty,remaining:qty,reserved,member:'keen',variant_id:'keen-1',total_cost:cost,remaining_cost:cost
 }));
 return s;
}
test('summary sale takes FIFO across sources and skips reserved, replay is idempotent',()=>{
 const s=fixture(),r={item_id:1,cards:[{id:'keen-1',qty:3}],gross:'15.01',shipping:'5',date:'2026-11-04',request_key:'summary-sale-test-0001'};
 const p=previewSummarySale(s,r);assert.equal(p.cost,320);assert.equal(p.revenue,1001);
 assert.equal(s.orders.length,0);
 mutate(s,'summary-sale',{...r,token:p.token});assert.deepEqual(s.batches.map(b=>b.remaining),[3,0,3]);
 assert.deepEqual(s.allocations.map(a=>[a.batch_id,a.qty,a.cost]),[[2,2,200],[1,1,120]]);
 const saved=structuredClone(s);mutate(s,'summary-sale',{...r,token:p.token});assert.deepEqual(s,saved);
 assert.throws(()=>previewSummarySale(s,{...r,request_key:'summary-sale-test-0002',cards:[{id:'keen-1',qty:4}]}),/不足/);
 mutate(s,'undo',{id:s.sales[0].id});
 mutate(s,'summary-sale',{...r,token:p.token});
 assert.equal(s.sales.length,0);
});
test('batch cleanup previews all, rejects stale or linked rows atomically, and preserves deleted batch IDs',()=>{
 const s=fixture(),r={batch_ids:[1,2],reason:'重复录入',request_key:'delete-many-test-0001'};
 const p=previewBatchDeletions(s,r);assert.deepEqual(p.rows.map(x=>x.quantity),[4,2]);
 const o={...r,token:p.token};
 const conflict=structuredClone(s);conflict.allocations.push({batch_id:2,sale_id:1,qty:1});
 const before=structuredClone(conflict);assert.throws(()=>mutate(conflict,'delete-batches',o));assert.deepEqual(conflict,before);
 mutate(s,'delete-batches',o);assert.deepEqual(s.batches.map(b=>[b.id,b.remaining]),[[1,0],[2,0],[3,3]]);
 assert.equal(s.batches[1].deletion.before.total_cost,200);
 const saved=structuredClone(s);mutate(s,'delete-batches',o);assert.deepEqual(s,saved);
});
test('catalog image beats inherited older copies and explicitly chosen personal photo still wins',()=>{
 const s=fixture();s.items[0].member_images='{"keen":"old"}';
 const asset={...s.items[0],member_images:'{"keen":"current"}'};
 assert.equal(inventorySummaries(s,[asset])[0].cards[0].image,'old');
 const evidence=new Set([imageCorrectionKey(1,'keen-1','old')]);
 assert.equal(inventorySummaries(s,[asset],evidence)[0].cards[0].image,'current');
 s.items[0].member_images='{'+JSON.stringify('keen')+':'+JSON.stringify('personal')+'}';
 s.items[0].personal_images={'keen-1':'keen'};
 assert.equal(inventorySummaries(s,[asset],evidence)[0].cards[0].image,'personal');
 assert.deepEqual(s.batches.map(b=>b.remaining),[4,2,3]);
});
test('specified pool scope follows stable reference and excludes a future pool with a reused label',()=>{
 const first={series:'改名',anchors:[['asset','old']]},second={series:'原名',anchors:[['asset','new']]};
 assert.deepEqual(allowedStock([first,second],{scope:'selected',anchors:'[["asset","old"]]'}),[first]);
 assert.equal(allowedStock([first,second],{scope:'all'}).length,2);
});
test('share JPEG removes metadata and trailing data while retaining scan pixels',()=>{
 const bytes=Uint8Array.of(255,216,255,225,0,4,65,66,255,218,0,2,1,2,255,0,3,255,217,99);
 assert.deepEqual([...shareImage(bytes,'image/jpeg')],[255,216,255,218,0,2,1,2,255,0,3,255,217]);
});
