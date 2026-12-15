// Inventory detail views use the same card IDs and live batches as the order picker.
const cardCount=(()=>{
 const total=bs=>bs.reduce((n,b)=>n+b.remaining,0)
 const available=(c,flag)=>c.batches.filter(b=>!b.deletion&&b.remaining>0&&!!b.reserved===flag).sort((a,b)=>b.id-a.id)
 const hint=c=>[false,true].map(flag=>{
  const count=available(c,flag).length
  return count>1?'<small class="xBatchHint">'+(flag?'自留 ':'可售 ')+count+' 个批次</small>':''
 }).join('')
 const label=c=>esc(window.roleDisplay?.displayMember(c.name)||c.name)+(c.pending?' · 待确认':'')
 function overview(group){
  const cols=panels.keys('detail')
  return '<section class="mini-stock" style="--n:'+cols.length+'"><div class="mini-lines"><div class="mini-r mini-h"><span>卡面</span>'+cols.map(k=>'<span>'+panels.labels[k]+'</span>').join('')+'<span>操作</span></div>'+
   group.cards.map((c,n)=>{
    const x=remainingCostSummary(c.batches),held=total(available(c,true))
    const v={qty:x.qty,available:x.qty-held,held,cost:x.pending?(c.batches.some(b=>b.remaining&&b.cost_known!==false)?yuan(x.known)+' · 部分待补':'待补'):yuan(x.known),avg:x.pending?'待核算':x.qty?yuan(x.average):'—'}
    const pic=c.image?'<button type="button" data-picture="'+n+'" class="detail-thumb"><img src="'+esc(c.image)+'" alt=""></button>':''
    return '<div class="mini-r"><b>'+pic+label(c)+hint(c)+'</b>'+cols.map(k=>'<span data-cap="'+panels.labels[k]+'">'+v[k]+'</span>').join('')+
     '<div class="mini-links"><button type="button" data-action="intake" data-n="'+n+'">入库</button>'+(x.qty>held?'<button type="button" data-action="sale" data-n="'+n+'">售出</button>':'')+'</div></div>'
   }).join('')+'</div></section>'
 }
 function edit(root,g,draft,remember,request,save,discard){
  const box=root.closest('.detail-center')
  box.classList.add('is-edit')
  const v=draft.values
  const rows=g.cards.map((c,i)=>({c,i,old:total(c.batches),keep:total(available(c,true))}))
  function select(c,held){
   const opts=available(c,held)
   if(opts.length<=1)return ''
   return '<label hidden class="xpick">'+(held?'自留':'可售')+'优先扣减<select data-side="'+Number(held)+'"><option value="0">自动 · 大编号优先</option>'+opts.map(b=>'<option value="'+b.id+'">#'+b.id+' · '+esc(b.date)+' · 余 '+b.remaining+' 张'+(panels.flags('detail').cost?' · '+costText(b.remaining_cost,b.cost_known!==false):'')+'</option>').join('')+'</select></label>'
  }
  const field=(c,name,val)=>'<input type="number" inputmode="numeric" aria-label="'+label(c)+' '+name+'" min="0" max="1000000" required value="'+val+'">'
  root.innerHTML='<fieldset class="mini-stock" data-edit id="detailInputs"><div class="mini-hint"><strong>调整库存</strong><span>实际库存含自留。只改自留不改变总量和成本。</span></div>'+
   '<div class="mini-lines"><div class="mini-r mini-h"><span>卡面</span><span>原库存</span><span>实际库存 *</span><span>自留 *</span><span>可售</span><span>变化</span></div>'+
   rows.map(({c,i,old,keep})=>'<div class="mini-r" data-mini="'+i+'"><b>'+label(c)+hint(c)+'</b><span>'+old+'</span>'+field(c,'实际库存',old)+field(c,'自留',keep)+'<output></output><span class="mini-change"></span>'+
    select(c,false)+select(c,true)+'<label class="mini-price" hidden>新增单价（元）<input type="number" min="0" max="1000000" step=".01" placeholder="留空待补"></label></div>').join('')+'</div>'+
   '<div class="mini-meta"><label>调整原因 <em>*</em><select id="reasonPick"><option value="">自动判断</option><option>盘点差异</option><option>补录遗漏</option><option>调整自留</option><option>遗失或损坏</option><option>其他</option></select></label><label>备注<input id="countNote" maxlength="180" placeholder="选填"></label></div></fieldset>'+
   '<div class="mini-stock" data-edit><div id="detailError" role="alert"></div><div class="mini-foot"><div class="mini-msg" id="detailPreview" role="status"></div><div><button type="button" id="countCancel">取消</button><button type="button" class="primary" id="detailReview" disabled>保存调整</button></div></div></div>'
  const inputs=root.querySelector('fieldset'),reason=root.querySelector('#reasonPick'),note=root.querySelector('#countNote'),button=root.querySelector('#detailReview'),msg=root.querySelector('.mini-msg'),err=root.querySelector('#detailError')
  reason.value=v.reason||'';note.value=v.note||''
  let seq=0,timer
  const ui=rows.map(row=>{
   const line=root.querySelector('[data-mini="'+row.i+'"]'),[qty,held,unit]=line.querySelectorAll('input')
   const stored=v.cards?.find(x=>x.id===row.c.id)
   if(stored){
    qty.value=stored.qty;held.value=stored.held;unit.value=stored.unit
    for(const el of line.querySelectorAll('select'))el.value=el.dataset.side==='1'?stored.firstHeld:stored.first
   }
   return {...row,line,qty,held,unit,stored}
  })
  const signed=x=>x>0?'+'+x:String(x)
  function refresh(){
   const id=++seq;clearTimeout(timer);delete draft.preview;button.disabled=true
   const cards=[];let bad=false
   for(const {c,old,keep,line,qty,held,unit,stored} of ui){
    const diff=qty.value-old,h=held.value-keep,a=qty.value-held.value
    const changed=diff||h
    unit.disabled=diff<=0;unit.parentElement.hidden=unit.disabled
    const invalid=![qty,held,unit].every(el=>el.checkValidity())||a<0
    bad||=invalid
    line.classList.toggle('mini-bad',invalid);line.classList.toggle('mini-dirty',!!changed)
    line.querySelector('output').textContent=invalid?'—':a
    line.querySelector('.mini-change').textContent=invalid?'请核对':[diff?'库存 '+signed(diff):'',h?'自留 '+signed(h):''].filter(Boolean).join(' / ')||'—'
    const row={id:c.id,qty:qty.value,held:held.value,unit:diff>0?unit.value:'',old:stored?.old??old,keep:stored?.keep??keep}
    for(const el of line.querySelectorAll('select')){
     const reserved=el.dataset.side==='1'
     el.parentElement.hidden=reserved?h>=0:a>=old-keep
     row[reserved?'firstHeld':'first']=el.parentElement.hidden?0:+el.value
    }
    if(changed||invalid)cards.push(row)
   }
   v.cards=cards;v.reason=reason.value;v.note=note.value;remember()
   const why=reason.value||(cards.some(x=>+x.qty!==x.old)?'盘点差异':'调整自留')
   reason.options[0].textContent='自动 · '+why
   err.textContent=bad?'数量须为非负整数，自留不得超过实际库存，金额最多两位小数':''
   msg.textContent=bad?'':cards.length?'正在核对扣减批次…':'尚无变化'
   if(bad||!cards.length)return
   const body={item_id:g.id,cards,reason:[why,note.value.trim()].filter(Boolean).join(' · '),request_key:crypto.randomUUID()}
   timer=setTimeout(async()=>{
    try{
     const plan=await request('count-cards/preview',body)
     if(id!==seq||!button.isConnected)return
     body.token=plan.token
     const show=panels.flags('detail').cost
     msg.textContent=plan.rows.map(x=>[window.roleDisplay?.displayMember(x.name)||x.name,...x.refs.map(b=>(b.reserved?'自留':'可售')+' #'+b.id+' × '+b.qty+(show?' '+costText(b.cost,b.known):'')),show?'库存成本 '+(x.cost>0?'+':x.cost<0?'−':'')+yuan(Math.abs(x.cost)):'',show&&x.pending?'待补 '+signed(x.pending)+' 张':''].filter(Boolean).join(' · ')).join('；')
     draft.preview={path:'count-cards',body};button.disabled=false
    }catch(e){if(seq===id){err.textContent=e.message;msg.textContent=''}}
   },150)
  }
  const cancel=root.querySelector('#countCancel')
  button.onclick=()=>{cancel.disabled=true;save()}
  cancel.onclick=()=>{seq++;clearTimeout(timer);box.classList.remove('is-edit');root.hidden=true;root.replaceChildren();discard()}
  if(draft.pending){
   inputs.disabled=cancel.disabled=true;button.disabled=false;button.textContent='核查结果 / 安全重试'
   msg.textContent='保存结果待确认，已保留原请求'
  }else{inputs.oninput=refresh;refresh()}
 }
 return {overview,edit}
})()

