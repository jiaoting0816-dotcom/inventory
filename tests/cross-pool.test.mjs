import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {emptyState} from '../src/accounts.mjs'
import {mutate,previewSummarySale} from '../src/inventory.mjs'
import {financePreview} from '../src/bulk-finance.mjs'
import {previewBatchCorrection} from '../src/batch-correction.mjs'
import {validateBackup} from '../src/backup.mjs'
import {countCards} from '../src/card-count.mjs'
import {inventorySummaries} from '../src/inventory-summary.mjs'

const runtime={}
vm.runInNewContext(readFileSync('public/finance.js','utf8'),runtime)
const {lineFigures,financeTotals}=runtime
function sample(){
 const s=emptyState()
 for(const [id,ip,series] of [[1,'ppw','一月'],[2,'jasper','六月'],[3,'ppw','一月'],[4,'sk','六月']]){
  s.items.push({id,category:'小卡',series,ip,name:'卡',members:'["Pond"]',member_images:'{}',variants:[{id:'v'+ip,name:'Pond'}],shared_id:'group'+ip})
 }
 for(const [id,item_id,date,cost,reserved=false] of [[1,1,'2026-01-01',8000],[2,3,'2026-02-01',6500],[3,2,'2026-06-01',2000],[4,4,'2026-02-01',2614],[5,1,'2026-01-01',321,true]]){
  s.batches.push({id,item_id,date,qty:1,remaining:1,member:'Pond',variant_id:'v'+s.items[item_id-1].ip,cost,total_cost:cost,remaining_cost:cost,cost_known:true,reserved,note:'',location:''})
 }
 return s
}
const order=()=>({cross_pool:true,date:'2026-08-01',gross:'125',shipping:'8',fee:'1',cards:[{item_id:1,id:'vppw',qty:1},{item_id:2,id:'vjasper',qty:1}],gifts:[],request_key:crypto.randomUUID()})
function sale(s,r){
 const snap=structuredClone(s),p=previewSummarySale(s,r)
 assert.deepEqual(s,snap)
 const data={...r,token:p.token,gift_token:p.gift_token}
 mutate(s,'summary-sale',data)
 const saved=structuredClone(s)
 mutate(s,'summary-sale',data)
 assert.deepEqual(s,saved)
 return {p,data}
}
test('同名不同组合、跨池实际成本、改价、撤销及响应丢失',()=>{
 const s=sample(),{p,data}=sale(s,order())
 assert.deepEqual(p.lines.map(x=>[x.revenue,x.ratio]),[[9280,.8],[2320,.2]])
 assert.deepEqual(s.sales.map(x=>x.revenue-x.cost),[1280,320])
 const before=structuredClone(s.batches)
 mutate(s,'edit-sale-order',{id:1,gross:'79',shipping:'8',fee:'1'})
 assert.deepEqual(s.sales.map(x=>x.revenue-x.cost),[-2400,-600])
 assert.deepEqual(s.batches,before)
 assert.deepEqual(validateBackup(s).orders,s.orders)
 mutate(s,'undo',{id:1});mutate(s,'summary-sale',data)
 assert.deepEqual(s.batches,sample().batches);assert.equal(s.orders.length,0)
})
test('指定跨来源批次、赠品不参与分摊、冲销整单',()=>{
 const r=order(),s=sample();r.cards[0].first=2;r.gifts=[{id:'vsk',item_id:4,qty:1}]
 sale(s,r)
 assert.deepEqual(s.sales.map(x=>x.revenue),[8871,2729])
 assert.deepEqual(s.allocations.map(x=>x.batch_id),[2,3])
 assert.equal(lineFigures(s,s.sales).after,486)
 assert.equal(financeTotals(s).profit,3100);assert.equal(financeTotals(s).after,486)
 mutate(s,'undo',{id:2});assert.deepEqual(s.batches,sample().batches)
})
test('单位成本更正同步兄弟行，未标记的旧单仍按旧口径',()=>{
 for(const legacy of [false,true]){
  const s=sample();sale(s,order())
  if(legacy)delete s.orders[0].allocation_rule
  const r={batch_id:1,qty:1,total_cost:'65',reason:'模拟',date:'2026-01-01',note:'',request_key:crypto.randomUUID()}
  const p=previewBatchCorrection(s,r)
  if(!legacy)assert.deepEqual(p.sales.map(x=>x.after_revenue),[8871,2729])
  mutate(s,'correct-batch',{...r,token:p.token})
  assert.deepEqual(s.sales.map(x=>x.revenue),legacy?[9280,2320]:[8871,2729])
  assert.equal(s.batches[0].remaining,0)
 }
})
test('未知成本时仅整单净收，补成本后真正分摊，筛选及 CSV 不虚构分摊',()=>{
 const s=sample()
 Object.assign(s.batches[0],{cost_known:false,cost:0,remaining_cost:0,total_cost:0})
 sale(s,order())
 assert.equal(lineFigures(s,s.sales).net,11600);assert.equal(lineFigures(s,s.sales).profit,null)
 assert.equal(lineFigures(s,[s.sales[1]]).net,null)
 assert.equal(financeTotals(s).net,11600);assert.equal(financeTotals(s).pending,1)
 Object.assign(runtime,{db:s,view:'sales',financeVisible:()=>true,yuan:String})
 s.preferences.display={net:true,profit:true}
 assert.ok(runtime.csvRows(s.items)[2].includes('待分摊'))
 const r={kind:'cost',category:'小卡',series:'一月',ids:[1],total:'80',request_key:crypto.randomUUID()}
 mutate(s,'bulk-cost',{...r,token:financePreview(s,r).token})
 assert.deepEqual(s.sales.map(x=>x.revenue),[9280,2320])
 assert.equal(runtime.csvRows(s.items)[2].includes('23.20'),true)
})
test('多来源指定后按 FIFO 补量，拒绝跨池、自留、未来、过量、过期及重复批次',()=>{
 const s=sample(),r=order()
 r.cards[0].qty=2;r.cards[0].first=2
 assert.deepEqual(previewSummarySale(s,r).lines[0].refs.map(a=>a[0]),[2,1])
 for(const first of [3,5,9])assert.throws(()=>previewSummarySale(s,{...r,cards:[{...r.cards[0],first}]}))
 assert.throws(()=>previewSummarySale(s,{...r,date:'2026-01-08'}))
 assert.throws(()=>previewSummarySale(s,{...r,gifts:[r.cards[1]]}))
 assert.throws(()=>previewSummarySale(s,{...r,cards:[...r.cards,{...r.cards[0],item_id:3}]}))
 const p=previewSummarySale(s,r);s.batches[0].remaining_cost++
 const before=structuredClone(s);assert.throws(()=>mutate(s,'summary-sale',{...r,token:p.token}));assert.deepEqual(s,before)
})
test('零成本、混合、负净收及分币筛选守恒',()=>{
 for(const costs of [[0,0],[0,1],[1,2],[210,210]])for(const gross of ['0','0.01','0.02','0.03','123.45']){
  const s=sample()
  for(const [i,c] of costs.entries())s.batches[i*2].remaining_cost=c
  sale(s,{...order(),gross,shipping:'0.01',fee:'0.01'})
  const x=lineFigures(s,s.sales),rows=s.sales.map(l=>lineFigures(s,[l]))
  for(const l of rows){assert.ok(l.paid>=0&&l.ship>=0&&l.fee>=0);assert.equal(l.paid-l.ship-l.fee,l.net)}
  for(const k of ['paid','ship','fee','profit','net'])assert.equal(rows[0][k]+rows[1][k],x[k])
  assert.equal(x.net,Math.round(Number(gross)*100)-2)
  if(!costs[0])assert.equal(s.sales[0].ratio,costs[1]?0:.5)
 }
})
const count=(extra={})=>({item_id:1,request_key:crypto.randomUUID(),reason:'盘点',cards:[{id:'vppw',old:3,keep:1,qty:2,held:1,...extra}]})
test('跨来源实盘优先、仅改自留、补成本与真实零、并发及幂等',()=>{
 for(const [input,change] of [[{},-6500],[{first:1},-8000],[{qty:3,held:2},0],[{qty:3,held:0},0],[{qty:4,unit:'0.01'},1],[{qty:4,unit:'0'},0],[{qty:4},0]]){
  const s=sample(),r=count(input),initial=structuredClone(s),p=countCards(s,r,true)
  assert.deepEqual(s,initial);assert.equal(p.rows[0].cost,change)
  const req={...r,token:p.token};mutate(s,'count-cards',req)
  const saved=structuredClone(s);mutate(s,'count-cards',req);assert.deepEqual(s,saved)
  const g=inventorySummaries(s).find(g=>g.id===1)
  assert.equal(g.batches.reduce((n,x)=>n+x.remaining,0),r.cards[0].qty)
  assert.equal(g.batches.filter(b=>b.reserved).reduce((n,x)=>n+x.remaining,0),r.cards[0].held)
  assert.equal(financeTotals(s).cost-financeTotals(initial).cost,change)
  if(input.qty===4)assert.equal(s.batches.at(-1).cost_known,input.unit!==undefined)
  assert.equal(s.batches[0].total_cost,8000)
 }
 const s=sample(),r=count(),p=countCards(s,r,true);s.batches[1].remaining_cost++
 assert.throws(()=>mutate(s,'count-cards',{...r,token:p.token}))
 for(const extra of [{first:5},{first:3},{held:3},{qty:-1},{qty:1.2},{id:'vjasper'}])assert.throws(()=>countCards(s,count(extra),true))
})

