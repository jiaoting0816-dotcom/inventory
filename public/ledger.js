const ledger=(()=>{
const one=(s,r=document)=>r.querySelector(s),item=id=>db.items.find(i=>i.id===id)||{},role=s=>window.roleDisplay?.displayRole(s)||s,member=s=>window.roleDisplay?.displayMember(s)||s||'普卡'
const label=s=>esc(role(item(s.item_id).ip))+' · '+esc(member(s.member)),series=s=>esc(item(s.item_id).series),num=n=>n==null?'待核算':yuan(n),signed=n=>n==null?'待核算':'<span class="'+(n<0?'rv-loss':'rv-gain')+'">'+(n<0?'−':n>0?'+':'')+yuan(Math.abs(n))+'</span>'
const ref=(id,t)=>`<button type="button" class="link-review" data-batch-ref="${id}">${t} ›</button>`
function peek(title,html,sub=''){
 const d=document.createElement('dialog');d.className='rvpop';d.innerHTML=`<div class="rvtop"><div>${sub?'<small>'+sub+'</small>':''}<h2>${title}</h2></div><button aria-label="关闭">✕</button></div><div class="rvbody">${html}</div><div class="rvfoot"><button>${document.querySelector('dialog[open]')?'返回上一级':'关闭'}</button></div>`
 document.body.append(d);d.showModal()
 one('.rvtop button',d).onclick=one('.rvfoot button',d).onclick=()=>d.close()
 d.onclose=()=>d.remove()
 d.onclick=e=>{if(e.target===d){let r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}}
 return d
}
function batch(id){
 const b=db.batches.find(b=>b.id===id);if(!b)return
 const s=db.allocations.filter(a=>a.batch_id===id),gs=(db.gifts||[]).filter(g=>g.batch_id===id&&g.sent),f=panels.flags('batch')
 const d=peek(label(b)+' · 购入明细',`<div class="rvstats"><div>购入数量<b>${b.qty} 张</b></div><div>剩余数量<b>${b.remaining} 张</b></div>${f.total?'<div>购入成本<b>'+costText(b.total_cost,b.cost_known!==false)+'</b></div>':''}${f.unit?'<div>购入单价<b>'+costText(b.total_cost/b.qty,b.cost_known!==false)+'</b></div>':''}</div>
 <div class="rvpart">购入日期　${esc(b.date)}　 ·　 批次 #${b.id}　${esc(b.purchase_source||'')}</div>
 ${s.map(a=>{let l=db.sales.find(t=>t.id===a.sale_id);return '<div class="rvline">订单 #'+(l?.order_id||a.sale_id)+'　'+esc(l?.date)+'<span>售出 '+a.qty+' 张</span></div>'}).join('')}
 ${gs.map(g=>'<div class="rvline">'+(g.order_id?'订单 #'+g.order_id:'散装赠品')+'<span>赠出 '+g.sent+' 张</span></div>').join('')}<button class="link-review" data-batch-full>查看卡面入库记录 ›</button>`,series(b))
 one('[data-batch-full]',d).onclick=()=>{
  detail(b.item_id)
  one('[data-detail-view=batches]')?.click()
  const row=one('#flatBatches [data-batch-row="'+id+'"]')
  if(!row)return toast('该批次仅保留历史凭证')
  for(let p=row.parentElement;p;p=p.parentElement)if(p.matches('details'))p.open=true
  row.classList.add('focus-review')
  requestAnimationFrame(()=>row.scrollIntoView({block:'center'}))
 }
}
function tag(a){
 const b=db.batches.find(b=>b.id===a.batch_id)
 if(!b)return '历史批次无法定位'
 const cost=panels.flags('batch').unit?' · '+costText(b.total_cost/b.qty,b.cost_known)+'/张':''
 return ref(b.id,'购入 '+esc(b.date)+cost+' · 扣 '+a.qty+' 张 · 余 '+b.remaining)
}
function order(s){
 if(!s)return toast('未找到关联订单')
 const root=document.createElement('div')
 root.innerHTML=salesOrders(wholeOrder([s]))
 const d=peek('订单 #'+(s.order_id||s.id),one('.order-content',root).outerHTML,esc(s.date+' · '+saleSeries([s])))
 one('.og-shares',d).open=true
 d.onclick=wrap(d.onclick,e=>{
  if(!e.target.closest('[data-edit-sale],[data-undo],[data-detail]'))return
  const action=$('#list').onclick(e)
  if(e.target.closest('[data-undo]')&&!e.target.disabled)return
  document.querySelectorAll('.rvpop[open]').forEach(x=>x.close())
  if(accountDialog.open)accountDialog.close()
  return action
 })
}
function wrap(first,next){return e=>{first(e);return next(e)}}
const scopes=[]
function metric(x,k,title,z,html){
 if(!['cost','net','profit','after','gift'].includes(k))return html
 const n=scopes.push({x,k,title,z})-1
 return '<button type="button" class="metric-review" data-ledger="'+n+'" aria-label="'+panels.labels[k]+'明细">'+html+'</button>'
}
function notice(z,x){
 const f=panels.flags(z)
 return x.hasGift&&f.profit&&!f.after&&!(z==='more'&&panels.flags('series').after)?
 '<small class="ledger-note">销售利润未扣赠品支出 · <button type="button" class="link-review" data-show-zone="'+z+'">显示设置</button></small>':''
}
function table(heads,rows,total){
 return '<div class="rvtable"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(r=>'<tr>'+r.map((a,i)=>'<td data-col="'+heads[i]+'">'+a+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
 (rows.length?'':'<p>暂无相关明细</p>')+'<div class="rvsum">合计　'+total+'</div></div>'
}
function explain({x,k,title,z}){
 const stock=k==='cost',gift=k==='gift',after=k==='after',net=k==='net'
 const stats=v=>'<div>'+panels.labels[v]+'<b>'+panels.value(x,v)+'</b></div>'
 const sum=v=>panels.labels[v]+' '+panels.value(x,v)
 const what=s=>label(s)+'<small>'+series(s)+'</small>'
 const link=s=>'<button class="link-review" data-sale-ref="'+s.id+'">#'+(s.order_id||s.id)+' ›</button><small>'+esc(s.date)+'</small>'
 const cols=net?['paid','ship','fee','net']:['net','cogs','profit']
 const keys=stock?['qty','cost']:gift?['gift']:after?['profit','gift','after']:cols
 const note=stock?'可售和自留的剩余批次成本合计。':gift||after?
  (x.selected?'售出筛选按商品分摊随单赠品，不含散装转入。':'系列按赠品原卡池计支出，散装转入只计一次。整单按全部随单赠品结算。'):
  '跨池订单只计入本范围的商品分摊金额。'
 let html='<div class="rvstats">'+keys.map(stats).join('')+'</div><p class="rvnote">'+
 (({net:'净收入＝实付 − 邮费 − 平台手续费。',profit:'销售利润＝净收入 − 已售成本。',after:'扣赠后利润＝销售利润 − 赠品支出。'})[k]||'')+note+'</p>'
 if(stock){
  const ids=x.items&&new Set(x.items.flatMap(i=>i.source_ids||[i.id]))
  const bs=db.batches.filter(b=>!b.deletion&&b.remaining&&(!ids||ids.has(b.item_id)))
  html+=table(['购入日期','卡面','剩余','购入单价','剩余成本'],bs.map(b=>[ref(b.id,esc(b.date)),what(b),b.remaining+' 张',costText(b.total_cost/b.qty,b.cost_known),costText(b.remaining_cost,b.cost_known)]),sum('cost'))
 }else if(!gift){
  html+=table(['日期 / 订单','售出卡面','数量',...cols.map(c=>panels.labels[c])],x.sales.slice().reverse().map(s=>{
   const v=lineFigures(db,[s])
   return [link(s),what(s),s.qty+' 张',...cols.map(c=>c==='profit'?signed(v.profit):c==='cogs'&&v.pending?'待补':num(v[c]))]
  }),sum(net?'net':'profit'))
 }
 if(gift||after){
  const rows=x.selected?x.sales.filter(s=>orderGiftCount([s])).map(s=>{
   const v=lineFigures(db,[s])
   return [link(s),orderGifts([s]).map(what).join('<br>'),'随单分摊',v.giftPending?'待核算':num(v.gift)]
  }):x.gifts.map(g=>[g.order_id?'<button class="link-review" data-trace-order="'+g.order_id+'">订单 #'+g.order_id+'</button>':ref(g.batch_id,g.kind==='loose'?'散装转入':'历史赠品'),what(g),g.sent+' 张',costText(g.sent_cost,g.cost_known)])
  html+='<h3>赠品支出</h3>'+table(['来源','赠品','数量','支出'],rows,sum('gift'))
 }
 if(after)html+='<div class="rvsum">'+sum('after')+'</div>'
 peek(panels.labels[k]+'明细',html,esc(title))
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 const t=b.dataset
 if(t.ledger!=null){
  e.preventDefault();e.stopPropagation()
  if(scopes[t.ledger])explain(scopes[t.ledger])
 }else if(t.traceOrder)order(db.sales.find(s=>s.order_id===+t.traceOrder))
 else if(t.saleRef)order(db.sales.find(s=>s.id===+t.saleRef))
 else if(t.batchRef)batch(+t.batchRef)
 else if(t.showZone){e.preventDefault();e.stopPropagation();panels.settings(t.showZone)}
},true)
return {metric,notice,tag,clear:()=>{scopes.length=0}}
})()
function orderGiftCount(lines){
 const ids=new Set(lines.map(s=>s.order_id).filter(Boolean))
 return (db.gifts||[]).reduce((n,g)=>n+(g.kind==='order'&&ids.has(g.order_id)?g.sent:0),0)
}
function salesAmounts(lines,all,x,profit,f){
 const part=lines.length!==all.length
 function amounts(v){
  return [f.net?'净收入 '+(v.net==null?'待分摊':yuan(v.net)):'',profit?panels.labels[profit]+' '+signedOrder(v[profit]):''].filter(Boolean).join(' · ')
 }
 if(!part)return amounts(x)
 return '<small>筛选内 '+amounts(lineFigures(db,lines))+'</small>整单 '+amounts(x)+'<small>含其他商品'+(orderGiftCount(all)?' · 随单赠品按比例分摊':'')+'</small>'
}
