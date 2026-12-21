import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState} from '../src/accounts.mjs';
import {mutate,previewSummarySale} from '../src/inventory.mjs';
import {planOrderEdit,editResult} from '../src/order-edit.mjs';
import {validateBackup} from '../src/backup.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const ui={};
vm.runInNewContext(readFileSync('public/finance.js','utf8'),ui);
const save={id:'v2',item_id:2,qty:1},sangt={id:'v3',item_id:3,qty:1};
function setup(){
 const s=emptyState();
 for(const [id,member,qty,cost] of [[1,'Mark',1,2809],[2,'Save',5,11600],[3,'Sangt',1,1290]]){
  s.items.push({id,name:member,series:id===3?'乙':'甲',category:'小卡',ip:member,members:JSON.stringify([member]),member_images:'{}',variants:[{id:'v'+id,name:member}],shared_id:'a'+id});
  s.batches.push({id,item_id:id,date:'2026-01-02',qty,remaining:qty,member,variant_id:'v'+id,cost:Math.round(cost/qty),total_cost:cost,remaining_cost:cost,cost_known:true,reserved:false,note:'',location:''});
 }
 const r={cross_pool:true,date:'2026-02-01',gross:'70',shipping:'5.80',fee:'0.42',cards:[{item_id:1,id:'v1',qty:1}],gifts:[],note:'赠送不自动解析',request_key:crypto.randomUUID()};
 const p=previewSummarySale(s,r);
 mutate(s,'summary-sale',{...r,token:p.token,gift_token:p.gift_token});
 s.orders[0].id=s.sales[0].order_id=56;
 return s;
}
const request=(gifts=[],extra={})=>({id:1,request_key:crypto.randomUUID(),gross:'70',shipping:'5.80',fee:'0.42',note:'订单备注',gifts,...extra});
test('#56 补赠、跨池、移除、退回、原单撤销与历史保护',()=>{
 const s=setup(),base=structuredClone(s),r=request([save]);
 const a=planOrderEdit(s,r).state;
 assert.deepEqual(s,base);
 assert.equal(ui.financeTotals(a).after,1249);
 assert.equal(editResult(a,r.request_key).after.gifts[0].sent_cost,2320);
 assert.throws(()=>planOrderEdit(a,r),/已使用/);
 const b=planOrderEdit(a,request([save,sangt])).state;
 assert.deepEqual(a.gifts[0],b.gifts[0]);
 assert.deepEqual(b.allocations,s.allocations);assert.deepEqual(b.sales,s.sales);
 assert.deepEqual(b.batches.map(x=>x.remaining),[0,4,0]);
 assert.deepEqual([ui.financeTotals(b).net,ui.financeTotals(b).profit,ui.financeTotals(b).after],[6378,3569,-41]);
 assert.equal(ui.financeTotals(b,b.items.slice(2)).after,-1290);
 assert.equal(ui.lineFigures(b,b.sales).after,-41);
 assert.deepEqual(validateBackup(b).gifts,b.gifts);
 const c=planOrderEdit(b,request([save])).state;
 assert.equal(c.batches[2].remaining,1);assert.equal(ui.financeTotals(c).after,1249);
 assert.equal(c.orders[0].edits.length,3);
 mutate(c,'undo',{id:1});
 assert.deepEqual(c.batches.map(x=>x.remaining_cost),[2809,11600,1290]);
 assert.equal(ui.financeTotals(c).after,0);
});
test('相同卡面跨批次仅扣增量、按原批次退回，整单改价不再次扣货',()=>{
 const s=setup(),b=s.batches[1];b.remaining_cost=b.total_cost=101;
 s.batches.push({...b,id:4,qty:2,remaining:2,total_cost:67,remaining_cost:67});
 const edit=(state,qty,extra)=>planOrderEdit(state,request([{...save,qty}],extra)).state;
 const a=edit(s,4),c=edit(a,7),d=edit(c,6),e=edit(d,6,{gross:'7'});
 assert.deepEqual(a.gifts[0],d.gifts[0]);assert.deepEqual(d.batches,e.batches);
 assert.equal(ui.financeTotals(e).net,78);
 assert.equal(e.batches[3].remaining,1);
 assert.equal(ui.financeTotals(e).gift+e.batches[3].remaining_cost,168);
 mutate(e,'undo',{id:1});assert.deepEqual(e.batches,s.batches.map((x,i)=>i?x:{...x,remaining:1,remaining_cost:2809}));
});
test('自留、晚于销售日、跨账号错卡、重复赠品和数量无效均不可写入',()=>{
 for(const change of [{reserved:true},{date:'2026-02-02'},{deletion:{}}]){
  const s=setup();Object.assign(s.batches[1],change);
  const old=structuredClone(s);
  assert.throws(()=>planOrderEdit(s,request([sangt,save])));assert.deepEqual(s,old);
 }
 for(const gifts of [[save,save],[{...save,qty:0}],[{...save,item_id:3}],[{...save,qty:6}]]){
  assert.throws(()=>planOrderEdit(setup(),request(gifts)));
 }
});
test('未知赠品成本不当零、仅备注不改变历史分摊或散装赠品',()=>{
 const s=setup();delete s.orders[0].allocation_rule;
 s.batches[1].cost_known=false;s.batches[1].remaining_cost=s.batches[1].total_cost=0;
 const a=planOrderEdit(s,request([save])).state;
 assert.equal(ui.lineFigures(a,a.sales).after,null);
 assert.equal(ui.financeTotals(a).giftPending,1);
 assert.deepEqual(s.sales,a.sales);
 const b=planOrderEdit(a,request([save],{note:'改备注'})).state;
 assert.deepEqual(b.batches,a.batches);assert.deepEqual(b.gift_events,a.gift_events);
 assert.equal(b.orders[0].edits.at(-1).before.note,'订单备注');
});

