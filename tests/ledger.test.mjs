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