function groupCosts(root,draft,remember){
 const v=draft.values,rows=[...root.querySelectorAll('.detail-input-row:not(.og-header)')].map(row=>[...row.querySelectorAll('[data-op]')])
 if(rows.length<2)return
 const area=document.createElement('div');area.className='group-cost'
 area.innerHTML='<label>成本方式<select><option value="manual">按卡面录入总价或单价</option><option value="total">本次总成本按数量均摊</option></select></label><label hidden>本次总成本（元）<input min="0" max="100000000" step=".01" type="number" placeholder="留空待补"></label><output></output>'
 root.querySelector('.detail-input-row').before(area)
 const mode=area.querySelector('select'),total=area.querySelector('input'),out=area.querySelector('output')
 mode.value=v.split||'manual';total.value=v.amount||''
 function update(){
  const shared=mode.value==='total'
  total.parentElement.hidden=total.disabled=!shared
  v.split=mode.value;v.amount=total.value
  const count=rows.reduce((n,[q])=>n+Number(q.value),0)
  const valid=shared&&total.value!==''&&total.checkValidity()&&count>0&&rows.every(([q])=>q.checkValidity())
  let qty=0,allocated=0
  for(const [q,m,c] of rows){
   m.disabled=c.readOnly=shared
   const key='manual-'+q.dataset.op
   if(shared){
    v[key]??=[m.value,c.value];m.value='total';c.value=''
    if(valid&&+q.value){
     qty+=Number(q.value)
     const to=Number((BigInt(Math.round(+total.value*100))*BigInt(qty)+BigInt(Math.floor(count/2)))/BigInt(count))
     c.value=((to-allocated)/100).toFixed(2);allocated=to
    }
   }else if(v[key]){[m.value,c.value]=v[key];delete v[key]}
   m.oninput();c.oninput()
  }
  out.textContent=shared?count+' 张 · '+(valid?'合计 '+yuan(allocated):'未填金额待补'):''
  remember()
 }
 area.oninput=update
 rows.forEach(([q])=>q.addEventListener('input',()=>{if(mode.value==='total')update()}))
 update()
}
