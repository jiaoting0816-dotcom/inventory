import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {emptyState} from '../src/accounts.mjs'
import {mutate,previewSummarySale,previewBulkSale} from '../src/inventory.mjs'
import {salesPreview} from '../src/bulk-finance.mjs'
import {validateBackup} from '../src/backup.mjs'
import {roleOptions,propose,rolesRequest,displayAsset,standardId} from '../src/standard-roles.mjs'
import {inventorySummaries} from '../src/inventory-summary.mjs'

const runtime={}
vm.runInNewContext(readFileSync('public/finance.js','utf8'),runtime)
const {lineFigures,financeTotals}=runtime
function stock(){
 const s=emptyState()
 for(const id of [1,2]){
  s.items.push({id,category:'小卡',series:'快闪'+id,ip:'sk',name:'卡',members:'["A"]',member_images:'{}',variants:[{id:'v'+id,name:'A'}],shared_id:'pool'+id})
  s.batches.push({id,item_id:id,date:'2026-11-01',qty:4,remaining:4,member:'A',variant_id:'v'+id,cost:2320,total_cost:9280,remaining_cost:9280,cost_known:true,reserved:false,note:'',location:''})
 }
 return s
}
const order={item_id:1,date:'2026-12-01',gross:'125',shipping:'8',fee:'1',cards:[{id:'v1',qty:2}],request_key:'navigation-fee-test-001',gifts:[{id:'v2',item_id:2,qty:1}]}
test('手续费、跨池赠品和原批次守恒，丢响应后同号重试及撤销',()=>{
 const s=stock(),p=previewSummarySale(s,order),req={...order,token:p.token,gift_token:p.gift_token}
 assert.equal(p.revenue,11600)
 assert.throws(()=>mutate(s,'summary-sale',{...req,fee:'2'}))
 mutate(s,'summary-sale',req);mutate(s,'summary-sale',req)
 const x=financeTotals(s)
 assert.deepEqual([x.sold,x.net,x.profit,x.gift,x.after],[2,11600,6960,2320,4640])
 assert.equal(lineFigures(s,s.sales).after,4640)
 assert.equal(s.orders.length,1);assert.equal(validateBackup(s).orders[0].fee,100)
 assert.equal(s.gifts[0].remaining,0);assert.equal(s.gifts[0].sent,1)
 mutate(s,'undo',{id:s.sales[0].id});mutate(s,'summary-sale',req)
 assert.deepEqual(s.batches,stock().batches);assert.equal(s.sales.length,0)
})
test('实付、邮费、手续费、净收分币守恒，金额更正不会改库存，拒绝旧窗口覆盖',()=>{
 const s=stock(),r={...order,gifts:[],rows:[{item_id:1,member:'A',qty:2},{item_id:2,member:'A',qty:1}],fee:'1.01',shipping:'8.02'}
 const p=previewBulkSale(s,r)
 mutate(s,'bulk-sale-new',{...r,token:p.token})
 const inventory=JSON.stringify(s.batches)
 for(const fee of [101,102]){
  const lines=s.sales.map(l=>lineFigures(s,[l]))
  for(const [k,total] of Object.entries({paid:12500,ship:802,fee,net:12500-802-fee}))assert.equal(lines.reduce((n,l)=>n+l[k],0),total)
  const edit={id:s.sales[0].id,gross:r.gross,shipping:r.shipping,fee:((fee+1)/100).toFixed(2),expected_gross:12500,expected_shipping:802,expected_fee:fee}
  mutate(s,'edit-sale-order',edit)
  assert.throws(()=>mutate(s,'edit-sale-order',edit),/其他设备/)
 }
 assert.equal(JSON.stringify(s.batches),inventory)
 assert.equal(validateBackup(s).orders[0].edits[0].before.fee,101)
})
test('补录手续费仅改所选订单，零元、负净收与旧订单兼容',()=>{
 const s=stock()
 for(let i=1;i<=2;i++)mutate(s,'sell-order',{item_id:i,member_quantities:{A:i},gross:'8',shipping:'1',date:order.date})
 delete s.orders[0].fee
 const original=structuredClone(s)
 assert.equal(lineFigures(s,s.sales).fee,0)
 assert.equal(validateBackup(s).orders[0].fee,undefined)
 assert.deepEqual(s,original)
 const r={ids:s.sales.map(l=>l.id),gross:'0',shipping:'0.05',fee:'0.07'}
 mutate(s,'bulk-sales',{...r,token:salesPreview(s,r).token})
 assert.equal(lineFigures(s,s.sales).fee,7)
 assert.equal(lineFigures(s,s.sales).net,-12)
 assert.deepEqual(s.batches,original.batches)
 assert.throws(()=>previewSummarySale(stock(),{...order,fee:'-1'}))
})
test('分区偏好隔离，允许空选，备份保留，自由切换批量模式',()=>{
 const a=stock(),b=stock()
 const sections={home:['fee'],cat:[],series:[],batch:['date'],detail:[],preview:['after'],order:[]}
 const display={sections,scope:'held',profit:false,net:false,cost:false,average:false,gift:false,after:false,category:false,series:false}
 mutate(a,'preferences',{entryMode:'detailed',display,showFinance:false})
 mutate(a,'intake',{source:'bulk',entryMode:'simple',rows:[{simple:true,name:'批量',qty:1}]})
 assert.deepEqual(validateBackup(a).preferences.display.sections,sections)
 assert.equal(validateBackup(a).preferences.bulkEntry,'simple')
 assert.deepEqual(b,stock())
})
const assets=[1,2].map(id=>({id:'pool'+id,cp_id:'cp-sk',ip:'sk',category:'小卡',series:'快闪'+id,members:'["A"]',variants:[{id:'v'+id,name:'A'}]}))
const config={version:0,roles:{}},form={id:'cp-sk',name:'SeaKeenPlus',aliases:['skp'],version:0}
test('标准名按固定编号投影，保留旧称搜索、私人同名与库存原始内容',()=>{
 const {next,preview}=propose(assets,config,form),s=stock(),before=structuredClone(s)
 assert.equal(preview.count,2)
 const projected=assets.map(a=>displayAsset(a,next))
 assert.deepEqual(inventorySummaries(s,projected).map(g=>g.ip),['SeaKeenPlus','SeaKeenPlus'])
 assert.deepEqual(s,before)
 assert.equal(displayAsset({...assets[0],private_pool_id:'private-1'},next).ip,'sk')
 assert.equal(displayAsset({...assets[0],cp_id:'cp-js'},next).ip,'sk')
 for(const k of ['sk','SeaKeen','skp','SeaKeenPlus'])assert.equal(standardId(next,k),'sk')
 assert.equal(roleOptions(assets,next).roles.find(r=>r.id==='cp-gb').name,'GreatBright')
 assert.throws(()=>propose(assets,config,{...form,aliases:['BrightGreat']}),/冲突/)
 assert.throws(()=>propose(assets,config,{...form,name:'CLOVER'}),/冲突/)
 assert.throws(()=>propose(assets,next,form),/变化/)
})
test('普通账号无维护权，保存必须匹配预览且检查并发',async()=>{
 const owner={role:'owner'}
 let row
 const db={prepare:()=>({bind:(...args)=>({first:()=>row,run:()=>{row={value:args[1]};return {meta:{changes:1}}}})})}
 await assert.rejects(rolesRequest(db,{role:'member'},assets,form),/管理员/)
 const preview=await rolesRequest(db,owner,assets,{...form,preview:true})
 assert.equal(row,undefined)
 await assert.rejects(rolesRequest(db,owner,assets,form),/预览/)
 await rolesRequest(db,owner,assets,{...form,confirm:JSON.stringify(preview)})
 await assert.rejects(rolesRequest(db,owner,assets,form),/变化/)
})


