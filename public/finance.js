const financeLabels={cost:'库存成本',average:'平均单价',net:'净收入',profit:'销售利润',gift:'赠品支出',after:'扣赠后利润',category:'一级分类汇总',series:'二级系列汇总'};
const stockScopes={all:'全部',stock:'有库存',available:'有可售',held:'仅自留',empty:'无库存'};
function displayFields(){
 const on=financeVisible();
 return db.preferences?.display||{cost:on,average:on,net:true,profit:on,gift:on,after:on,category:true,series:true,scope:'all'};
}
function scopeMatches(m){
 return view!=='stock'||({all:true,stock:m.left>0,available:m.available>0,held:m.left>0&&!m.available,empty:m.left===0})[$('#stockScope').value];
}
function stockSettings(){
 const f=displayFields();
 accountPanel('录入与显示设置',`<form id="viewSettings">
 <label>默认录入方式<select name="entryMode"><option value="simple">简易录入</option><option value="detailed">详细录入</option></select></label>
 <label>默认库存范围 <span title="主库存包含可售和自留，不含赠品">ⓘ</span><select name="scope">${Object.entries(stockScopes).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
 <p class="hint">主库存＝可售＋自留，不含赠品。显示选项影响统计和普通 CSV，不改变计算、完整备份或分享权限。</p>
 <div class="p1-checks">${Object.entries(financeLabels).map(([k,v])=>`<label class="check-line"><input type="checkbox" name="${k}" ${f[k]?'checked':''}>${v}</label>`).join('')}</div>
 <button class="primary">保存设置</button></form>`);
 const form=$('#viewSettings'),els=form.elements;
 els.entryMode.value=db.preferences?.entryMode==='simple'?'simple':'detailed';els.scope.value=f.scope;
 form.onsubmit=async e=>{
  e.preventDefault();const display={scope:els.scope.value};
  for(const k of Object.keys(financeLabels))display[k]=els[k].checked;
  try{await accountRequest('preferences',{expected_account_id:me.id,entryMode:els.entryMode.value,display,showFinance:['cost','average','profit','gift','after'].some(k=>display[k])});
   $('#stockScope').value=display.scope;accountDialog.close();await load();toast('显示设置已保存');
  }catch(e){$('#accountError').textContent=e.message}
 };
}
// Each line already owns its share of shipping. Gifts belong to the source card's category.
function financeTotals(state,items){
 const ids=items?new Set(items.flatMap(i=>i.source_ids||[i.id])):null;
 const include=b=>!ids||ids.has(b.item_id);
 let qty=0,cost=0,unknown=0,net=0,sold=0,profit=0,gift=0,giftPending=0;
 const pending=new Set();
 for(const b of state.batches)if(include(b)&&!b.deletion&&b.remaining){
  qty+=b.remaining;if(b.cost_known===false)unknown+=b.remaining;else cost+=b.remaining_cost;
 }
 for(const s of state.sales)if(include(s)){
  net+=s.revenue;sold+=s.qty;
  if(s.cost_known===false)pending.add(s.order_id||'s'+s.id);else profit+=s.revenue-s.cost;
 }
 for(const g of state.gifts||[])if(include(g)&&g.sent){
  if(g.cost_known===false)giftPending++;else gift+=g.sent_cost;
 }
 return {qty,cost,unknown,net,sold,profit,pending:pending.size,gift,giftPending,after:profit-gift,average:qty&&!unknown?cost/qty:null};
}
function financialFigures(items){
 const x=financeTotals(db,items),f=displayFields();
 const labels={qty:'主库存',...financeLabels};
 const pending={cost:x.unknown&&x.unknown<x.qty?'部分待补':'',profit:x.pending,gift:x.giftPending,after:x.pending+x.giftPending};
 return ['qty','cost','average','net','profit','gift','after'].filter(k=>k==='qty'||f[k]).map(k=>{
  const partial=pending[k];
  return [labels[k],k==='qty'?x.qty+' 张':k==='cost'&&x.unknown&&x.unknown===x.qty?'待补':x[k]===null?(x.unknown?'待核算':'—'):yuan(x[k]),partial?(k==='cost'?'已记录 · '+partial:'已核算 · '+partial+' 笔待核算'):k==='net'?'售出 '+x.sold+' 张':k==='qty'?'可售 + 自留':k==='average'?'按剩余数量加权':k==='after'?'扣除已记录的赠送支出':''];
 });
}
function cumulativeGroup(key,first){
 return db.items.filter(i=>i.category===first.category&&(key==='category'||i.series===first.series));
}
function compactFigures(items,key){
 if(key&&!displayFields()[key])return '';
 const scope=key?cumulativeGroup(key,items[0]):items;
 const label=key?(key==='category'?'分类累计':'系列累计'):'';
 return '<div class="p1-figures">'+label+financialFigures(scope).map(([l,v,h])=>`<span>${l} <b>${v}</b>${h.includes('已')?' · '+h:''}</span>`).join('')+'</div>';
}
function renderFigures(items){
 for(const k of ['cost','average','net','profit'])document.body.classList.toggle('p1-hide-'+k,!displayFields()[k]);
 $('#stockScope').hidden=view!=='stock';
 $('#stats').innerHTML='<b class="p1-wide">全部累计</b>'+financialFigures().map(([l,v,h])=>`<div class="stat"><span>${l}</span><strong>${v}</strong><small>${h}</small></div>`).join('')+
 (['#category','#search','#seriesFilter','#roleFilter','#status'].some(s=>$(s).value)||view==='stock'&&$('#stockScope').value!=='all'?'<div class="p1-wide">当前筛选 · '+items.length+' 款'+compactFigures(items)+'</div>':'');
}
function financialStockCost(i){
 const f=displayFields(),x=remainingCostSummary(metrics(i).b);
 const none=x.pending&&!metrics(i).b.some(b=>!b.deletion&&b.remaining&&b.cost_known!==false);
 return (f.cost?none?'待补':(x.pending?'已记录 ':'')+yuan(x.known)+(x.pending?'<small>部分成本待补</small>':''):'')+
 (f.average?'<small>平均 '+(x.pending?'待核算':x.qty?yuan(x.average)+'/张':'—')+'</small>':'');
}
function salesBySeries(lines){
 const series=new Map();
 for(const r of lines){
  const i=db.items.find(x=>x.id===r.item_id),key=i?.series||'未分类';
  if(!series.has(key))series.set(key,[]);
  const refs=db.allocations.filter(a=>a.sale_id===r.id).map(a=>a.batch_id);
  const card=summaryFor(r.item_id)?.cards.find(c=>c.batches.some(b=>refs.includes(b.id)));
  series.get(key).push(`<div class="p1-sale-line"><b>${esc(window.roleDisplay?.displayRole(i?.ip)||i?.ip)} · ${esc(card?.name||r.member||i?.name)} × ${r.qty}</b>
   <span>${displayFields().net?'净收 '+yuan(r.revenue):''} ${saleAmounts(r)}</span>
   <button data-detail="${r.item_id}">采购批次 ${refs.map(n=>'#'+n).join(' / ')}</button></div>${r.note?'<small>'+esc(r.note)+'</small>':''}`);
 }
 const gifts=(db.gifts||[]).filter(g=>g.kind==='order'&&g.sent&&g.order_id===lines[0].order_id);
 const after=afterGifts(wholeOrder(lines),gifts);
 return (after?'<p class="p1-figures">整单'+after+'</p>':'')+[...series].map(([name,html])=>'<h4>'+esc(name)+'</h4>'+html.join('')).join('')+
 gifts.map(g=>`<p>随单赠品 · ${esc(giftLabel(g))} × ${g.sent} ${displayFields().gift?costText(g.sent_cost,g.cost_known):''}</p>`).join('');
}
function csvRows(items){
 const f=displayFields(),rows=[];
 if(view==='stock'){
  rows.push(['名称','分类','系列','组合','成员库存明细','总入库','剩余库存',...(f.cost?['库存成本']:[]),...(f.average?['平均单价']:[]),'状态']);
  for(const i of items){
   const m=metrics(i),x=remainingCostSummary(m.b);
   rows.push([i.name,i.category,i.series,i.ip,memberSummary(i),m.qty,m.left,...(f.cost?[x.pending?'部分成本待补':(x.known/100).toFixed(2)]:[]),...(f.average?[x.pending?'待核算':x.qty?(x.average/100).toFixed(2):'']:[]),m.status]);
  }
 }else{
  rows.push(['订单','系列','组合','成员版本','日期','数量',...(f.net?['净收入']:[]),...(f.cost?['已售成本']:[]),...(f.profit?['销售利润']:[]),'备注']);
  for(const s of db.sales){
   const i=items.find(i=>i.id===s.item_id);if(!i)continue;
   rows.push([s.order_id||'历史'+s.id,i.series,i.ip,s.member,s.date,s.qty,...(f.net?[(s.revenue/100).toFixed(2)]:[]),...(f.cost?[s.cost_known===false?'待补':(s.cost/100).toFixed(2)]:[]),...(f.profit?[s.cost_known===false?'待核算':((s.revenue-s.cost)/100).toFixed(2)]:[]),s.note]);
  }
 }
 const add=(label,group)=>rows.push([label,...financialFigures(group).map(([name,value,h])=>name+' '+value+' '+h)]);
 if(f.gift||f.after||f.category||f.series){
  rows.push([]);add('当前筛选汇总',items);
  for(const category of new Set(items.map(i=>i.category))){
   const group=items.filter(i=>i.category===category);
   if(f.category)add('分类累计 · '+category,cumulativeGroup('category',{category}));
   if(f.series)for(const series of new Set(group.map(i=>i.series)))add('系列累计 · '+category+' / '+series,cumulativeGroup('series',{category,series}));
  }
 }
 return rows;
}

// Per-line cost and profit are independent preferences. Order deductions use
// the entire order even when the sale list is filtered to just one series.
function saleAmounts(s){
 const f=displayFields();
 return [f.cost?'已售成本 '+costText(s.cost,s.cost_known!==false):'',f.profit?'销售利润 '+profitText(s):''].filter(Boolean).join(' · ');
}
function afterGifts(lines,gifts){
 if(!displayFields().after)return '';
 if(lines.some(s=>s.cost_known===false)||gifts.some(g=>g.cost_known===false||g.known===false))return '扣赠后利润待核算';
 const profit=lines.reduce((n,s)=>n+s.revenue-s.cost,0);
 return '扣赠后利润 '+yuan(profit-gifts.reduce((n,g)=>n+(g.sent_cost??g.cost),0));
}
function wholeOrder(lines){
 return lines[0].order_id?db.sales.filter(x=>x.order_id===lines[0].order_id):lines;
}
function saleSeries(lines){
 return [...new Set(wholeOrder(lines).map(s=>db.items.find(i=>i.id===s.item_id)?.series||'未分类'))].join(' / ');
}
function giftExpenseText(label,amount,known){
 return displayFields().gift?label+costText(amount,known):'';
}
