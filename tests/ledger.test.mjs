import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {emptyState} from '../src/accounts.mjs'
import {mutate} from '../src/inventory.mjs'
import {validateBackup} from '../src/backup.mjs'
import * as roleDisplay from '../public/role-display.mjs'
const read=name=>readFileSync('public/'+name+'.js','utf8')
function example(){
 const db=emptyState()
 db.items=[{id:1,category:'小卡',ip:'fb',series:'甲'},{id:2,category:'小卡',series:'乙',ip:'sk'}]
 db.sales=[{id:1,item_id:1,date:'2026-01-01',order_id:59,qty:1,member:'Force A',revenue:1371,cost:800,note:'明细一'},
  {id:2,item_id:2,date:'2026-01-01',order_id:59,qty:1,member:'Keen',revenue:3429,cost:2000},
  {id:3,item_id:1,date:'2026-02-01',order_id:60,qty:1,member:'Book B',revenue:-1,cost:100,note:'跨月'}]
 db.orders=[{id:59,note:'整单',allocation_rule:'sold-cost-v1',shipping:300,gross:5100},{id:60,shipping:1,gross:0}]
 db.gifts=[{kind:'order',order_id:59,sent:1,item_id:2,sent_cost:700},{kind:'loose',sent:1,item_id:1,sent_cost:300}]
 return db
}
function environment(){
 const els={},$=s=>els[s]??={value:'',after(){},addEventListener(){},querySelector(){return {}}}
 const ctx={db:example(),document:{createElement:()=>$('range'),addEventListener(){}},$,window:{roleDisplay},view:'sales',
  esc:String,summaryFor:()=>undefined,yuan:v=>'¥'+(v/100).toFixed(2),financeVisible:()=>true,panels:{labels:{profit:'销售利润'}}}
 vm.createContext(ctx)
 for(const name of ['finance','order-review','sale-filters','ledger'])vm.runInContext(read(name),ctx)
 ctx.find=()=>vm.runInContext('saleFilters.selected()',ctx)
 return ctx
}
test('sale query combines dates, role aliases and original notes inside the current series',()=>{
 const c=environment(),q=c.$('#search')
 c.$('#stockScope').value='held';c.$('#status').value='无库存'
 q.value='#59 ForceBook 明细一';assert.deepEqual(c.find().map(x=>x.id),[1])
 c.$('#seriesFilter').value='乙';assert.equal(c.find().length,0)
 q.value='sk 整单';assert.equal(c.find()[0].id,2)
 c.$('#saleFrom').value='2026-01-01';c.$('#saleTo').value='2026-01-01';assert.equal(c.find().length,1)
 c.$('#saleFrom').value='2026-01-02';assert.equal(c.find().length,0)
})
test('selected sales exclude unrelated sales of the very same item from CSV and order summaries',()=>{
 const c=environment(),s=c.db.sales,rows=[s[0]],all=s.slice(0,2)
 const before=structuredClone(c.db)
 const html=c.salesAmounts(rows,all,c.lineFigures(c.db,all),'profit',{net:true})
 assert.match(html,/筛选内.*13\.71.*5\.71.*整单.*48\.00.*20\.00/)
 const csv=c.csvRows([c.db.items[0]],rows)
 assert.match(csv.find(r=>String(r[0]).includes('当前筛选')).join(' '),/13\.71.*5\.71.*2\.00.*3\.71/)
 assert.equal(csv.some(r=>r.includes('跨月')),false)
 assert.equal(c.financeTotals(c.db,[c.db.items[0]]).gift,300)
 assert.equal(c.financeTotals(c.db).gift,1000)
 assert.deepEqual(c.db,before)
})
test('per-account gift warehouse setting is independent of export and survives backup',()=>{
 const a=emptyState(),b=emptyState(),sections={home:[],order:[],batch:[],preview:[],cat:[],detail:[],series:[],warehouse:['gift']}
 const display={sections,scope:'all',profit:false,net:false,cost:false,average:false,gift:false,after:false,category:false,series:false}
 mutate(a,'preferences',{entryMode:'simple',display,showFinance:false})
 const restored=validateBackup(a).preferences.display
 assert.deepEqual(restored.sections,sections)
 assert.equal(restored.gift,false)
 assert.equal(b.preferences.display,undefined)
})
test('distinct receipt faces ignore split batches and held quantities, preserve different variants',()=>{
 const key=vm.runInNewContext(read('receipt').split(';(()=>')[0]+'\nreceiptCardKey')
 const b={item_id:8,variant_id:'p1',member:'Pond'}
 assert.equal(new Set([b,{...b,reserved:true,batch_id:2},{...b,variant_id:'p2'},{...b,item_id:9}].map(key)).size,3)
})
test('edit diagnosis separates invalid bodies, network, service errors and conflicts without logging notes',async()=>{
 const logs=[],ctx=environment()
 ctx.crypto=crypto;ctx.AbortSignal=AbortSignal;ctx.console={warn:(...msg)=>logs.push(msg)}
 for(const [status,body,re,definite] of [[200,'{',/响应不完整/,false],[200,'{}',/响应不完整/,false],[503,'down',/服务端/,false],[409,'{}',/冲突/,true],[400,'{}',/输入/,true],[0,'',/网络/,false]]){
  ctx.fetch=async(_,v)=>{if(!status)throw Error();return new Response(body,{status,headers:{'X-Request-ID':v.headers['X-Request-Id']}})}
  await assert.rejects(ctx.orderEditRequest('preview',{note:'机密'}),e=>e.rejected===definite&&re.test(e.message)&&e.message.includes('编号'))
 }
 assert.equal(logs.length,6);assert.doesNotMatch(JSON.stringify(logs),/机密/)
})
test('one text purchase split into available and held is one face; unknown never implies zero',()=>{
 const figures=vm.runInNewContext(read('receipt').split(';(()=>')[0]+'\nreceiptFigures')
 for(const total_cost of ['', '0', '1.01']){
  const db=emptyState()
  mutate(db,'intake',{request_key:'qa-20261216-split-receipt',source:'text',rows:[{simple:true,name:'Force A',ip:'fb',category:'小卡',series:'大阪',qty:2,keep_qty:'1',cost_mode:'total',total_cost}]})
  const raw=db.intake_receipts[0].lines,before=structuredClone(raw)
  assert.equal(raw.length,2)
  const r=figures(raw)
  assert.equal(r.lines.length,1)
  assert.equal(r.lines[0].qty,2)
  assert.equal(r.lines[0].held,1)
  assert.equal(r.knownQty,total_cost===''?0:2)
  assert.equal(r.pendingQty,total_cost===''?2:0)
  assert.equal(r.cost,total_cost==='1.01'?101:0)
  const mixed=figures([{...raw[0],cost_known:false},{...raw[1],cost_known:true,total_cost:80}])
  assert.equal(mixed.pending,1);assert.equal(mixed.knownQty,1)
  assert.equal(mixed.cost,80);assert.equal(mixed.pendingQty,1)
  assert.deepEqual(raw,before)
 }
})
test('partial order shows the series and quantity matched, full order totals and other series remain available',()=>{
 const c=environment(),row=c.db.sales[0]
 vm.runInContext('function salesOrders'+read('app').split('function salesOrders')[1].split('\n}')[0]+'\n}',c)
 c.panels.flags=()=>({net:true,profit:true})
 c.orderSettlement=()=>'';c.salesBySeries=lines=>lines.map(l=>l.item_id).join(',')
 c.editHistory=()=>'';c.db.gifts=[]
 const html=c.salesOrders([row]),summary=html.split('</summary>')[0]
 assert.match(summary,/甲.*ForceBook.*筛选内 1 张.*整单 2 张.*13.71.*48.00/)
 assert.doesNotMatch(summary,/乙|随单赠品按比例分摊/)
 assert.match(html,/1,2/)
})