test('批量补录逐单手续费，不按数量重分手续费，原单金额变更阻止旧预览',()=>{
 const s=stock()
 for(let i=1;i<=2;i++)mutate(s,'sell-order',{item_id:i,member_quantities:{A:i},gross:'50',shipping:'2',fee:'0.25',date:order.date})
 const r={ids:s.sales.map(x=>x.id),gross:'120',shipping:'8',fees:{o1:'1.21',o2:'0.10'}}
 const plan=salesPreview(s,r)
 assert.equal(plan.fee,131)
 assert.throws(()=>mutate(s,'bulk-sales',{...r,fees:{o1:'0.10',o2:'1.21'},token:plan.token}))
 mutate(s,'bulk-sales',{...r,token:plan.token})
 assert.deepEqual(s.orders.map(o=>o.fee),[121,10])
 assert.equal(lineFigures(s,s.sales).net,11069)
 assert.equal(salesPreview(s,{ids:r.ids,gross:'100',shipping:'0'}).fee,131)
 assert.throws(()=>salesPreview(s,{...r,fees:{o1:'-1',o2:'0'}}))
})
test('表格与 CSV 同时支持版本和待补成本，CP 别名保留，扣费字段受导出开关控制',()=>{
 const sandbox={};vm.runInNewContext(readFileSync('public/bulk-parser.js','utf8'),sandbox)
 const [r]=sandbox.parseBulk('分类,系列,CP,成员,版本,数量,总成本\n小卡,快闪,sk,Sea,普卡,2,')
 assert.equal(r.ip,'sk');assert.equal(r.version,'普卡');assert.equal(r.total_cost,'')
 const s=stock(),request={...order,gifts:[]},p=previewSummarySale(s,request)
 mutate(s,'summary-sale',{...request,token:p.token})
 runtime.view='sales';runtime.db=s;runtime.financeVisible=()=>false
 s.preferences.display={net:false}
 assert.equal(runtime.csvRows(s.items)[0].includes('分摊手续费'),false)
 s.preferences.display.net=true
 const csv=runtime.csvRows(s.items)
 assert.deepEqual([...csv[1].slice(6,10)],['125.00','8.00','1.00','116.00'])
 assert.equal(csv[0].includes('已售成本'),false)
})
test('别名及卡面编号与私人图不互串，新增公共池复用标准名称',()=>{
 const {next}=propose(assets,config,form)
 const a={...assets[0],id:'future',series:'下一期',image:'原图'}
 const projected=displayAsset(a,next)
 assert.equal(projected.ip,'SeaKeenPlus')
 assert.equal(projected.image,'原图');assert.deepEqual(projected.variants,a.variants)
 assert.equal(a.ip,'sk')
 assert.equal(displayAsset({...a,cp_id:'cp-clover',ip:'CLOVER'},next).ip,'CLOVER')
 assert.equal(displayAsset({...a,cp_id:'cp-greatbright',ip:'BrightGreat'},next).ip,'GreatBright')
})
test('零元跨系列订单分币不产生负实付，净收入和各扣费按行及整单勾稽',()=>{
 for(const qty of [[1,1],[1,2,4],[3,1,2,5]]){
  for(let gross=0;gross<=9;gross++)for(let shipping=0;shipping<=6;shipping++)for(let fee=0;fee<=6;fee++){
   const total=qty.reduce((a,b)=>a+b),orders=[{id:1,gross,shipping,fee}]
   let n=0,net=0
   const sales=qty.map((q,i)=>{
    n+=q
    const next=Math.round((gross-shipping-fee)*n/total)
    const line={id:i+1,order_id:1,item_id:i+1,qty:q,revenue:next-net}
    net=next
    return line
   })
   const state={sales,orders},lines=sales.map(s=>lineFigures(state,[s]))
   for(const line of lines){
    assert.ok(line.paid>=0&&line.ship>=0&&line.fee>=0)
    assert.equal(line.paid-line.ship-line.fee,line.net)
   }
   for(const [k,t] of Object.entries({paid:gross,ship:shipping,fee,net:gross-shipping-fee}))assert.equal(lines.reduce((sum,l)=>sum+l[k],0),t)
  }
 }
})
test('跨池批量登记零实付、1 分实付与奇数分扣费，单行筛选和 CSV 与改价后原单一致',()=>{
 const s=stock(),r={...order,gross:'0',shipping:'0.01',fee:'0.01',gifts:[],rows:[1,2].map(item_id=>({item_id,member:'A',qty:1}))}
 mutate(s,'bulk-sale-new',{...r,token:previewBulkSale(s,r).token})
 runtime.db=s;runtime.view='sales';runtime.financeVisible=()=>true;s.preferences.display={net:true}
 for(const [gross,shipping,fee] of [['0','0.01','0.01'],['0.01','0.01','0.01'],['125','8.01','1.01']]){
  if(gross!=='0')mutate(s,'edit-sale-order',{id:1,gross,shipping,fee})
  const pay=s.sales.map((l,i)=>{
   const {paid,ship,fee,net}=lineFigures(s,[l]),row=runtime.csvRows([s.items[i]])[1]
   assert.ok(paid>=0&&ship>=0&&fee>=0);assert.equal(paid-ship-fee,net)
   assert.deepEqual([...row.slice(6,10)],[paid,ship,fee,net].map(n=>(n/100).toFixed(2)))
   return paid
  })
  assert.equal(pay[0]+pay[1],Number(gross)*100)
  if(gross==='125')assert.deepEqual(pay,[6250,6250])
 }
})
