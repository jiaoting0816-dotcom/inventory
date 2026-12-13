(()=>{
const q=s=>document.querySelector(s),dialog=q('#modal'),money=n=>yuan(n),sum=(xs,f)=>xs.reduce((v,x)=>v+f(x),0)
const opt=(k,s)=>'<option value="'+esc(String(k))+'">'+esc(s)+'</option>'

const signed=n=>'<span class="'+(n<0?'loss':'gain')+'">'+(n<0?'−':n>0?'+':'')+money(Math.abs(n))+'</span>'
const name=g=>window.roleDisplay?.displayRole(g.ip)||g.ip
const format=x=>name(x.g)+' · '+(x.c.name==='隐藏'?'隐藏':(window.roleDisplay?.displayMember(x.c.name)||x.c.name))
const previous=openSale
newBulkSaleButton.onclick=()=>sessionStorage.getItem('p1:bulk-sale:'+me.id)?newBulkSalePanel():openSale(null)
dialog.addEventListener('close',()=>{if(!q('#crossForm')||!dialog.open)dialog.classList.remove('xsale')})
const allEntries=()=>db.inventory_summaries.flatMap(g=>g.cards.map((c,i)=>{
 const bs=c.batches.filter(b=>!b.reserved&&b.remaining&&!b.deletion).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id)
 return {g,c,i,bs,item_id:g.id,member:bs[0]?.original_member??bs[0]?.member??c.name}
})).filter(x=>x.bs.length)
openSale=function(id,index=null){
 const storage='cross-order:'+me.id
 const prior=sessionStorage.getItem(storage)
 if(prior)return recover(JSON.parse(prior),storage)
 if(id&&sessionStorage.getItem('summary-sale:'+me.id+':'+id))return previous(id)
 mode='summary-sale';selected=id
 const entries=allEntries(),cart=new Map()
 const locate=(id,i)=>entries.findIndex(x=>x.g.id===id&&x.i===i)
 function add(n,qty=1){if(n>=0&&!cart.has(n))cart.set(n,{qty,first:0})}
 if(index!=null)add(locate(id,index))
 else if(id)entries.forEach((x,n)=>{if(x.g.id===id)add(n,0)})
 if(id&&!cart.size)return previous(id)
 const amount=(k,title,init,required=false)=>'<label>'+title+(required?' <em>*</em>':'')+'<span class="xmoney">¥<input type="number" step=".01" min="0" max="100000000" placeholder="'+(required?'请填写':'0.00')+'" name="'+k+'" value="'+init+'" '+(required?'required':'')+'></span></label>'
 modal('登记售出',`<section id="crossForm">
 <fieldset id="xInputs">
 <div class="xbar"><b>售出卡面 <small id="xNum"></small></b><button id="xPick" type="button">＋ 添加其他卡面</button></div>
 <section id="xFind" hidden>
 <div class="xfilters"><select aria-label="分类" id="xCat"></select><select aria-label="卡池" id="xPool"></select><select aria-label="组合" id="xRole"></select><input type="search" placeholder="搜卡面、CP、版本" id="xTerm"></div>
 <div id="xResults"></div><div class="xbar"><small id="xCount"></small><button type="button" id="xDone">完成选择</button></div>
 </section>
 <div id="xLines"></div>
 <div id="xFees">${amount('gross','买家实付（含邮费）','',true)}${amount('shipping','承担邮费','')}${amount('fee','平台手续费'+panels.help('fee'),'')}<label>售出日期 <em>*</em><input name="date" type="date" required value="${today()}"></label></div>
 <div class="xextras"><details id="orderGift"><summary>＋ 添加赠品（选填）</summary><div id="orderPicker"></div></details><details id="xNote"><summary>＋ 销售备注</summary><textarea rows="2" placeholder="选填"></textarea></details></div>
 </fieldset>
 <div class="xbar xhead"><b>净收入分摊</b><span id="xMethod">按售出成本占比</span></div>
 <div id="xBreak"></div>
 <div id="xError" role="alert"></div>
 <div id="xFoot"><span id="xState"></span><div><button type="button" id="xCancel">取消</button><button class="primary" id="xSave" type="button" disabled>确认售出</button></div></div>
 </section>`,'')
 dialog.classList.add('xsale')
 dialog.classList.remove('detail-modal')
 const form=q('#crossForm'),area=q('#xInputs'),save=q('#xSave'),price=k=>area.querySelector('[name="'+k+'"]'),date=price('date')
 const picker=q('#xFind'),cat=q('#xCat'),pool=q('#xPool'),role=q('#xRole'),term=q('#xTerm')
 let seq=0,timer,approved=null,busy=false
 const av=x=>(x.initial??=x.bs).filter(b=>b.date<=date.value)
 const available=x=>sum(av(x),b=>b.remaining)
 const sorted=(x,k)=>av(x).sort((a,b)=>Number(b.id===k)-Number(a.id===k))
 const gift=orderPicker(q('#orderPicker'),id?summaryFor(id):null,entries)
 function filters(level=0){
  const opts=(xs,label)=>opt('',label)+[...new Set(xs)].map(v=>opt(v,v)).join('')
  if(!level)cat.innerHTML=opts(entries.map(x=>x.g.category),'全部分类')
  let xs=entries.filter(x=>!cat.value||cat.value===x.g.category)
  if(level<2)pool.innerHTML=opts(xs.map(x=>x.g.series),'全部卡池')
  xs=xs.filter(x=>!pool.value||x.g.series===pool.value)
  if(level<3)role.innerHTML=opts(xs.map(x=>name(x.g)),'全部组合')
  const t=term.value.trim().toLowerCase()
  const matches=xs.filter(x=>(!role.value||role.value===name(x.g))&&available(x)>0&&[x.g.series,format(x),x.g.ip,window.roleDisplay?.roleSearch(x.g.ip),x.g.search_aliases].join(' ').toLowerCase().includes(t))
  q('#xResults').innerHTML=matches.map(x=>{const i=entries.indexOf(x),has=cart.has(i)&&cart.get(i).qty>0
   return '<button type="button" data-xadd="'+i+'" aria-pressed="'+has+'"><b>'+esc(format(x))+'</b><span>'+esc(x.g.series)+'</span><small>可售 '+available(x)+'</small><strong>'+(has?'✓ 已选':'＋')+'</strong></button>'
  }).join('')||'<p>没有匹配的可售卡面</p>'
  q('#xCount').textContent='匹配 '+matches.length+' 款 · 已选 '+[...cart.values()].filter(x=>x.qty>0).length+' 款'
 }
 cat.oninput=()=>filters(1);pool.oninput=()=>filters(2);role.oninput=term.oninput=()=>filters(3)
 const toggle=()=>{picker.hidden=!picker.hidden;q('#xPick').textContent=picker.hidden?'＋ 添加其他卡面':'收起选择';if(!picker.hidden){filters(cat.options.length?3:0);pool.focus()}}
 q('#xPick').onclick=q('#xDone').onclick=toggle
 q('#xResults').onclick=ev=>{const b=ev.target.closest('[data-xadd]');if(!b)return
  const n=+b.dataset.xadd;if(cart.get(n)?.qty>0)cart.delete(n);else cart.set(n,{qty:1,first:0})
  lines();filters(3);refresh()
 }
 function lines(){
  q('#xLines').innerHTML=cart.size?'<div class="xrow xlabels"><span>卡池 / 卡面</span><span>扣减批次</span><span>数量</span><span>售出成本</span></div>'+[...cart].map(([n,row])=>{
   const x=entries[n],bs=av(x),max=available(x)
   if(!bs.some(b=>b.id===row.first))row.first=0
   const batch=b=>'#'+b.id+' · '+b.date+(!panels.flags('preview').cost?'':' · '+(b.cost_known===false?'待补':money(b.remaining_cost/b.remaining)+'/张'))
   const menu=bs.length>1?'<select data-xbatch="'+n+'" aria-label="'+esc(format(x))+' 优先批次">'+opt(0,'自动 · 先入先出')+bs.map(b=>opt(b.id,batch(b)+' · 余 '+b.remaining)).join('')+'</select>':'<span>'+(bs.length?esc(batch(bs[0])):'该日期无可售')+'</span>'
   return '<div class="xrow" data-xline="'+n+'"><div class="xname"><b>'+esc(format(x))+'</b>'+(bs.length>1?'<span class="xBatchHint" title="可选择优先扣减的采购批次">'+bs.length+' 个批次</span>':'')+'<small>'+esc(x.g.series)+'</small></div><div class="xsource">'+menu+'<small></small></div><div class="xqty"><input aria-label="'+esc(format(x))+' 数量" data-sale-entry="'+n+'" type="number" step="1" min="0" max="'+max+'" value="'+row.qty+'"><small>可售 '+max+'</small></div><span class="xlinecost"></span><button type="button" class="xremove" data-drop="'+n+'" aria-label="移除 '+esc(format(x))+'">×</button></div>'
  }).join(''):'<p class="xblank">从上方添加要售出的卡面</p>'
  for(const select of form.querySelectorAll('[data-xbatch]'))select.value=cart.get(+select.dataset.xbatch).first
 }
 q('#xLines').onclick=e=>{const b=e.target.closest('[data-drop]');if(b){cart.delete(+b.dataset.drop);lines();if(!picker.hidden)filters(3);refresh()}}
 lines()
 area.oninput=e=>{
  const b=e.target
  if(picker.contains(b))return
  if(b.dataset?.saleEntry!=null)cart.get(+b.dataset.saleEntry).qty=b.value
  if(b.dataset?.xbatch!=null)cart.get(+b.dataset.xbatch).first=+b.value
  if(b===date){lines();if(!picker.hidden)filters(3)}
  refresh()
 }
 const pending=q('#xState'),error=q('#xError'),result=q('#xBreak')
 function refresh(){
  if(busy||!form.isConnected)return
  const nonce=++seq;clearTimeout(timer);approved=null;save.disabled=true;error.textContent=''
  const chosen=[],rows=[];let count=0
  for(const [n,r] of cart){
   const x=entries[n],row=q('[data-xline="'+n+'"]'),bs=sorted(x,r.first)
   x.bs=bs;let need=+r.qty,total=0,known=true,parts=[]
   for(const b of bs){
    if(!(need>0))break
    const take=Math.min(b.remaining,need)
    parts.push('#'+b.id+' × '+take);need-=take;known&&=b.cost_known!==false
    total+=Math.round(take*b.remaining_cost/b.remaining)
   }
   row.querySelector('.xsource small').textContent=bs.length>1?(parts.join('、')||'先扣 #'+bs[0].id):''
   row.querySelector('.xlinecost').textContent=need>0?'不足':!panels.flags('preview').cost?'—':!+r.qty?'—':known?money(total):'待补'
   if(!+r.qty)continue
   chosen.push(x);count+=+r.qty
   rows.push({item_id:x.item_id,id:x.c.id,qty:String(r.qty),first:r.first})
  }
  const g=gift.update(),gifts=gift()
  q('#orderGift summary').textContent=gifts.length?'赠品 '+sum(gifts,y=>+y.qty)+' 张'+(panels.flags('preview').gift?' · '+(g.known?money(g.cost):'成本待补'):''):'＋ 添加赠品（选填）'
  q('#xNum').textContent=chosen.length+' 款 · '+count+' 张'
  const data={cross_pool:true,cards:rows,gifts,expected_account_id:me.id,gross:price('gross').value,shipping:price('shipping').value||'0',fee:price('fee').value||'0',date:date.value,note:q('#xNote textarea').value,request_key:crypto.randomUUID()}
  q('#xMethod').textContent='按售出成本占比';result.innerHTML=''
  if(!count||data.gross===''||!date.value||[...area.querySelectorAll('input')].some(el=>!el.checkValidity())||!Number.isInteger(count)){
   pending.textContent=!count?'请选择售出数量':data.gross===''?'请填写买家实付':'请核对可售数量、金额和日期';return
  }
  pending.textContent='正在核对库存…'
  timer=setTimeout(async()=>{
   try{
    const p=await orderRequest('summary-sale/preview',data)
    if(seq!==nonce||!form.isConnected)return
    p.lines.forEach((l,i)=>{
     const el=q('[data-xline="'+entries.indexOf(chosen[i])+'"]')
     el.querySelector('.xlinecost').textContent=panels.flags('preview').cost?costText(l.cost,l.cost_known):'—'
     el.querySelector('.xsource small').textContent=l.refs.map(([id,n,c,k])=>'#'+id+' × '+n+(panels.flags('preview').cost?' · '+(k?money(c):'待补'):'')).join(' / ')
    })
    const net=p.gross-p.shipping-p.fee,cost=sum(p.lines,l=>l.cost),ok=p.lines.every(l=>l.cost_known),expense=sum(p.gift_lines,l=>l.cost),giftOk=p.gift_lines.every(l=>l.known)
    const flags=panels.flags('preview')
    q('#xMethod').textContent=!flags.cost?'按售出成本分摊':!ok?'整单成本待补':cost?'按实际售出成本占比':'成本均为零 · 按张数'
    const cell=(title,v)=>'<span data-t="'+title+'">'+v+'</span>'
    const figures=(title,c,weight,rev,profit)=>'<div class="xshares"><div>'+title+'</div>'+cell('售出成本',c)+cell('占比',weight)+cell('分摊净收入',rev)+cell('销售利润',profit)+'</div>'
    const note=!ok?'先记录整单净收入，补齐成本后再分摊。':!cost?'所有售出卡成本为零，按售出张数分摊。':p.lines.some(l=>l.cost===0)?'零成本卡分摊 ¥0.00，其余按成本占比计算。':''
    const shown=(key,v)=>flags[key]?v:'—'
    result.innerHTML='<div class="xreport">'+figures('卡面 / 卡池','售出成本','占比','分摊净收入','销售利润')+p.lines.map((l,i)=>{
     const x=chosen[i]
     return figures('<b>'+esc(format(x))+' × '+l.qty+'</b><small>'+esc(x.g.series)+'</small>',shown('cost',l.cost_known?money(l.cost):'待补'),ok&&flags.cost?(100*l.ratio).toFixed(2).replace(/\.00$/,'')+'%':'—',shown('net',ok?money(l.revenue):'待分摊'),shown('profit',ok?signed(l.revenue-l.cost):'待核算'))
    }).join('')+figures('整单合计',shown('cost',ok?money(cost):'待补'),ok?'100%':'—',shown('net',money(net)),shown('profit',ok?signed(net-cost):'待核算'))+'</div>'+
    (gifts.length?'<div class="xgiftpost">随单赠品不参与分摊　'+(flags.gift?'赠品支出 '+(giftOk?money(expense):'待补'):'')+(flags.after?'　扣赠后利润 '+(ok&&giftOk?signed(net-cost-expense):'待核算'):'')+'</div>':'')+(note&&flags.cost?'<small>'+note+'</small>':'')
    pending.textContent=!flags.net?'核对完成':'净收入 '+money(net)+' = 实付 '+money(p.gross)+' − 邮费 '+money(p.shipping)+' − 手续费 '+money(p.fee)
    approved={...data,token:p.token,gift_token:p.gift_token};save.disabled=false
   }catch(err){if(nonce===seq){error.textContent=err.message;pending.textContent='请检查上述信息'}}
  },100)
 }
 q('#xCancel').onclick=()=>dialog.close()
 save.onclick=async()=>{
  if(!approved||busy||!form.isConnected)return
  busy=true;save.disabled=true;area.disabled=true;save.textContent='保存中…'
  try{
   sessionStorage.setItem(storage,JSON.stringify(approved))
  }catch{error.textContent='无法保留请求，请检查浏览器可用空间';busy=false;area.disabled=false;save.disabled=false;return}
  await commit(approved,storage,false,()=>{busy=false;area.disabled=false;save.textContent='确认售出';save.disabled=false})
 }
 if(!cart.size)toggle()
 refresh()
}
async function orderRequest(path,body){
 const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)})
 const result=await res.json().catch(()=>{throw Error('响应中断，请重新核对')})
 if(!res.ok)throw Object.assign(Error(result.error||'请重新核对库存'),{rejected:res.status===400})
 return result
}
function recover(data,key){
 modal('保存结果待确认','<div id="crossForm"><p id="xState">已保留原请求。核查后仅在未登记时重试。</p><div id="xError"></div><button type="button" id="xSave" class="primary">核查结果 / 安全重试</button></div>','')
 q('#xSave').onclick=()=>commit(data,key,true)
}
async function commit(data,key,check,reset){
 const button=q('#xSave'),status=q('#xState'),error=q('#xError')
 button.disabled=true;status.textContent=check?'正在核查原订单…':'正在保存，请稍候'
 try{
  if(check)await load()
  if(!db.summary_sale_requests?.includes(data.request_key)&&!db.orders.some(o=>o.request_key===data.request_key)){
   const ack=await orderRequest('summary-sale',data)
   if(!ack.ok)throw Error()
   await load()
  }
  const o=db.orders.find(o=>o.request_key===data.request_key)
  if(!o&&!db.summary_sale_requests?.includes(data.request_key))throw Error()
  sessionStorage.removeItem(key)
  if(!button.isConnected)return
  if(q('#xInputs'))q('#xInputs').hidden=true
  if(q('#xCancel'))q('#xCancel').textContent='关闭'
  q('#mtitle').textContent=o?'已登记售出 · 订单 #'+o.id:'原订单已撤销'
  status.textContent=o?'库存和销售记录已更新':'未重复登记'
  error.textContent='';button.disabled=false;button.textContent='查看售出记录'
  button.onclick=()=>{dialog.close();q('[data-view="sales"]').click()}
 }catch(e){
  if(e.rejected){
   sessionStorage.removeItem(key)
   status.textContent='本单未保存';error.textContent=e.message
   if(reset)reset();else button.hidden=true
  }else{
   status.textContent='保存结果待确认，先核查原请求'
   if(q('#xCancel'))q('#xCancel').textContent='稍后核查'
   button.textContent='核查结果 / 安全重试';button.disabled=false
   button.onclick=()=>commit(data,key,true,reset)
  }
 }
}
})()
