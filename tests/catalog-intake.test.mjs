import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState} from '../src/accounts.mjs';
import {mutate} from '../src/inventory.mjs';
import {publicAsset,applyAsset} from '../src/library.mjs';
import {structuredPurchase,narrow,reviewedPurchase} from '../src/purchase-text.mjs';
import {quickName,intakeScope,poolKey,faces,filteredFaces,confirmation,amountOf,combineUnits} from '../public/intake-selection.mjs';
import {prepareList} from '../public/bulk-intake.mjs';
const text="购买aungpao鸡运会starlympic隐藏2张，购买价211.27和207，赠送starlympic普卡aungpao a 4张； 购买12月日闪clover隐藏，购买价150 和138.83";
function asset(id,series,names){
 return publicAsset({id,active:1,payload:JSON.stringify({category:'小卡',series,ip:'CLOVER',members:JSON.stringify(names),member_images:'{}',image:''})});
}
const a=asset('sports','2026.11 鸡运会Starlympics',['Aungpao · A','Aungpao · 隐藏']);
const b=asset('osaka','2026.12 日本大阪快闪',['CLOVER · 隐藏']);
const assets=[a,b],draft=()=>structuredPurchase(text,assets),check=d=>d.lines.forEach(l=>{if(l.evidence.startsWith("赠送"))l.direction="received";l.checked=confirmation(l)});
test('scope uses accessible series keys and isolates private names',()=>{
 const all=[...assets,...Array.from({length:4},(_,i)=>({...a,private_pool_id:i+1}))],keys=all.map(poolKey);
 for(const k of [[],keys,[keys[0],keys[0]],['private:other']])assert.throws(()=>intakeScope(all,k));
 for(const n of [1,5])assert.equal(intakeScope(all,keys.slice(0,n)).length,n);
 assert.equal(structuredPurchase(text,[...assets,{...a,id:'another'}]),null);
 assert.deepEqual(narrow(text,[...assets,asset('other','2024.12 其他',['Aungpao · 隐藏'])]),assets);
});
test('purchase evidence, questions, prices, batch identity and retry',()=>{
 const d=draft();assert.match(d.lines[2].question,/两笔价格.*团体隐藏/);
 assert.equal(reviewedPurchase(d,assets,text).issues.length,3);
 check(d);const r=reviewedPurchase(d,assets,text);
 assert.deepEqual([r.quantity,r.known_cost,r.unknown_quantity],[8,70710,0]);
 const request={request_key:'sample-1221-lost-response',source:'text',rows:r.rows.map(x=>applyAsset(x,assets.find(a=>a.id===x.shared_id)))};
 const s=emptyState();mutate(s,'intake',request);
 assert.deepEqual(s.batches.map(b=>b.total_cost),[21127,20700,0,15000,13883]);
 const saved=structuredClone(s);mutate(s,'intake',request);assert.deepEqual(s,saved);
});
test('every edit invalidates confirmation and scope is verified again',()=>{
 const d=draft(),run=()=>reviewedPurchase(d,assets,text);check(d);
 assert.ok(reviewedPurchase(d,[a],text).issues.length);
 d.lines[0].prices='211.27 + 208';assert.equal(run().issues[0].index,0);
 check(d);assert.equal(run().known_cost,70810);
 d.lines[1].removed=true;assert.equal(run().quantity,4);delete d.lines[1].removed;
 assert.equal(run().quantity,8);
 for(const prices of ['211.27','211.27 +','211.27 ++ 208','-2 + 208','2.003 + 208']){
  d.lines[0].prices=prices;check(d);assert.ok(run().issues.length);
 }
 d.lines[0].prices='211.27 + 207';d.lines[0].variant_id=b.variants[0].id;check(d);assert.ok(run().issues.length);
 d.lines[0].variant_id=a.variants[1].id;d.lines[0].evidence='不在原文';check(d);assert.ok(run().issues.length);
});
test('individual prices grouped without merging unrelated notes or rewriting proposal',()=>{
 const lines=[21127,20700,null,0].map((total_cents,i)=>({shared_id:a.id,variant_id:a.variants[0].id,qty:1,keep:0,evidence:['211.27','207','普卡','赠送'][i],total_cents,note:i===3?'另购':''}));
 const d=combineUnits({lines},text);
 assert.equal(lines[0].qty,1);assert.deepEqual(d.lines.map(amountOf),[41827,null,0]);
});
test('bulk scope and mixed list keeps selected variants, exact cents, explicit zero and unknown',()=>{
 const all=faces(assets),pool=poolKey(a);
 assert.equal(filteredFaces(all,{}).length,0);
 assert.equal(filteredFaces(all,{pool,category:'周边'}).length,0);
 const cards=filteredFaces(all,{pool,version:'隐藏',q:'clover Aungpao'});
 assert.equal(cards.length,1);
 const list=[{card:cards[0],qty:'2',keep:'1',amount:''},{input:{simple:true,name:'挂件'},qty:'1',amount:''}];
 const rows=prepareList(list,'1.00');assert.deepEqual(rows.map(x=>x.total_cost),['0.67','0.33']);
 assert.deepEqual(rows[0].variant_quantities,{[cards[0].id]:2});
 list[0].amount='0';assert.throws(()=>prepareList(list,'1'));
 assert.deepEqual(prepareList(list).map(x=>x.total_cost),['0','']);
 list[0].amount='2.35';list[0].unit=true;assert.equal(prepareList(list)[0].total_cost,'4.70');
 list[0].keep=3;assert.throws(()=>prepareList(list));
});
test('name skips placeholder terms',()=>{
 assert.equal(quickName('未分类','请选择角色'),'');assert.equal(quickName('大阪','无'),'大阪');
 assert.equal(quickName('','CLOVER'),'CLOVER');assert.equal(quickName('大阪','CLOVER'),'大阪 · CLOVER');
});