import {previewBatchCorrection} from '../src/batch-correction.mjs';
import {giftPlan} from '../src/gift-expense.mjs';
test('补赠后更正采购、散装赠品转入和冲销、未知成本补齐后同源汇总守恒',()=>{
 const s=setup(),b=s.batches[1];b.cost_known=false;b.cost=b.total_cost=b.remaining_cost=0;
 const a=planOrderEdit(s,request([save,sangt])).state;
 assert.equal(ui.lineFigures(a,a.sales).after,null);
 function correct(id,amount){
  const r={request_key:crypto.randomUUID(),batch_id:id,date:b.date,note:'',reason:'模拟更正',qty:a.batches[id-1].qty,total_cost:amount};
  r.token=previewBatchCorrection(a,r).token;mutate(a,'correct-batch',r);
 }
 correct(2,'116.00');assert.equal(ui.lineFigures(a,a.sales).after,-41);
 correct(1,'30.00');assert.equal(ui.financeTotals(a).after,-232);
 const loose={request_key:crypto.randomUUID(),note:'散装',gifts:[save]};
 loose.gift_token=giftPlan(a,loose).token;mutate(a,'gift-expense',loose);
 assert.equal(ui.financeTotals(a).after,-2552);
 assert.equal(ui.lineFigures(a,a.sales).after,-232);
 const g=a.gifts.at(-1);
 mutate(a,'reverse-loose',{request_key:crypto.randomUUID(),id:g.id,qty:1,cost:2320,known:true,note:'模拟冲销'});
 assert.equal(ui.financeTotals(a).after,-232);
 mutate(a,'undo',{id:1});assert.equal(ui.financeTotals(a).after,0);
 assert.equal(ui.financeTotals(a).cost,15890);
});
test('隐藏指标不泄露赠品成本，历史多条备注与统一备注各自保留',()=>{
 const s=setup();
 s.sales.push({...s.sales[0],id:2,note:'独立备注'});
 const a=planOrderEdit(s,request([save])).state;
 const v={db:a,panels:{flags:()=>({profit:true}),keys:()=>['profit'],labels:{profit:'销售利润'}},yuan:v=>String(v)};
 vm.runInNewContext(readFileSync('public/order-review.js','utf8'),v);
 assert.deepEqual({...v.orderNotes(a.sales)},{note:'订单备注',distinct:true});
 assert.equal(a.sales[1].note,'独立备注');
 const text=v.orderSettlement('preview',{profit:3569,gift:2320,after:1249},1);
 assert.match(text,/销售利润/);
 assert.doesNotMatch(text,/已选 1 张赠品|销售利润未扣除赠品成本/);
 assert.doesNotMatch(text,/2320|1249|扣赠后利润|赠品支出/);
});
test('旧单无订单标识时按实际销售关联，不以同日或同名合单',()=>{
 const s=setup();s.orders=[];delete s.sales[0].order_id;
 const old={...s.sales[0],id:2};s.sales.push(old);
 const a=planOrderEdit(s,request([save])).state;
 assert.deepEqual(old,a.sales[1]);assert.deepEqual(a.allocations,s.allocations);
 assert.equal(a.orders[0].id,a.gifts[0].order_id);
 assert.deepEqual(validateBackup(a).gifts,a.gifts);
});
test('仅对已知且允许显示的赠品及扣赠利润展示较原单变化',()=>{
 const v={yuan:n=>(n/100).toFixed(2)};
 vm.runInNewContext(readFileSync('public/order-review.js','utf8'),v);
 const p={before:{gross:7000,shipping:580,fee:42,gifts:[]},lines:[{cost:2809}],gift_lines:[{cost:2320},{cost:1290}]};
 const enabled={gift:true,after:true};
 assert.match(v.orderDifference(p,-41,enabled),/−36\.10/);
 assert.equal(v.orderDifference(p,null,enabled),'');
 for(const flags of [{},{after:true},{gift:true}])assert.equal(v.orderDifference(p,-41,flags),'');
 p.before.gifts=[{sent_cost:2320},{sent_cost:1290}];
 assert.match(v.orderDifference(p,1249,enabled),/\+12\.90/);
 p.before.gifts[0].cost_known=false;
 assert.equal(v.orderDifference(p,1249,enabled),'');
});
