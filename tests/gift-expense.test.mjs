import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState} from '../src/accounts.mjs';
import {mutate,previewSummarySale} from '../src/inventory.mjs';
import {giftPlan} from '../src/gift-expense.mjs';
import {validateBackup} from '../src/backup.mjs';
function fixture(){
 const s=emptyState();
 for(const [id,series,ip] of [[1,'大阪','gb'],[2,'新加坡','sk']]){
  s.items.push({id,category:'小卡',series,ip,name:ip,members:'["A"]',member_images:'{}',variants:[{id:'v'+id,name:'A'}]});
  s.batches.push({id,item_id:id,date:'2026-11-01',qty:3,remaining:3,member:'A',variant_id:'v'+id,cost:id===1?33:0,total_cost:id===1?100:0,remaining_cost:id===1?100:0,cost_known:id===1,reserved:false,note:'',location:''});
 }
 return s;
}
const request={item_id:1,date:'2026-12-01',gross:'2',shipping:'0.10',cards:[{id:'v1',qty:1}],note:'随单',
 request_key:'gift-expense-test-001',gifts:[{id:'v1',item_id:1,qty:1},{id:'v2',item_id:2,qty:1}]};
test('跨系列随单赠品扣减在销售后，销售数量收入不变；整单撤销和重试守恒',()=>{
 const s=fixture(),p=previewSummarySale(s,request);
 assert.equal(p.gift_lines[0].cost,34);assert.equal(p.gift_lines[1].known,false);
 const r={...request,token:p.token,gift_token:p.gift_token};
 mutate(s,'summary-sale',r);mutate(s,'summary-sale',r);
 assert.deepEqual(s.sales.map(x=>[x.qty,x.revenue,x.cost]),[[1,190,33]]);
 assert.equal(s.batches[0].remaining_cost,33);
 assert.deepEqual(validateBackup(s).gifts,s.gifts);
 assert.deepEqual(validateBackup(s).gift_events,s.gift_events);
 mutate(s,'undo',{id:1});mutate(s,'summary-sale',r);
 assert.equal(s.sales.length,0);assert.equal(s.gifts.reduce((n,g)=>n+g.sent_cost,0),0);
 assert.deepEqual(s.batches,fixture().batches);
});
test('赠品超量或并发变化，销售及赠品整笔不写',()=>{
 const s=fixture(),p=previewSummarySale(s,request);
 assert.throws(()=>previewSummarySale(s,{...request,gifts:[{id:'v1',item_id:1,qty:3}]}),/不足/);
 s.batches[1].reserved=true;const before=structuredClone(s);
 assert.throws(()=>mutate(s,'summary-sale',{...request,token:p.token,gift_token:p.gift_token}));
 assert.deepEqual(s,before);
});
test('散装转入仅记一次，历史待赠不动，冲销恢复原批次与分币',()=>{
 const s=fixture(),r={...request,gifts:request.gifts.slice(0,1)};
 mutate(s,'gift-move',{action:'transfer',id:1,qty:1,note:'旧待赠',request_key:'legacy-test-12345678'});
 const before=structuredClone(s);r.gift_token=giftPlan(s,r).token;
 mutate(s,'gift-expense',r);mutate(s,'gift-expense',r);
 assert.equal(s.gifts[1].sent_cost,34);assert.equal(s.gifts[1].remaining,0);
 const reverse={request_key:'reverse-gift-expense-001',qty:1,cost:34,id:2,note:'误选',known:true};
 mutate(s,'reverse-loose',reverse);mutate(s,'reverse-loose',reverse);
 assert.deepEqual(s.batches,before.batches);assert.deepEqual(s.gifts[0],before.gifts[0]);
 assert.equal(s.gift_events.length,3);
});
test('偏好独立保存且不改变财务状态',()=>{
 const s=emptyState(),display={cost:false,average:true,net:false,profit:true,gift:true,after:false,series:true,category:false,scope:'held'};
 mutate(s,'preferences',{display,showFinance:true,entryMode:'simple'});
 assert.deepEqual(validateBackup(s).preferences.display,display);
 assert.throws(()=>mutate(s,'preferences',{display:{...display,scope:'xxx'},showFinance:true,entryMode:'simple'}));
});

import {financePreview} from '../src/bulk-finance.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const totals=vm.runInNewContext(readFileSync(new URL('../public/finance.js',import.meta.url),'utf8')+'\nfinanceTotals');
test('分类清空仍计利润，历史待赠排除，未知支出补录后恢复分摊并可撤销',()=>{
 const s=fixture(),r={...request,cards:[{id:'v1',qty:3}],gifts:request.gifts.slice(1)};
 const p=previewSummarySale(s,r);
 mutate(s,'summary-sale',{...r,token:p.token,gift_token:p.gift_token});
 assert.equal(totals(s,[s.items[0]]).qty,0);
 assert.equal(totals(s,[s.items[0]]).profit,90);
 assert.equal(totals(s).giftPending,1);
 const patch={category:'小卡',series:'新加坡',kind:'cost',ids:[2],total:'1.01'};
 mutate(s,'bulk-cost',{...patch,token:financePreview(s,patch).token});
 assert.equal(totals(s).gift,34);
 assert.equal(totals(s).giftPending,0);
 assert.equal(totals(s).cost,67);
 assert.equal(totals(s).after,56);
 assert.equal(totals(s).after,s.items.reduce((n,i)=>n+totals(s,[i]).after,0));
 mutate(s,'undo',{id:1});assert.equal(totals(s).gift,0);assert.equal(totals(s).cost,201);
});
test('混合已知与未知销售成本，筛选净收入按销售行，不重扣邮费，不把待核算利润计入',()=>{
 const s=fixture();
 s.sales=[{item_id:1,order_id:1,qty:1,revenue:551,cost:33,cost_known:true},{item_id:2,order_id:1,qty:1,revenue:550,cost:0,cost_known:false}];
 assert.equal(totals(s).net,1101);
 assert.equal(totals(s,[s.items[0]]).net,551);
 assert.equal(totals(s).profit,518);
 assert.equal(totals(s).pending,1);
 assert.equal(totals(s).average,null);
});
