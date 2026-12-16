const financeLabels={cost:'库存成本',average:'平均单价',net:'净收入',profit:'销售利润',gift:'赠品支出',after:'扣赠后利润',category:'一级分类汇总',series:'二级系列汇总'};
const stockScopes={all:'全部',stock:'有库存',available:'有可售',held:'仅自留',empty:'无库存'};
function displayFields(){
 const on=financeVisible();
 return db.preferences?.display||{cost:on,average:on,net:true,profit:on,gift:on,after:on,category:true,series:true,scope:'all'};
}
function scopeMatches(m){
 return view!=='stock'||({all:true,stock:m.left>0,available:m.available>0,held:m.left>0&&!m.available,empty:m.left===0})[$('#stockScope').value];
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
  if(s.unassigned||s.cost_known===false)pending.add(s.order_id||'s'+s.id);else profit+=s.revenue-s.cost;
 }
 for(const g of state.gifts||[])if(include(g)&&g.sent){
  if(g.cost_known===false)giftPending++;else gift+=g.sent_cost;
 }
 let awaiting=0;
 for(const o of state.orders||[])if(o.allocation_pending){
  const lines=state.sales.filter(s=>s.order_id===o.id);
  if(lines.length&&lines.every(include))net+=o.gross-o.shipping-(o.fee||0);
  else if(lines.some(include))awaiting++;
 }
 return {awaiting,qty,cost,unknown,net,sold,profit,pending:pending.size,gift,giftPending,after:profit-gift,average:qty&&!unknown?cost/qty:null};
}
function financialFigures(items){
 const x=financeTotals(db,items),f=displayFields();
 const labels={qty:'主库存',...financeLabels};
 const pending={net:x.awaiting,cost:x.unknown&&x.unknown<x.qty?'部分待补':'',profit:x.pending,gift:x.giftPending,after:x.pending+x.giftPending};
 return ['qty','cost','average','net','profit','gift','after'].filter(k=>k==='qty'||f[k]).map(k=>{
  const partial=pending[k];
  if(k==='net'&&x.awaiting)return [labels[k],'待分摊',x.awaiting+' 笔待分摊'];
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
function financialStockCost(i){
 const f=panels.flags("detail"),x=remainingCostSummary(metrics(i).b);
 const none=x.pending&&!metrics(i).b.some(b=>!b.deletion&&b.remaining&&b.cost_known!==false);
 return (f.cost?none?'待补':(x.pending?'已记录 ':'')+yuan(x.known)+(x.pending?'<small>部分成本待补</small>':''):'')+
 (f.average?'<small>平均 '+(x.pending?'待核算':x.qty?yuan(x.average)+'/张':'—')+'</small>':'');
}
function salesBySeries(lines,matched=lines){
 const series=new Map(),memo=orderNotes(lines);
 for(const r of lines){
  const i=db.items.find(x=>x.id===r.item_id),key=i?.series||'未分类';
  if(!series.has(key))series.set(key,[]);
  const refs=db.allocations.filter(a=>a.sale_id===r.id).map(a=>a.batch_id);
  const card=summaryFor(r.item_id)?.cards.find(c=>c.batches.some(b=>refs.includes(b.id)));
  series.get(key).push(`<div class="p1-sale-line"><b>${esc(window.roleDisplay?.displayRole(i?.ip)||i?.ip)} · ${esc(window.roleDisplay?.displayMember(card?.name||r.member||i?.name)||card?.name||r.member||i?.name)} × ${r.qty}</b>
   <span>${panels.flags('order').net?'净收 '+(r.unassigned?'待分摊':yuan(r.revenue))+(r.ratio!=null&&panels.flags('order').cost?' · 占比 '+(r.ratio*100).toFixed(2)+'%':''):''} ${saleAmounts(r)}</span>
   <div>${db.allocations.filter(a=>a.sale_id===r.id).map(a=>ledger.tag(a)).join(' ')||'<button data-detail="'+r.item_id+'">查看历史记录</button>'}</div></div>${memo.distinct&&r.note?'<small>'+esc(r.note)+'</small>':''}`);
 }
 const gifts=(db.gifts||[]).filter(g=>g.kind==='order'&&g.sent&&g.order_id===lines[0].order_id);
 return '<details class="og-shares" '+(lines.length>1?'open':'')+'><summary>商品分摊与扣减批次</summary>'+[...series].map(([name,html])=>'<h4>'+esc(name)+(matched.some(s=>db.items.find(i=>i.id===s.item_id)?.series===name)?'':' · 其他系列')+'</h4>'+html.join('')).join('')+'</details>'+
 (gifts.length?'<small>整单扣除随单赠品，系列支出按赠品原卡池统计。</small>':'')+gifts.map(g=>`<p>随单赠品 · ${esc(giftLabel(g))} × ${g.sent} ${panels.flags('order').gift?costText(g.sent_cost,g.cost_known):''}</p>`).join('')+(memo.note?'<p class="og-note">整单备注　'+esc(memo.note)+'</p>':'');
}
function csvRows(items,selectedSales){
 const f=displayFields(),rows=[];
 if(view==='stock'){
  rows.push(['名称','分类','系列','组合','成员库存明细','总入库','剩余库存',...(f.cost?['库存成本']:[]),...(f.average?['平均单价']:[]),'状态']);
  for(const i of items){
   const m=metrics(i),x=remainingCostSummary(m.b);
   rows.push([i.name,i.category,i.series,i.ip,memberSummary(i),m.qty,m.left,...(f.cost?[x.pending?'部分成本待补':(x.known/100).toFixed(2)]:[]),...(f.average?[x.pending?'待核算':x.qty?(x.average/100).toFixed(2):'']:[]),m.status]);
  }
 }else{
  rows.push(['订单','系列','组合','成员版本','日期','数量',...(f.net?['分摊实付','分摊邮费','分摊手续费','净收入']:[]),...(f.cost?['已售成本']:[]),...(f.profit?['销售利润']:[]),...(f.gift?['分摊随单赠品支出']:[]),...(f.after?['分摊扣赠后利润']:[]),'明细备注','整单备注']);
  for(const s of selectedSales||db.sales){
   const i=items.find(i=>i.id===s.item_id);if(!i)continue;
   const x=lineFigures(db,[s]),all=wholeOrder([s]),o=db.orders?.find(o=>o.id===s.order_id);
   const distinct=all.some(l=>l.note!==s.note),first=(selectedSales||db.sales).find(l=>all.includes(l)&&items.some(i=>i.id===l.item_id))===s;
   rows.push([s.order_id||'历史'+s.id,i.series,i.ip,s.member,s.date,s.qty,...(f.net?['paid','ship','fee','net'].map(k=>s.unassigned?'待分摊':(x[k]/100).toFixed(2)):[]),...(f.cost?[s.cost_known===false?'待补':(s.cost/100).toFixed(2)]:[]),...(f.profit?[s.unassigned||s.cost_known===false?'待核算':((s.revenue-s.cost)/100).toFixed(2)]:[]),...(f.gift?[x.giftPending||x.gift==null?'待核算':(x.gift/100).toFixed(2)]:[]),...(f.after?[!f.profit&&!(db.gifts||[]).some(g=>g.kind==='order'&&g.sent&&g.order_id===s.order_id)?'':x.after==null?'待核算':(x.after/100).toFixed(2)]:[]),distinct?s.note:'',first?o?.note??(distinct?'':s.note):'']);
  }
 }
 const add=(label,group)=>rows.push([label,...financialFigures(group).map(([name,value,h])=>name+' '+value+' '+h)]);
 if(f.gift||f.after||f.category||f.series){
  rows.push([]);
  if(selectedSales){
   const v=lineFigures(db,selectedSales)
   rows.push(['当前筛选汇总 · 售出商品分摊','售出数量 '+selectedSales.reduce((n,l)=>n+l.qty,0)+' 张',
    ...['net','profit','gift','after'].filter(k=>f[k]).map(k=>financeLabels[k]+' '+(v[k]==null||k==='gift'&&v.giftPending?'待核算':yuan(v[k])))])
  }else add('当前筛选汇总',items);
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
 const f=typeof panels==='undefined'?displayFields():panels.flags('order');
 return [f.cost?'已售成本 '+costText(s.cost,s.cost_known!==false):'',f.profit?'销售利润 '+(s.unassigned?'待核算':profitText(s)):''].filter(Boolean).join(' · ');
}
function afterGifts(lines,gifts){
 if(!(typeof panels==='undefined'?displayFields():panels.flags('order')).after)return '';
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
 return (typeof panels==='undefined'?displayFields():panels.flags('warehouse')).gift?label+costText(amount,known):'';
}

// Order-level charges are apportioned for display only. The saved net line remains authoritative.
function lineFigures(state,lines){
 let waiting=false,paid=0,ship=0,fee=0,cogs=0,net=0,pending=0,gift=0,giftPending=0
 const chosen=new Set(lines.map(s=>s.id)),orders=new Set(),byOrder=new Map()
 for(const s of state.sales){
  if(!s.order_id)continue
  if(!byOrder.has(s.order_id))byOrder.set(s.order_id,[])
  byOrder.get(s.order_id).push(s)
 }
 for(const s of lines){
  orders.add(s.order_id||'s'+s.id);net+=s.revenue
  if(s.cost_known===false)pending++;else cogs+=s.cost||0
 }
 for(const o of state.orders||[]){
  if(!orders.has(o.id))continue
  const all=byOrder.get(o.id).sort((a,b)=>a.id-b.id),total=all.reduce((n,s)=>n+s.qty,0)
  const gifts=(state.gifts||[]).filter(g=>g.kind==='order'&&g.order_id===o.id&&g.sent)
  if(gifts.some(g=>g.cost_known===false))giftPending++
  const expense=gifts.reduce((n,g)=>n+g.sent_cost,0)
  if(o.allocation_pending){
   if(all.every(x=>chosen.has(x.id))){
    ship+=o.shipping;fee+=o.fee||0;gift+=expense
   }else waiting=true
   continue
  }
  // Cover each saved negative net first. Split the remaining cost of delivery and
  // platform fees together, then assign postage within those cents. Rounding
  // the two charges independently can fabricate a negative buyer payment.
  const byCost=o.allocation_rule==='sold-cost-v1'&&all.some(x=>x.cost>0)
  const weight=byCost?all.reduce((n,x)=>n+x.cost,0):total
  const charges=(o.shipping||0)+(o.fee||0)
  const floor=all.reduce((a,s)=>a+Math.max(-s.revenue,0),0)
  const share=(amount,n,weight)=>weight?Number((BigInt(amount)*BigInt(n)+BigInt(Math.floor(weight/2)))/BigInt(weight)):0
  let n=0,allocated=0,postage=0
  for(const s of all){
   const w=byCost?s.cost:s.qty
   const portion=v=>share(v,n+w,weight)-share(v,n,weight)
   const charge=charges>=floor?Math.max(-s.revenue,0)+portion(charges-floor):portion(charges)
   allocated+=charge
   const next=share(o.shipping||0,allocated,charges),delivery=next-postage
   if(chosen.has(s.id)){ship+=delivery;fee+=charge-delivery;gift+=portion(expense)}
   n+=w;postage=next
  }
 }
 if(waiting)return {paid:null,ship:null,fee:null,net:null,cogs,gift:null,giftPending,orders:orders.size,profit:null,after:null,pending,waiting}
 for(const o of state.orders||[])if(orders.has(o.id)&&o.allocation_pending)net+=o.gross-o.shipping-(o.fee||0)
 paid=net+ship+fee
 return {paid,ship,fee,cogs,net,gift,giftPending,orders:orders.size,profit:pending?null:net-cogs,after:pending||giftPending?null:net-cogs-gift,pending}
}
function orderValues(lines){
 const x=lineFigures(db,lines)
 return panels.keys('order').map(k=>panels.labels[k]+' '+(x[k]==null||k==='cogs'&&x.pending||k==='gift'&&x.giftPending?'待核算':yuan(x[k]))).join(' · ')
}
function feeField(value=0,id='saleFee'){
 return `<label>平台手续费（元）${panels.help('fee')}<input id="${id}" name="fee" aria-label="平台手续费（元）" type="number" min="0" step=".01" value="${(value/100).toFixed(2)}"></label>`
}
