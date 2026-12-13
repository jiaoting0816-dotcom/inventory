function remainingCostSummary(batches){const remaining=batches.filter(b=>!b.deletion&&b.remaining>0),qty=remaining.reduce((n,b)=>n+b.remaining,0),known=remaining.filter(b=>b.cost_known!==false).reduce((n,b)=>n+b.remaining_cost,0),pending=remaining.some(b=>b.cost_known===false);return {qty,known,pending,average:qty?known/qty:0}}
function costSummary(batches){const x=remainingCostSummary(batches);return `<span class="cost-summary">${yuan(x.known)}<small>${x.pending?'已记录 · 部分成本待补；平均成本待核算':'平均 '+yuan(x.average)+'/张'}</small></span>`}
function batchCostBasis(b){const entry=(db.cost_entries||[]).find(e=>e.request_key===b.cost_entry_id);const sourceLine=entry?.lines.find(l=>l.batch_id===b.id||l.batch_id===b.source_batch_id);if(entry)return `<details><summary>批量补录依据${entry.estimated?'（用户选择估算）':''}</summary><p>补录时间：${esc(new Date(entry.at).toLocaleString('zh-CN'))}</p><p>所选原购入 ${entry.qty} 张，总支出 ${yuan(entry.total)}；分摊时来源批次 ${sourceLine?.qty??b.qty} 张，分得 ${yuan(sourceLine?.total_cost??b.total_cost)}。</p><p>${esc(entry.basis)}</p><small>记录 ${esc(entry.request_key)}</small></details>`;return `<small>${b.cost_source==='direct'?'成本来源：入库直接录入':b.cost_estimate_at?'成本来源：历史批量补录（保留旧版估算标记）':b.cost_known===false?'成本待补':'成本来源：历史记录'}${b.cost_updated_at||b.cost_estimate_at?' · '+esc(new Date(b.cost_updated_at||b.cost_estimate_at).toLocaleString('zh-CN')):''}</small>`}
// Summary navigation never changes original inventory or sale IDs.
const originalInventoryDetail=detail,originalInventorySale=openSale;
const summaryFor=id=>db.inventory_summaries?.find(g=>g.source_ids.includes(id));
function summaryBatchTable(batches){return `<div class="table-wrap"><table><thead><tr><th>批次 / 来源</th><th>日期 / 备注</th><th>剩余 / 入库</th><th class="finance-only">成本</th></tr></thead><tbody>${batches.map(b=>`<tr><td>#${b.id}<small>库存记录 #${b.item_id} · ${esc(b.original_member||b.member||'未拆分')}${b.reserved?' · 自留':''}</small></td><td>${esc(b.date)}<small>${b.saved_at?esc(new Date(b.saved_at).toLocaleString('zh-CN')):''}</small><small>${esc(b.location)} ${esc(b.note)}</small></td><td>${b.remaining} / ${b.qty}</td><td class="finance-only">${costText(b.remaining_cost,b.cost_known!==false)}${b.cost_estimated?'（估算）':''}<small>原批次 ${costText(b.total_cost,b.cost_known!==false)}</small><small>单张 ${costText(b.total_cost/b.qty,b.cost_known!==false)}</small>${batchCostBasis(b)}</td></tr>`).join('')}</tbody></table></div>`}
detail=function(id){
 const g=summaryFor(id);if(!g)return originalInventoryDetail(id);
 mode='summary';selected=g.id;const m=metrics(g);
 modal(g.series+' · '+g.ip,`<p>库存汇总：<strong>${m.left} 张</strong> · 可售 ${m.available} · 自留 ${m.reserved}<span class="finance-only"> · ${costSummary(m.b)}</span></p><p class="hint">所有来源批次在此汇总。数量、成本、销售引用和变更记录保留原样。</p>${[...g.cards].sort((a,b)=>Number(b.batches.some(x=>x.remaining))-Number(a.batches.some(x=>x.remaining))).map((c,n)=>`<details class="summary-card" ${c.batches.some(b=>b.remaining)?'open':''}><summary>${esc(c.pending?'待确认卡面 · '+c.name:c.name)} · ${c.batches.reduce((n,b)=>n+b.remaining,0)} 张<span class="finance-only"> · ${costSummary(c.batches)}</span></summary>${c.image?`<img class="summary-card-image" src="${esc(c.image)}" alt="${esc(c.name)}">`:''}${summaryBatchTable(c.batches)}${c.batches.filter(b=>c.pending||(db.card_links||[]).some(l=>l.batch_id===b.id)).map(b=>`<button type="button" data-link-batch="${b.id}">${c.pending?'关联':'修改关联'}批次 #${b.id} 的卡面</button>`).join('')}</details>`).join('')}<details><summary>卡面关联记录</summary>${(db.card_links||[]).filter(l=>g.source_ids.includes(l.item_id)).map(l=>`<p>手动关联 · 批次 #${l.batch_id} → ${esc(l.member)} · ${esc(new Date(l.at).toLocaleString('zh-CN'))}</p>`).join('')||'<p>暂无人工关联记录</p>'}</details><h3>来源记录与变更历史</h3>${g.source_ids.map(source=>{const i=db.items.find(x=>x.id===source);return `<div class="summary-source"><span>记录 #${source} · ${esc(i.name)}</span><button type="button" data-source-detail="${source}">查看原记录 / 调整</button><button type="button" data-source-sale="${source}">登记该来源售出</button></div>`}).join('')}<p><a href="/pools">前往卡池追加本次入库</a></p>`,'');
 $('#fields').querySelectorAll('[data-source-detail]').forEach(b=>b.onclick=()=>{originalInventoryDetail(+b.dataset.sourceDetail);const back=document.createElement('button');back.type='button';back.textContent='返回库存汇总';back.onclick=()=>detail(g.id);$('#fields').prepend(back)});
 $('#fields').querySelectorAll('[data-source-sale]').forEach(b=>b.onclick=()=>originalInventorySale(+b.dataset.sourceSale));
 $('#fields').querySelectorAll('[data-link-batch]').forEach(b=>b.onclick=()=>openCardLink(g,+b.dataset.linkBatch));
};
openSale=function(id){
 const group=summaryFor(id);
 if(!group)return originalInventorySale(id);
 mode='summary-sale';selected=group.id;
 const storageKey='summary-sale:'+me.id+':'+group.id;
 let pending=null,working=false;
 try{pending=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
 const cards=group.cards.map(card=>({card,available:card.batches.filter(b=>!b.reserved).reduce((n,b)=>n+b.remaining,0)}));
 modal('登记售出 · '+group.series+' · '+(window.roleDisplay?.displayRole(group.ip)||group.ip),`
  <fieldset id="summarySaleInputs"><div class="grid">
   ${cards.map(({card,available},n)=>`<label>${esc(window.roleDisplay?.displayMember(card.name)||card.name)} · ${available?'可售 '+available:!card.batches.length?'未入库':card.batches.some(b=>b.reserved&&b.remaining)?'仅有自留':'可售已用完'}
    <input type="number" data-summary-sale="${n}" ${available?"":"disabled"} value="0" min="0" max="${available}" step="1"></label>`).join('')||'<p>当前没有可售卡面。</p>'}
   ${field('gross','整单实付（元）','number','','required min="0" step=".01"')}
   ${field('shipping','邮费（元）','number','0','min="0" step=".01"')}
   ${feeField()}${field('date','售出日期','date',today(),'required')}
   <label class="wide">销售备注<textarea name="note" maxlength="1000"></textarea></label>
  </div><details id="orderGift"><summary>＋ 添加赠品（选填）</summary><div id="orderPicker"></div></details>
  </fieldset><p id="liveSale" aria-live="polite"></p><p id="summarySaleFeedback"  role="status"></p>
  <button type="button" id="summarySalePreview">检查并预览</button>
  <button type="button" id="summarySaleSave" hidden>确认售出</button>`,'');
 const inputs=$('#summarySaleInputs'), preview=$('#summarySalePreview'), save=$('#summarySaleSave'), status=$('#summarySaleFeedback');
 inputs.querySelectorAll('input[required]').forEach(el=>el.insertAdjacentHTML('beforebegin','<span class="op-required"> *</span>'));
 inputs.querySelector('[name=gross]').insertAdjacentHTML('beforebegin',panels.help('paid'));
 const selectedGifts=orderPicker($('#orderPicker'),group,cards);
 function live(){
  const f=panels.flags('preview'),value=k=>Math.round(Number(inputs.querySelector('[name='+k+']').value)*100);
  const gross=value('gross'),shipping=value('shipping'),net=gross-shipping-value('fee'),gift=selectedGifts.update();
  let cost=0,qty=0,known=true;
  const date=inputs.querySelector('[name=date]').value;
  for(const field of inputs.querySelectorAll('[data-summary-sale]')){
   let left=+field.value;if(!Number.isSafeInteger(left)||left<=0)continue;
   qty+=left;
   const card=cards[+field.dataset.summarySale].card;
   for(const b of card.batches.filter(b=>!b.reserved&&b.remaining&&b.date<=date).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id)){
    const q=Math.min(left,b.remaining);
    if(!q)break;
    if(b.cost_known===false)known=false;
    cost+=Number((BigInt(b.remaining_cost)*BigInt(q)+BigInt(Math.floor(b.remaining/2)))/BigInt(b.remaining));
    left-=q;
   }
   if(left){$('#liveSale').textContent=card.name+'：该日期前可售不足';return}
  }
  const paid=inputs.querySelector('[name=gross]').value!=='';
  $('#liveSale').textContent=[qty+' 张','实付 '+(paid?yuan(gross):'待填'),'邮费 '+yuan(shipping),'手续费 '+yuan(value('fee')),
   f.net&&paid?'净收入 '+yuan(net):'',f.cost?'售出成本 '+(known?yuan(cost):'待核算'):'',
   f.profit&&paid?(known?((net>=cost?'盈利 ':'亏损 ')+yuan(Math.abs(net-cost))):'利润待核算'):'',
   saleLiveGifts(f,gift,paid&&known?net-cost:null),paid&&gross===0?'零元售出仍算销售；若是赠品，请使用赠品仓。':''].filter(Boolean).join(' · ');
 }
 live();
 let reviewed=null;
 function sync(){
  inputs.disabled=working||!!pending;
  preview.disabled=working||!!pending||!cards.some(c=>c.available);
  save.hidden=!reviewed&&!pending;
  save.disabled=working;
  save.textContent=pending?'核查结果 / 安全重试':'确认售出';
 }
 if(!cards.some(c=>c.available))status.textContent='本组没有可售数量，自留不参与销售。';
 if(pending)status.textContent='原订单结果待确认，订单内容已保留。';
 sync();
 inputs.oninput=()=>{live();reviewed=null;status.textContent='';sync()};
 async function saleRequest(path,body){
  const trace=crypto.randomUUID();let response,payload;
  try{response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Request-Id':trace},body:JSON.stringify({...body,expected_account_id:me.id}),signal:AbortSignal.timeout(30000)});
   payload=await response.json();if(!payload||typeof payload!=='object')throw Error();
  }catch{throw Error('连接中断或响应无效 · 编号 '+(response?.headers.get('cf-ray')||trace))}
  if(!response.ok)throw Object.assign(Error((payload.error||'请求失败')+' · 编号 '+(payload.trace||trace)),{definite:!!payload.error&&response.status<500&&response.status!==409});
  return payload;
 }
 preview.onclick=async()=>{
  const form=new FormData($('#form'));
  if(![...inputs.querySelectorAll('input')].every(x=>x.reportValidity()))return;
  const body={...Object.fromEntries(form),gifts:selectedGifts(),item_id:group.id,request_key:crypto.randomUUID(),
   cards:[...inputs.querySelectorAll('[data-summary-sale]')].filter(x=>Number(x.value)>0).map(x=>({id:cards[+x.dataset.summarySale].card.id,qty:x.value}))};
  working=true;reviewed=null;sync();status.textContent='正在核对库存…';
  try{
   const result=await saleRequest('summary-sale/preview',body);
   reviewed={...body,token:result.token,gift_token:result.gift_token};
   const gifts=result.gift_lines||[],giftCost=gifts.reduce((n,l)=>n+l.cost,0),giftKnown=gifts.every(l=>l.known);
   const f=panels.flags('preview');
   if(gifts.length)$('#orderGift').open=false;
   status.textContent='核对通过 · 售出 '+result.quantity+' 张'+(f.net?' · 净收入 '+yuan(result.revenue):'')+
    (gifts.length?' · 随单赠品 '+gifts.reduce((n,l)=>n+l.qty,0)+' 张'+(f.gift?' · 支出 '+costText(giftCost,giftKnown):''):'')+
   (f.after?' · 扣赠后利润 '+(giftKnown&&result.costKnown?yuan(result.revenue-result.cost-giftCost):'待核算'):'');
  }catch(e){status.textContent=e.message}
  finally{working=false;sync();(reviewed?save:status).scrollIntoView({block:'center'})}
 };
 save.onclick=async()=>{
  if(working)return;
  const retry=!!pending;
  if(!pending){
   try{sessionStorage.setItem(storageKey,JSON.stringify(reviewed));pending=reviewed}
   catch{status.textContent='无法保留订单凭据，请启用浏览器存储后重试。';return}
  }
  working=true;sync();status.textContent=retry?'正在核查原订单…':'正在保存订单…';
  let saved=false;
  try{
   if(retry)await load();
   if(!retry||!(db.summary_sale_requests?.includes(pending.request_key)||db.orders?.some(o=>o.request_key===pending.request_key)))await saleRequest('summary-sale',pending);
   saved=true;
   await load();
   sessionStorage.removeItem(storageKey);
   $('#modal').close();toast('销售订单已登记');
  }catch(e){
   if(e.definite&&!saved){sessionStorage.removeItem(storageKey);pending=null;reviewed=null;status.textContent=e.message}
   else status.textContent='订单结果待确认，已保留原请求。请核查后重试。'+(e.message?.includes('编号 ')?e.message:'');
  }finally{working=false;sync()}
 };
};
function openCardLink(g,batchId){const b=db.batches.find(b=>b.id===batchId),cards=g.cards.filter(c=>!c.legacy);mode='link-card';modal('关联待确认卡面',`<p>批次 #${b.id} · ${b.remaining} 张。仅关联卡面，不改写数量、成本或历史销售。若一批包含多个卡面，请返回原记录使用成员分配。</p><label>标准卡面<select id="linkVariant"><option value="">请选择</option>${cards.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><button type="button" id="saveCardLink" ${cards.length?'':'disabled'}>确认关联</button><button type="button" id="backToSummary">返回库存汇总</button>${cards.length?'':'<p>暂无标准卡面，请先在卡池配置对应卡面。</p>'}`,'');$('#backToSummary').onclick=()=>detail(g.id);$('#saveCardLink').onclick=async()=>{const button=$('#saveCardLink');button.disabled=true;try{if(!$('#linkVariant').value)throw Error('请选择卡面');await post('/api/link-card',{item_id:g.id,batch_id:batchId,variant_id:$('#linkVariant').value,expected_variant_id:(db.card_links||[]).filter(l=>l.batch_id===batchId).at(-1)?.variant_id||''});await load();detail(g.id);toast('卡面已关联，原批次及销售保持不变')}catch(e){$('#error').textContent=e.message;button.disabled=false}}}