test('自留多批次仅在自留中指定，零余量、同日与优先不足',()=>{
 const s=sample()
 s.batches[1].date=s.batches[0].date
 s.batches.push({...s.batches.at(-1),id:6,total_cost:123,remaining_cost:123})
 const r=count({old:4,keep:2,qty:3,held:1,firstHeld:5})
 const p=countCards(s,r,true)
 assert.equal(p.rows[0].cost,-321)
 assert.throws(()=>countCards(s,count({old:4,keep:2,qty:3,held:1,firstHeld:1}),true))
 mutate(s,'count-cards',{...r,token:p.token})
 assert.equal(s.batches[4].remaining,0)
 const req=order()
 assert.equal(previewSummarySale(s,req).lines[0].refs[0][0],1)
 req.cards[0].qty=2;req.cards[0].first=2
 assert.deepEqual(previewSummarySale(s,req).lines[0].refs.map(x=>x[0]),[2,1])
})
test('复用数字订单号不允许旧窗口撤销或改价，分摊规则随备份保留',()=>{
 const s=sample(),r=order()
 sale(s,r);mutate(s,'undo',{id:1,expected_request_key:r.request_key});sale(s,order())
 const saved=structuredClone(s)
 assert.throws(()=>mutate(s,'undo',{id:1,expected_request_key:r.request_key}))
 assert.throws(()=>mutate(s,'edit-sale-order',{id:1,expected_request_key:r.request_key,gross:'123'}))
 assert.deepEqual(s,saved)
 assert.equal(validateBackup(s).orders[0].allocation_rule,'sold-cost-v1')
})
