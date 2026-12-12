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

function report(){
 const items=[1,2,3].map(id=>({id,category:'卡',series:id===3?'乙':'甲'}));
 const sales=[{id:1,item_id:1,order_id:1,revenue:3000,cost:2142},{id:2,item_id:2,order_id:1,revenue:800,cost:500}];
 const display={cost:false,profit:true,average:false,net:false,gift:false,after:false,category:true,series:true};
 const db={items,sales,gifts:[{item_id:3,sent:1,sent_cost:120}],batches:[],preferences:{display}};
 const yuan=n=>'¥'+(n/100).toFixed(2);
 const ui=vm.runInNewContext(readFileSync(new URL('../public/finance.js',import.meta.url),'utf8')+
  '\n({compactFigures,csvRows,saleAmounts,afterGifts,giftExpenseText,saleSeries})',
  {db,view:'sales',financeVisible:()=>true,yuan,costText:yuan,profitText:s=>yuan(s.revenue-s.cost)});
 return {db,display,...ui};
}
test('筛选只剩同系列一款，分类和系列仍含已清空销售及只有赠品的来源',()=>{
 const {db,display,compactFigures,csvRows}=report(),items=[db.items[1]];
 display.after=true;
 assert.match(compactFigures(items),/¥3\.00/);
 assert.match(compactFigures(items,'category'),/¥11\.58.*¥10\.38/);
 assert.match(compactFigures(items,'series'),/¥11\.58.*¥11\.58/);
 const rows=csvRows(items).map(r=>r.join(' ')).join('\n');
 assert.match(rows,/当前筛选汇总.*¥3\.00/);
 assert.match(rows,/分类累计.*¥11\.58/);
 assert.match(rows,/系列累计.*¥11\.58/);
});
test('普通 CSV 和销售详情独立控制成本、利润、净收、赠品与扣赠后利润',()=>{
 const {db,display,csvRows,saleAmounts,afterGifts,giftExpenseText,saleSeries}=report();
 db.items[1].series='乙';assert.equal(saleSeries([db.sales[0]]),'甲 / 乙');
 for(let mask=0;mask<32;mask++){
  ['cost','profit','net','gift','after'].forEach((k,n)=>display[k]=!!(mask&(1<<n)));
  const [header,line]=csvRows(db.items);
  for(const [label,key] of [['已售成本','cost'],['销售利润','profit'],['净收入','net']])assert.equal(header.includes(label),display[key]);
  assert.equal(line.includes('21.42'),display.cost);
  assert.equal(line.includes('8.58'),display.profit);
  assert.equal(saleAmounts(db.sales[0]).includes('21.42'),display.cost);
  assert.equal(saleAmounts(db.sales[0]).includes('8.58'),display.profit);
  assert.equal(afterGifts(db.sales,db.gifts).includes('10.38'),display.after);
  assert.equal(giftExpenseText('支出',120,true).includes('1.20'),display.gift);
 }
});