import {validReceipt} from '../public/intake-selection.mjs';
test('only a matching, complete receipt may clear a pending draft',()=>{
 const req={request_key:'one',rows:[{variant_quantities:{v:3},total_cost:'0'}]};
 const line={item_id:1,batch_id:2,variant_id:"v",qty:3,cost_known:true,total_cost:0},ok={request_key:'one',quantity:3,lines:[line]};
 assert.equal(validReceipt(ok,req),true);
 for(const partial of [null,{}, {...ok,lines:[]},{...ok,request_key:'two'},{...ok,lines:[{...line,qty:1}]}])assert.equal(validReceipt(partial,req),false);
});

test('do not book the last fee as card price or treat outgoing gifts as incoming',()=>{
 for(const tail of ['另付运费，价格5','购买价207']){
  const t='购买鸡运会aungpao隐藏1张，购买价211.27，'+tail,d=structuredPurchase(t,assets);
  assert.equal(d.lines[0].evidence,t);assert.equal(amountOf(d.lines[0]),null);
  check(d);assert.ok(reviewedPurchase(d,assets,t).issues.length);
  d.lines[0].total_amount='211.27';check(d);assert.equal(reviewedPurchase(d,assets,t).known_cost,21127);
 }
 const t='赠送给朋友鸡运会aungpao a 4张';
 assert.equal(structuredPurchase(t,assets).intent,'correction');
 assert.ok(reviewedPurchase(draft(),assets,t).issues.length);
 assert.equal(quickName('待归类','未指定'),'');assert.equal(quickName('大阪','未指定'),'大阪');
});
test('one CP option for legacy cards plus new assets, original asset and version kept',()=>{
 const old={...asset('plain','娃卡',['Kingman · 普卡']),ip:'Kingman'};
 const extra={...asset('sr','娃卡',['King Man · SR','King Man · SSR']),ip:'King Man',cp_id:old.cp_id,pool_id:old.pool_id};
 const all=faces([old,extra]);
 assert.equal(new Set(all.map(x=>x.groupId)).size,1);
 assert.deepEqual(filteredFaces(all,{pool:poolKey(old),group:old.id,q:'king man'}).map(x=>x.asset.id),['plain','sr','sr']);
 assert.doesNotMatch(faces([b])[0].title,/CLOVER · CLOVER/);
});
test('duplicate, omitted, mispriced and wrong face receipts rejected with reserved split',()=>{
 const d=draft();d.lines[1].keep=1;check(d);
 const rows=reviewedPurchase(d,assets,text).rows;
 const req={request_key:'verified-receipt-with-keep',source:'text',rows};
 const s=emptyState();mutate(s,'intake',{...req,rows:rows.map(x=>applyAsset(x,assets.find(a=>a.id===x.shared_id)))});
 const receipt=s.intake_receipts[0];assert.equal(validReceipt(receipt,req),true);
 for(const change of [r=>r.lines[1]=r.lines[0],r=>r.lines[1].total_cost++,r=>r.lines[0].variant_id='other',r=>r.lines[1].cost_known=false,r=>r.lines[2].qty++,r=>r.lines.pop()]){
  const r=structuredClone(receipt);change(r);assert.equal(validReceipt(r,req),false);
 }
});

test('gift recipient and explicit direction are required independently of generic confirmation',()=>{
 for(const who of ['买家','客户','朋友']){
  const t='赠送鸡运会aungpao a 4张给'+who;
  assert.equal(structuredPurchase(t,assets).intent,'correction');
  const d=draft();check(d);assert.match(reviewedPurchase(d,assets,t).issues[0].reason,/送出/);
 }
 for(const t of ['卖家赠送给我鸡运会aungpao a 4张','收到卖家送给我的鸡运会aungpao a 4张']){
  const d=structuredPurchase(t,assets);check(d);assert.equal(reviewedPurchase(d,assets,t).quantity,4);
 }
 const d=draft();check(d);
 for(const direction of [undefined,'sent','received']){
  const l=d.lines[1];l.direction=direction;l.checked=confirmation(l);
  assert.equal(reviewedPurchase(d,assets,text).issues.length,direction==='received'?0:1);
 }
});
test('untouched unit price is pending like a cleared value, explicit zero remains known',()=>{
 const d=draft(),l=d.lines[0];l.cost_mode='unit';
 for(const unit_cost of [undefined,'','0']){
  l.unit_cost=unit_cost;check(d);
  const r=reviewedPurchase(d,assets,text);assert.equal(r.unknown_quantity,unit_cost==='0'?0:2);
  assert.equal(r.rows[0].total_cost,unit_cost==='0'?'0.00':'');
  l.needs_amount=true;assert.equal(reviewedPurchase(d,assets,text).issues.length,unit_cost==='0'?0:1);delete l.needs_amount;
 }
});
