function giftLabel(g){
 const i=db.items.find(i=>i.id===g.item_id);
 return [i?.series,window.roleDisplay?.displayRole(i?.ip)||i?.ip,window.roleDisplay?.displayMember(g.member)||g.member||i?.name].filter(Boolean).join(' · ');
}
function giftPicker(root,change){
 const options=[];
 for(const group of db.inventory_summaries||[])for(const card of group.cards){
  const available=card.batches.reduce((n,b)=>n+(b.reserved?0:b.remaining),0);
  if(available)options.push({group,card,available});
 }
 root.innerHTML=`<input type="search" placeholder="搜索系列、CP 或卡面" aria-label="搜索赠品"><div class="p1-picker">${options.map(({group,card,available},n)=>`<div class="p1-choice">
 <label><input type="checkbox" value="${n}">${esc(group.series)} · ${esc(window.roleDisplay?.displayRole(group.ip)||group.ip)} · ${esc(card.name)}（可售 ${available}）</label>
 <input type="number" aria-label="赠送数量" min="1" max="${available}" value="1" required disabled></div>`).join('')||'没有可选的可售库存'}</div><small role="status"></small>`;
 const list=[...root.querySelectorAll('.p1-choice')];
 const selected=()=>list.filter(row=>row.firstElementChild.firstElementChild.checked).map(row=>{
  const {group,card}=options[+row.querySelector('input').value];return {item_id:group.id,id:card.id,qty:row.lastElementChild.value};
 });
 root.addEventListener('input',e=>{
  if(e.target.type==='search'){
   list.forEach((row,n)=>row.hidden=!(row.textContent+' '+options[n].group.ip).toLowerCase().includes(e.target.value.trim().toLowerCase()));
   return;
  }
  if(e.target.type==='checkbox')e.target.closest('.p1-choice').lastElementChild.disabled=!e.target.checked;
  const picked=selected();root.querySelector('small').textContent='已选 '+picked.length+' 款 · '+picked.reduce((n,g)=>n+Number(g.qty),0)+' 张';
  change();
 });
 return selected;
}
function giftPanel(){
 if(!db)return;
 const waiting=sessionStorage.getItem('p1:gift:'+me.id);
 if(waiting){const {g}=JSON.parse(waiting);return giftBulkForm(g)}
 const gifts=db.gifts||[],legacy=gifts.filter(g=>!g.kind),loose=gifts.filter(g=>g.kind==='loose'&&g.sent);
 const summary=rows=>rows.reduce((n,g)=>n+g.sent,0)+' 张'+(panels.flags('warehouse').gift?' · 支出 '+costText(rows.reduce((n,g)=>n+g.sent_cost,0),rows.every(g=>!g.sent||g.cost_known!==false)):'');
 const table=rows=>rows.map(g=>`<div class="p1-sale-line"><span>${esc(giftLabel(g))} · 批次 #${g.batch_id}</span><span>${summary([g])}</span>
 ${g.kind==='loose'?`<button data-reverse="${g.id}">更正误转</button>`:'<button data-trace-order="'+Number(g.order_id)+'">订单 #'+Number(g.order_id)+' ›</button>'}</div>`).join('');
 accountPanel('赠品仓库',`<h3>散装赠品${panels.help('gift')} · 累计转入 ${summary(loose)}</h3>
 <p class="hint">误转可冲销原批次后按正确数量转入。</p>
 <button class="primary" id="giftTransfer">批量转入散装赠品</button>
 ${table(loose.slice().reverse())}
 <details><summary>随单赠品 · ${summary(gifts.filter(g=>g.kind==='order'&&g.sent))}</summary>${table(gifts.filter(g=>g.kind==='order'&&g.sent))}</details>
 <h3>原有待赠 · ${legacy.reduce((n,g)=>n+g.remaining,0)} 张</h3>
 <p>此类仅在登记赠送时记支出。已赠 ${summary(legacy)}</p>
 ${legacy.filter(g=>g.remaining).map(g=>`<div class="p1-sale-line"><span>${esc(giftLabel(g))} × ${g.remaining} · ${esc(g.note)}</span><button data-gift-send="${g.id}">登记赠送</button><button data-gift-return="${g.id}">移回原库存</button></div>`).join('')}
 <details><summary>赠品变更记录</summary>${[...(db.gift_events||[])].reverse().map(e=>`<p>${esc(new Date(e.at).toLocaleString('zh-CN'))} · ${e.kind?(e.action==='return'?'冲销':e.kind==='order'?'随单':'散装转入'):{transfer:'移入待赠',return:'退回',send:'登记赠送'}[e.action]} · ${esc(giftLabel(e))} × ${e.qty} · ${esc(e.note)}</p>`).join('')}</details>`);
 $('#giftTransfer').onclick=()=>giftBulkForm();
 accountDialog.querySelectorAll('[data-reverse]').forEach(b=>b.onclick=()=>giftBulkForm(loose.find(g=>g.id===+b.dataset.reverse)));
 accountDialog.querySelectorAll('[data-gift-send]').forEach(b=>b.onclick=()=>giftForm('send',+b.dataset.giftSend));
 accountDialog.querySelectorAll('[data-gift-return]').forEach(b=>b.onclick=()=>giftForm('return',+b.dataset.giftReturn));
}
function giftBulkForm(g){
 accountPanel(g?'冲销误转':'批量转入散装赠品',`<fieldset id="giftFields"><div id="giftPick"></div><label>原因 <em class="op-required">*</em><input id="giftNote" required maxlength="1000"></label></fieldset>
 <p id="giftImpact" role="status"></p><button id="giftBack">返回</button> <button class="primary" id="giftReview">预览</button>`);
 const btn=$('#giftReview'),fields=$('#giftFields'),info=$('#giftImpact');
 const key='p1:gift:'+me.id;
 let plan,pending=false;
 function reset(){plan=null;info.textContent='';btn.textContent='预览'}
 const selected=g?null:orderPicker($('#giftPick'),null,[],[],'warehouse');
 if(selected)$('#giftPick').addEventListener('input',()=>{selected.update();reset()})
 if(g)$('#giftPick').textContent=giftLabel(g);
 $('#giftNote').oninput=reset;
 const stored=sessionStorage.getItem(key);
 if(stored){
  const data=JSON.parse(stored);plan=data.plan;pending=true;
  fields.disabled=true;$('#giftNote').value=plan.note;
  info.textContent=(panels.flags('warehouse').gift?data.preview:'')+'\n结果待确认，请先核查原请求。';
  btn.textContent='核查并安全重试';
 }
 $('#giftBack').onclick=()=>pending?accountDialog.close():giftPanel();
 btn.onclick=async()=>{
  const note=$('#giftNote').value.trim();
  if(!note||![...fields.querySelectorAll('input')].every(x=>x.reportValidity())){$('#accountError').textContent='请核对数量和原因';return}
  btn.disabled=true;fields.disabled=true;$('#accountError').textContent='';
  try{
   if(!plan){
    const r={request_key:crypto.randomUUID(),note,expected_account_id:me.id};
    if(g){
     plan={...r,id:g.id,qty:g.sent,cost:g.sent_cost,known:g.cost_known};
     info.textContent='批次 #'+g.batch_id+' 恢复 '+g.sent+' 张'+giftExpenseText('，冲销支出 ',g.sent_cost,g.cost_known);
    }else{
     r.gifts=selected();
     const p=await accountRequest('gift-expense/preview',r);
     info.textContent=p.lines.map(l=>giftLabel(l)+' · 批次 #'+l.id+' −'+l.qty+' 张'+giftExpenseText(' · ',l.cost,l.known)).join('\n')+giftExpenseText('\n本次支出 ',p.lines.reduce((n,l)=>n+l.cost,0),p.lines.every(l=>l.known));
     plan={...r,gift_token:p.token};
    }
    btn.textContent=g?'确认冲销':'确认转入';return;
   }
   btn.textContent='正在核查…';
   if(pending)await load();
   if(!db.gift_events?.some(e=>e.key===plan.request_key)){
    sessionStorage.setItem(key,JSON.stringify({plan,g,preview:info.textContent}));pending=true;
    const res=await fetch('/api/'+(g?'reverse-loose':'gift-expense'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(plan),signal:AbortSignal.timeout(30000)});
    const payload=await res.json();
    if(!res.ok&&res.status===400){sessionStorage.removeItem(key);pending=false;reset();throw Error(payload.error)}
    if(!payload.ok)throw Error();
   }
   await load();sessionStorage.removeItem(key);giftPanel();toast(g?'已冲销，原批次已恢复':'已转入并记录支出');
  }catch(err){$('#accountError').textContent=pending?'结果待确认，请核查原请求。':err instanceof SyntaxError?'响应异常，请重新预览':err.message;if(pending)btn.textContent='核查并安全重试'}
  finally{btn.disabled=false;fields.disabled=pending}
 };
}
function giftForm(action,id){
 const rows=action==='transfer'?db.batches.filter(b=>b.remaining>0):(db.gifts||[]).filter(g=>g.id===id&&g.remaining>0);if(!rows.length){toast('没有可转移的库存');return}
 const label={transfer:'移入赠品仓',send:'登记实际赠送',return:'移回原库存'}[action];
 accountPanel(label,`<form id="giftForm"><label>选择卡款与批次<select name="id">${rows.map(b=>{const i=db.items.find(i=>i.id===b.item_id);return `<option value="${b.id}">${esc(i?.series)} / ${esc(i?.ip)} / ${esc(b.member||'未拆分')} · ${b.remaining} 件${action==='transfer'?(b.reserved?' · 自留':' · 可售'):''} · 批次 ${b.id}</option>`}).join('')}</select></label><label>数量<input name="qty" type="number" min="1" step="1" value="1" required></label><label>原因 / 备注<textarea name="note" maxlength="1000" required placeholder="例如：放入赠品盒，或随订单 #8 赠送"></textarea></label><p>移回时恢复原批次及原来的可售／自留属性。赠送不会生成销售收入。</p><button class="primary">${label}</button> <button type="button" id="giftBack">返回赠品仓</button></form>`);
 $('#giftBack').onclick=giftPanel;const key=crypto.randomUUID();$('#giftForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const data=Object.fromEntries(new FormData(e.target));await accountRequest('gift-move',{...data,action,request_key:key});await load();giftPanel();toast('赠品变更已保存')}catch(err){$('#accountError').textContent=err.message;b.disabled=false}};
}
const giftButton=document.createElement('button');giftButton.textContent='赠品仓库';giftButton.onclick=giftPanel;document.querySelector('nav').append(giftButton);

// Subtract the sale first, using the same FIFO sequence as the server preview.
function orderPicker(root,current,entries,original=[],zone='preview'){
 const pending=new Set(original)
 const choices=[],selected=new Map(),area=root.closest('fieldset')
 for(const g of db.inventory_summaries||[])for(const c of g.cards){
  const batches=c.batches.filter(b=>b.remaining&&!b.reserved&&!b.deletion).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id)
  const prior=original.filter(y=>c.batches.some(b=>b.id===y.batch_id))
  prior.forEach(y=>pending.delete(y))
  const count=prior.reduce((n,y)=>n+y.sent,0)
  if(count)selected.set(choices.length,count)
  if(batches.length||count)choices.push({g,c,batches,count,prior,label:[g.series,saleCardName(g.ip,c.name)].join(' · ')})
 }
 root.innerHTML='<div class="gfilters"><select aria-label="赠品分类"></select><select aria-label="赠品卡池"></select><select aria-label="赠品组合或成员"></select><input aria-label="赠品搜索" type="search" placeholder="当前范围内搜索"></div><div class="gpicks"></div><div class="gchosen"></div><strong role="status"></strong>'
 if(pending.size)throw Error('原赠品批次无法定位，请核对原单')
 const chosen=root.querySelector('.gchosen'),drawer=root.closest('#crossForm #orderGift')
 const selectedTotal=root.querySelector('strong');
 if(drawer)drawer.before(chosen,selectedTotal)
 else root.prepend(chosen)
 const [cat,pool,role]=root.querySelectorAll('select'),search=root.querySelector('input')
 const opts=(el,label,values,v)=>{el.innerHTML='<option value="">'+label+'</option>'+[...new Set(values)].filter(Boolean).map(x=>`<option value="${esc(x)}">${esc(el===role?window.roleDisplay?.displayRole(x)||x:x)}</option>`).join('');el.value=v||''}
 opts(cat,'全部分类',choices.map(x=>x.g.category),current?.category)
 function filters(start){
  const list=choices.filter(x=>!cat.value||x.g.category===cat.value)
  if(start!==pool)opts(pool,'全部卡池',list.map(x=>x.g.series),start===true?current?.series:'')
  opts(role,'全部组合 / 成员',list.filter(x=>!pool.value||pool.value===x.g.series).flatMap(x=>[x.g.ip,x.c.name]))
 }
 filters(true)
 const read=()=>[...selected].map(([i,qty])=>({item_id:choices[i].g.id,id:choices[i].c.id,qty:String(qty)}))
 let defaulted=!!current
 read.update=()=>{
  const sold=new Map(),date=area.querySelector('[name=date],#newSaleDate')?.value||'9999-12-31'
  for(const el of area.querySelectorAll('[data-summary-sale],[data-sale-entry]')){
   let n=+el.value;if(!Number.isSafeInteger(n)||n<=0)continue
   const entry=entries[+(el.dataset.summarySale??el.dataset.saleEntry)]
   if(!defaulted){
    const item=db.items.find(i=>i.id===entry.item_id)
    if(item){cat.value=item.category;filters();pool.value=item.series;filters(pool);defaulted=true}
   }
   const bs=entry.bs||choices.find(x=>x.c===entry.card)?.batches||[]
   for(const b of bs)if(b.date<=date&&n){const q=Math.min(b.remaining,n);sold.set(b.id,q);n-=q}
  }
  let list='',picks='',sum=0,cost=0,known=true
  const term=search.value.toLowerCase().trim(),show=panels.flags(zone).gift
  choices.forEach(({g,c,batches,label,count,prior},i)=>{
   const target=selected.get(i)||0
   let max=count,left=Math.max(0,target-count),amount=0,valid=true,retained=target
   for(const lot of prior){
    const keep=Math.min(lot.sent,retained)
    retained-=keep
    if(!keep)continue
    if(lot.cost_known===false)valid=false
    amount+=lot.sent_cost-Math.round(lot.sent_cost*(lot.sent-keep)/lot.sent)
   }
   for(const b of batches){
    if(b.date>date)continue
    const take=sold.get(b.id)||0,available=b.remaining-take
    max+=available
    if(!left||!available)continue
    const q=Math.min(left,available),money=b.remaining_cost-Math.round(b.remaining_cost*take/b.remaining)
    if(b.cost_known===false)valid=false
    amount+=Math.round(money*q/available);left-=q
   }
   const n=selected.get(i)||0
   const controls=`<button type="button" data-change="-1" data-i="${i}" ${!n?'disabled':''}>−</button><span>${n}</span><button type="button" data-change="1" data-i="${i}" ${n>=max?'disabled':''}>＋</button>`
   const available=batches.reduce((v,b)=>v+b.remaining-(sold.get(b.id)||0),0)
   if(!n&&count){
    picks+=`<div class="og-return"><span>${esc(label)}<small>退回 ${count} 张 · 可售 ${available} → ${available+count}</small></span><button type="button" data-change="${count}" data-i="${i}">恢复</button></div>`
   }
   if(n){
    sum+=n;cost+=amount;known&&=valid&&!left
    picks+=`<div><span>${esc(label)}<small>可售 ${available} → ${available+count-n}</small> ${left?'<b class="loss">数量不足</b>':show?costText(amount,valid):''}</span>${controls}<button type="button" data-change="0" data-i="${i}">移除</button></div>`
   }
   if(max<=count)return
   if(term&&![label,g.ip,window.roleDisplay?.roleSearch(g.ip),g.search_aliases].join(' ').toLowerCase().includes(term)||cat.value&&cat.value!==g.category||pool.value&&pool.value!==g.series||role.value&&![g.ip,c.name].includes(role.value))return
   list+=`<div>${c.image?`<img width="32" height="44" loading="lazy" src="${esc(c.image)}" alt="">`:''}<span>${esc(label)}<small>还可加 ${Math.max(0,max-n)}</small></span>${controls}</div>`
  })
  root.querySelector('.gpicks').innerHTML=list||'没有符合条件的可赠卡面'
  chosen.innerHTML=picks
  selectedTotal.hidden=!sum;
  selectedTotal.textContent='已选 '+sum+' 张赠品'+(show?' · 支出 '+costText(cost,known):'')
  return {known,cost,sum}
 }
 root.onclick=e=>{
  const b=e.target.closest('[data-change]');if(!b)return
  const i=+b.dataset.i,d=+b.dataset.change,n=d?(selected.get(i)||0)+d:0
  if(n)selected.set(i,n);else selected.delete(i)
  root.dispatchEvent(new Event('input',{bubbles:true}))
 }
 if(drawer)chosen.onclick=root.onclick
 root.oninput=e=>{defaulted=true;if(e.target.tagName==='SELECT')search.value='';if([cat,pool].includes(e.target))filters(e.target)}
 read.restore=rows=>{
  const next=new Map()
  for(const r of rows){
   const i=choices.findIndex(x=>x.g.id===r.item_id&&x.c.id===r.id)
   if(i<0)return false
   next.set(i,Number(r.qty))
  }
  selected.clear()
  for(const [i,n] of next)selected.set(i,n)
  return true
 }
 read.update();return read
}
function saleLiveGifts(f,g,profit){
 return [f.gift?'赠品支出 '+costText(g.cost,g.known):'',f.after?'扣赠后利润 '+(g.known&&profit!=null?yuan(profit-g.cost):'待核算'):''].filter(Boolean).join(' · ')
}
