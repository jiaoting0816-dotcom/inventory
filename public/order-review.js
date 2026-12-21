// Shared settlement for a new sale, a proposed edit and the saved order.
function signedOrder(n){
 return n==null?'待核算':'<span class="'+(n<0?'loss':'gain')+'">'+(n<0?'−':n>0?'+':'')+yuan(Math.abs(n))+'</span>'
}
function orderNotes(lines){
 const o=db.orders.find(x=>x.id===lines[0].order_id)
 const distinct=new Set(lines.map(x=>x.note||'')).size>1
 return {distinct,note:o?.note??(distinct?'':lines[0].note||'')}
}
function orderGifts(lines){
 return (db.gifts||[]).filter(g=>g.kind==='order'&&g.order_id===lines[0].order_id&&g.sent)
}
function saleCardName(group,member){
 const role=window.roleDisplay?.displayRole(group)||group||'';
 const label=window.roleDisplay?.displayMember(member)||member||'';
 return label.toLowerCase().startsWith(role.toLowerCase()+' · ')?label:[role,label].filter(Boolean).join(' · ')
}
function orderLineName(l){
 const i=db.items.find(i=>i.id===l.item_id),ids=db.allocations.filter(a=>a.sale_id===l.id).map(a=>a.batch_id)
 const card=summaryFor(l.item_id)?.cards.find(c=>c.batches.some(b=>ids.includes(b.id)))
 const name=card?.name||l.member||i?.name
 return [i?.series,saleCardName(i?.ip,name)].filter(Boolean).join(' · ')
}
function orderSettlement(zone,x,count){
 const f=panels.flags(zone),main=count&&f.after||!f.profit?'after':'profit'
 const keys=panels.keys(zone).filter(k=>count||k!=='gift'&&(k!=='after'||k===main))
 const blocks=keys.map(k=>{
  const profit=k==='profit'||k==='after'
  const value=profit?signedOrder(x[k]):k==='gift'&&x.giftPending||k==='cogs'&&x.pending?'待补':x[k]==null?'待核算':yuan(x[k])
  return '<div class="'+(main===k?'og-key':'')+'"><small>'+panels.labels[k]+(panels.help?.(k)||'')+'</small><b>'+value+'</b></div>'
 })
 let html=blocks.length?'<div class="og-totals">'+blocks.join('')+'</div>':''
 if(x.giftPending&&f.after)html+='<p class="og-notice">赠品成本待补，扣赠后利润待核算。</p>'
 if(x.pending&&(f.profit||f.after))html+='<p class="og-notice">售出成本待补，销售利润待核算。</p>'
 return html
}
function mobileOrderResult(review,status){
 const key=review.querySelector('.og-key')
 const notice=review.querySelector('.og-notice')
 if(notice)status.textContent=notice.textContent
 else if(key&&matchMedia('(max-width:760px)').matches){
  const diff=review.querySelector('.og-change span')
  status.innerHTML=key.innerHTML+(diff?'　<small>较原单</small>'+diff.outerHTML:'')
 }
}
function orderDifference(p,after,flags){
 if(!p.before||!flags.after||!flags.gift||after==null)return ''
 const old=p.before.gifts
 if(!old.length&&!p.gift_lines.length||old.some(g=>g.cost_known===false))return ''
 const previous=p.before.gross-p.before.shipping-p.before.fee-p.lines.reduce((n,l)=>n+l.cost,0)-old.reduce((n,g)=>n+g.sent_cost,0)
 return previous===after?'':'<p class="og-change">较原单盈亏变化　'+signedOrder(after-previous)+'</p>'
}
function checkoutPreview(p,titles,weighted=true){
 const f=panels.flags('preview'),lines=p.lines,net=p.gross-p.shipping-p.fee
 const sum=(rows,k)=>rows.reduce((n,l)=>n+l[k],0)
 const pending=lines.some(l=>l.cost_known===false),cogs=sum(lines,'cost'),profit=pending?null:net-cogs
 const giftPending=p.gift_lines.some(g=>!g.known),gift=sum(p.gift_lines,'cost'),count=sum(p.gift_lines,'qty')
 const after=giftPending||pending?null:profit-gift
 const totals=orderSettlement('preview',{net,pending,cogs,profit,giftPending,gift,after},count)+orderDifference(p,after,f)
 const keys=[f.cost&&'售出成本',f.cost&&weighted&&'占比',f.net&&'分摊净收入',f.profit&&'销售利润']
 const row=(name,values)=>'<div class="xshares"><div>'+name+'</div>'+values.map((v,i)=>keys[i]?'<span data-t="'+keys[i]+'">'+v+'</span>':'').join('')+'</div>'
 const parts=lines.map((l,i)=>row(esc(titles[i])+' × '+l.qty,[l.cost_known===false?'待补':yuan(l.cost),l.ratio==null?'待核算':(l.ratio*100).toFixed(2)+'%',l.unassigned||weighted&&pending?'待分摊':yuan(l.revenue),l.unassigned||weighted&&pending||l.cost_known===false?'待核算':signedOrder(l.revenue-l.cost)])).join('')
 const title=!weighted?'原订单分摊规则':pending?'成本待补后分摊':!cogs?'按张数':'按实际售出成本占比'
 const cols=keys.filter(Boolean).length
 return (totals?'<h4>整单结算</h4>'+totals:'')+(cols?'<details class="og-shares" '+(lines.length>1?'open':'')+'><summary>商品分摊'+(f.cost?' · '+title:'')+'</summary><div class="xreport" style="--og-cols:'+cols+'">'+row('卡池 / 卡面',keys)+parts+row('合计',[pending?'待补':yuan(cogs),pending?'待核算':'100%',yuan(net),signedOrder(profit)])+'</div></details>':'')
}
function editHistory(o){
 if(!o?.edits?.length)return ''
 const f=panels.flags('order')
 const info=x=>[['paid','gross'],['ship','shipping'],['fee','fee']].filter(([k])=>f[k]).map(([k,v])=>panels.labels[k]+' '+yuan(x[v]||0))
  .concat((x.gifts||[]).map(g=>esc(giftLabel(g))+' × '+g.sent+(f.gift?' '+costText(g.sent_cost,g.cost_known):'')),x.note?'备注 '+esc(x.note):'').filter(Boolean).join(' · ')||'无可见明细'
 return '<details class="og-history"><summary>修改记录（'+o.edits.length+'）</summary>'+o.edits.slice().reverse().map(e=>'<p>'+esc(new Date(e.at).toLocaleString('zh-CN'))+'<br>'+info(e.before)+' → '+info(e.after)+'</p>').join('')+'</details>'
}
function orderAmount(name,label,value,required=false){
 return '<label><span class="og-title">'+label+(required?' <em>*</em>':'')+'</span><span class="xmoney">¥<input type="number" step=".01" min="0" max="100000000" placeholder="'+(required?'请填写':'0.00')+'" name="'+name+'" value="'+value+'" '+(required?'required':'')+'></span></label>'
}
async function orderEditRequest(path,data){
 const trace=crypto.randomUUID()
 let res,p
 function problem(text,rejected=false){
  const code=res?.headers?.get('x-request-id')||trace
  console.warn('order-edit',path,code,res?.status||'offline')
  return Object.assign(Error(text+' · 编号 '+code),{rejected,conflict:res?.status===409})
 }
 try{res=await fetch('/api/order-edit/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Request-Id':trace},body:JSON.stringify(data),signal:AbortSignal.timeout(30000)})}
 catch(e){throw problem(e.name==='TimeoutError'?'请求超时，请检查网络':'网络连接中断，请核对连接')}
 try{p=await res.json()}catch{throw problem(res.status>=500?'服务端异常（'+res.status+'），响应不完整':'响应不完整，无法确认结果')}
 if(!res.ok){
  if(res.status===409)throw problem('版本冲突 · '+(p?.error||'请重新核对'),true)
  if([401,403].includes(res.status))throw problem('登录失效或无操作权限',true)
  if(res.status===400)throw problem('请检查输入 · '+(p?.error||'请重新核对'),true)
  throw problem('服务端异常（'+res.status+'）')
 }
 if(p?.saved!==true&&(path==='save'||!p?.token||!p.after||!Array.isArray(p.after.gifts)||!Array.isArray(p.lines)))throw problem('响应不完整，请重新核对')
 return p
}
function editSaleOrder(id,recovery=null){
 const sale=db.sales.find(s=>s.id===id)
 if(!sale)return toast('订单不存在，请刷新')
 const lines=wholeOrder([sale]).slice().sort((a,b)=>a.id-b.id),o=db.orders.find(o=>o.id===sale.order_id)
 const {note,distinct}=orderNotes(lines),gifts=orderGifts(lines),dialog=$('#modal')
 const prefix='order-edit:'+me.id+':'
 const storage=lines.map(l=>prefix+l.id).find(k=>sessionStorage.getItem(k))||prefix+id,old=JSON.parse(sessionStorage.getItem(storage)||'null')
 const amount=(k,n)=>((old?.[k]!=null?Number(old[k]):n/100)).toFixed(2)
 const list=lines.map(l=>'<div class="og-item"><span>'+esc(orderLineName(l))+(distinct&&l.note?'<small>'+esc(l.note)+'</small>':'')+'</span><b>× '+l.qty+'</b></div>').join('')
 mode='order-edit';selected=id
 modal('编辑订单 #'+(o?.id||id),`<section id="crossForm">
 <fieldset id="xInputs"><div class="xbar"><b>售出商品</b><small>商品、数量、批次及日期保持不变</small></div>${list}
 <div id="xFees">${orderAmount('gross','买家实付（含邮费）',amount('gross',o?.gross??sale.revenue),true)}${orderAmount('shipping','承担邮费',amount('shipping',o?.shipping||0))}${orderAmount('fee','平台手续费'+panels.help('fee'),amount('fee',o?.fee||0))}
 <label><span class="og-title">售出日期</span><input name="date" type="date" readonly value="${esc(sale.date)}"></label></div>
 <div class="xextras"><details id="orderGift"><summary>＋ 添加赠品（选填）</summary>${panels.help('gift')}<small>仅调整与原单的差额。</small><div id="orderPicker"></div></details>
 <label>整单备注<textarea maxlength="1000" rows="2">${esc(old?.note??note)}</textarea></label></div></fieldset>
 <div id="xBreak"></div>${editHistory(o)}<div id="xError" role="alert"></div>
 <div id="xFoot"><span id="xState" role="status"></span><div><button type="button" id="xCancel">取消</button><button class="primary" id="xSave" type="button" disabled>保存修改</button></div></div></section>`,'')
 dialog.classList.add('xsale');dialog.classList.remove('detail-modal')
 const area=$('#xInputs'),save=$('#xSave'),status=$('#xState'),error=$('#xError'),review=$('#xBreak')
 const account=db.order_account,revision=db.order_revision,key=crypto.randomUUID()
 const val=k=>area.querySelector('[name="'+k+'"]').value
 let approved=old,busy=false,timer,nonce=0,pending=!!old,picker,stale=false
 function conflict(e,data){
  stale=true;approved=null;area.disabled=true
  error.textContent=e.message
  status.textContent='版本冲突，订单或库存已变化。本次未保存，请重新载入核对，输入已保留。'
  save.disabled=false;save.textContent='重新载入核对'
  save.onclick=async()=>{
   save.disabled=true
   try{
    await load()
    if(!area.isConnected||!dialog.open)return
    if(account!==db.order_account||!db.sales.some(s=>s.id===id&&s.order_id===sale.order_id)){
     status.textContent='账号已变化或原订单已撤销，本次未保存。';return
    }
    editSaleOrder(id,data)
   }catch{save.disabled=false;status.textContent='载入失败，输入已保留，请重试。'}
  }
 }
 $('#xCancel').onclick=()=>dialog.close()
 async function commit(){
  if(!approved||busy)return
  busy=true;area.disabled=save.disabled=true;error.textContent=''
  status.textContent=pending?'正在核查原请求…':'正在保存，请稍候'
  try{
   sessionStorage.setItem(storage,JSON.stringify(approved))
   const retrying=pending
   pending=true
   const prior=retrying?await orderEditRequest('preview',approved):null
   if(prior&&!prior.saved&&prior.token!==approved.token)throw Object.assign(Error('原预览已变化，请重新核对'),{rejected:true})
   const result=prior?.saved?prior:await orderEditRequest('save',approved)
   if(!result.saved)throw Error()
   await load()
   sessionStorage.removeItem(storage)
   if(area.isConnected)dialog.close()
   toast('订单已保存，库存和利润已更新')
  }catch(e){
   if(e.rejected){
    sessionStorage.removeItem(storage);pending=false;area.disabled=false
    if(e.conflict)return conflict(e,approved)
    status.textContent='未保存，请核对';error.textContent=e.message
    if(old){save.textContent='重新载入';save.disabled=false;save.onclick=async()=>{await load();editSaleOrder(id)}}
   }else{
    error.textContent=e.message;status.textContent='保存结果待确认，已保留原请求'
    save.disabled=false;save.textContent='核查并安全重试'
   }
  }finally{busy=false}
 }
 save.onclick=commit
 if(pending){
  area.disabled=true;save.disabled=false;save.textContent='核查并安全重试'
  status.textContent='保存结果待确认';area.hidden=true;return
 }
 try{picker=orderPicker($('#orderPicker'),summaryFor(sale.item_id),[],gifts)}
 catch(e){error.textContent=e.message;return}
 function refresh(){
  if(busy||pending||stale)return
  const seq=++nonce
  clearTimeout(timer);approved=null;save.disabled=true;error.textContent='';review.innerHTML='';save.onclick=commit;save.textContent='保存修改'
  const g=picker.update()
  $('#orderGift summary').textContent=g.sum?'＋ 选择更多赠品':'＋ 添加赠品（选填）'
  if(!area.checkValidity()||[...area.querySelectorAll('input')].some(el=>!el.checkValidity())){status.textContent='请核对金额，最多两位小数';return}
  const data={expected_account_id:account,revision,id,request_key:key,gross:val('gross'),shipping:val('shipping')||'0',fee:val('fee')||'0',note:area.querySelector('textarea').value,gifts:picker()}
  status.textContent='正在核对…'
  timer=setTimeout(async()=>{
   try{
    const p=await orderEditRequest('preview',data)
    if(seq!==nonce||!area.isConnected)return
    review.innerHTML=checkoutPreview({...p.after,before:p.before,lines:p.lines,gift_lines:p.after.gifts.map(g=>({qty:g.sent,cost:g.sent_cost,known:g.cost_known}))},lines.map(orderLineName),o?.allocation_rule==='sold-cost-v1')
    status.textContent=p.changed?'已核对，仅保存本次修改':'暂无修改'
    mobileOrderResult(review,status)
    approved={...data,token:p.token};save.disabled=!p.changed
   }catch(e){if(seq===nonce&&area.isConnected){if(e.conflict)return conflict(e,data);status.textContent='核算未完成 · 本次未保存，输入已保留';error.textContent=e.message;save.disabled=false;save.textContent='重新核算';save.onclick=refresh}}
  },150)
 }
 if(recovery){
  const box=document.createElement('div')
  box.className='og-notice'
  const names=recovery.gifts.map(g=>{
   const group=summaryFor(g.item_id),card=group?.cards.find(c=>c.id===g.id)
   return [group?.series,window.roleDisplay?.displayRole(group?.ip),card?.name||'原卡面已变化','×'+g.qty].join(' ')
  })
  box.innerHTML='<b>已载入最新订单</b><p>上次未保存的输入　实付 '+esc(recovery.gross)+' · 邮费 '+esc(recovery.shipping)+' · 手续费 '+esc(recovery.fee)+'<br>备注 '+esc(recovery.note)+'<br>赠品 '+esc(names.join('、')||'无')+'</p><button type="button">带回上次输入并重新核算</button>'
  area.prepend(box)
  box.querySelector('button').onclick=()=>{
   if(!picker.restore(recovery.gifts)){
    status.textContent='原赠品在最新库存中无法定位，请重新选赠品。'
    box.querySelector('button').textContent='仅带回金额及备注'
    box.querySelector('button').onclick=restoreAmounts
    return
   }
   restoreAmounts()
  }
  function restoreAmounts(){
   for(const k of ['gross','shipping','fee'])area.querySelector('[name="'+k+'"]').value=recovery[k]
   area.querySelector('textarea').value=recovery.note
   box.remove();refresh()
  }
 }
 area.oninput=refresh;refresh()
}
