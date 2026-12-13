// Receipts are immutable. Only exact request + original batch links are editable.
import { intake } from './inventory.mjs';
import { splitCost } from './cost-math.mjs';
import { previewBatchCorrection, applyCorrection } from './batch-correction.mjs';
import { previewBatchDeletion, deleteBatch } from './batch-deletion.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};
function money(v){
 if(v==='')return null;
 check(/^\d+(?:\.\d{1,2})?$/.test(String(v)) && +v<=1e8,'金额须为非负数，最多两位小数');
 return Math.round(+v*100);
}
const yuan=n=>n===null?'':(n/100).toFixed(2);
function info(b,i){return {batch_id:b.id,item_id:b.item_id,series:i.series,ip:i.ip,name:i.name,member:b.member,variant_id:b.variant_id,reserved:!!b.reserved,qty:b.qty,remaining:b.remaining,total_cost:b.total_cost,cost_known:b.cost_known!==false,date:b.date,note:b.note||'',purchase_source:b.purchase_source||'',batch_name:b.batch_name||'',intake_source:b.intake_source}}
export function purchaseHistory(s){
 const batches=new Map(s.batches.map(b=>[b.id,b])),items=new Map(s.items.map(i=>[i.id,i]));
 const links=new Map();for(const b of s.batches){if(!b.intake_request_key||b.source_batch_id)continue;const k=b.intake_request_key;if(!links.has(k))links.set(k,[]);links.get(k).push(b)}
 return (s.intake_receipts||[]).map(receipt=>{
  const key=receipt.request_key,history=(s.purchase_changes||[]).filter(x=>x.purchase===key);
  const originals=[...receipt.lines,...history.flatMap(h=>h.added)];
  const exact=!!key&&originals.length>0&&originals.length===links.get(key)?.length&&new Set(originals.map(l=>l.batch_id)).size===originals.length&&originals.every(l=>{const b=batches.get(l.batch_id);return b&&b.intake_request_key===key&&!b.source_batch_id&&b.item_id===l.item_id&&items.has(l.item_id)});
  const rows=exact?originals.map(l=>batches.get(l.batch_id)).filter(b=>!b.deletion).map(b=>info(b,items.get(b.item_id))):[];
  return {receipt,history,exact,rows,closed:exact&&!rows.length};
 }).reverse();
}
export function purchaseResult(s,key){return s.purchase_changes?.find(h=>h.key===key)}
const changed=(a,b)=>['qty','date','purchase_source','note','total_cost','cost_known'].some(k=>a[k]!==b[k]);
export function planPurchase(state,r,assets=[]){
 check(/^[-a-zA-Z0-9]{16,72}$/.test(r.request_key||''),'请求编号无效');
 const previous=purchaseResult(state,r.request_key);
 if(previous){check(previous.purchase===r.purchase,'请求编号已用于其他采购');return {state,change:previous}}
 const purchase=purchaseHistory(state).find(x=>x.receipt.request_key===r.purchase);
 check(purchase?.exact&&!purchase.closed,'原始关联不完整或已撤销，请核对单批次记录');
 check(typeof r.reason==='string'&&r.reason.trim()&&r.reason.length<=1000,'请填写更正或撤销原因');
 const revoke=r.action==='revoke';check(revoke||r.action==='edit','请选择更正或撤销');
 const s=structuredClone(state),at=new Date().toISOString(),old=purchase.rows;
 const rows=revoke?[]:r.rows;
 check(Array.isArray(rows)&&rows.length<=1000&&(revoke||rows.length),'整笔误录请使用撤销');
 const kept=new Set(),adds=new Set();
 const entries=rows.map(row=>{
  const original=old.find(b=>b.batch_id===row.batch_id);
  const qty=Number(row.qty);check(/^\d+$/.test(String(row.qty))&&qty>=1&&qty<=1e6,'购入数量须为 1–1000000 的整数');
  let asset;
  if(row.batch_id!=null){check(original&&!kept.has(row.batch_id),'该批次不属于本次采购或已重复');kept.add(row.batch_id)}
  else{
   asset=assets.find(a=>a.id===row.shared_id);check(asset,'新增卡款不存在或无权访问');
   const names=JSON.parse(asset.members||'[]');check(names.length?names.includes(row.member):row.member==='','新增卡面与目录不一致');
   const id=JSON.stringify([asset.id,row.member]);check(!adds.has(id)&&!old.some(l=>s.items.find(i=>i.id===l.item_id)?.shared_id===asset.id&&l.member===row.member),'已有此卡面，请直接修改原行数量');adds.add(id);
  }
  return {original,asset,qty,row};
 });
 if(!revoke){
  check(['total','unit'].includes(r.mode),'请选择成本方式');
  check(r.date===undefined||(/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(Date.parse(r.date))&&new Date(r.date).toISOString().slice(0,10)===r.date),'购入日期无效');
  for(const k of ['note','purchase_source'])check(r[k]===undefined||typeof r[k]==='string'&&r[k].length<=(k==='note'?1000:150),'来源或备注过长');
 }
 const total=!revoke&&r.mode==='total'?money(r.total):null;
 const parts=total===null?null:splitCost(total,entries.map(e=>e.qty));
 const changes=[],added=[],orders=new Set(),transfers=[],gifts=[],blocked=[];
 for(const b of old.filter(b=>!kept.has(b.batch_id))){
  const req={batch_id:b.batch_id,reason:r.reason,request_key:r.request_key+'-d'+b.batch_id};
  const p=previewBatchDeletion(s,req);
  if(p.blockers.length){blocked.push([b.ip,b.member,'#'+b.batch_id,...p.blockers.map(x=>x.text)].join(' · '));continue}
  deleteBatch(s,{...req,token:p.token});changes.push({before:b,after:null});
 }
 check(!blocked.length,'不能移除有关联的批次：'+blocked.join('；'));
 entries.forEach(({row,original:b,asset,qty},index)=>{
  let amount;
  if(r.mode==='total')amount=parts?.[index]??null;
  else if(row.unit!==undefined){const unit=money(row.unit);amount=unit===null?null:unit*qty}
  else {check(b,'请填写新增卡面单价或留空待补');amount=!b.cost_known?null:qty===b.qty?b.total_cost:Math.round(b.total_cost*qty/b.qty)}
  check(amount===null||Number.isSafeInteger(amount)&&amount<=1e10,'该行成本超出范围');
  const date=r.date??b?.date??old[0].date,note=r.note??b?.note??'',purchase_source=r.purchase_source??b?.purchase_source??'';
  const base={qty,date,note,purchase_source,total_cost:yuan(amount)};
  if(!b){
   const names=JSON.parse(asset.members||'[]');
   intake(s,{...base,_asset:asset,category:asset.category,series:asset.series,ip:asset.ip,name:asset.name||asset.series+' '+asset.ip,cost_mode:'total',member_quantities:names.length?Object.fromEntries(names.map(n=>[n,n===row.member?qty:0])):undefined});
   const batch=s.batches.at(-1);Object.assign(batch,{saved_at:at,intake_request_key:r.purchase,intake_source:'correction'});
   const after=info(batch,s.items.find(i=>i.id===batch.item_id));added.push(after);changes.push({before:null,after});return;
  }
  if(!changed(b,{...b,qty,date,note,purchase_source,cost_known:amount!==null,total_cost:amount??0}))return;
  const batch=s.batches.find(x=>x.id===b.batch_id);
  const req={...base,batch_id:b.batch_id,reason:r.reason,request_key:r.request_key+'-c'+index,estimated:amount===b.total_cost&&!!batch.cost_estimated};
  let p;try{p=previewBatchCorrection(s,req,true)}catch(e){throw Error(b.series+' · '+b.ip+' '+b.member+' #'+b.batch_id+'：'+e.message)}
  applyCorrection(s,req,p);p.sales.forEach(x=>orders.add(x.id));transfers.push(...p.batches.map(x=>x.id));gifts.push(...p.gifts.map(x=>x.id));
  changes.push({before:b,after:info(batch,s.items.find(i=>i.id===batch.item_id))});
 });
 check(changes.length,'没有实际变化，请返回修改');
 for(const x of s.sales)if(x.order_id&&s.orders.some(o=>o.id===x.order_id&&o.allocation_rule==='sold-cost-v1')&&s.sales.some(y=>orders.has(y.id)&&y.order_id===x.order_id))orders.add(x.id);
 const saleInfo=(src,id)=>{const x=src.sales.find(a=>a.id===id);return {cost:x.cost_known===false?null:x.cost,profit:x.cost_known===false||x.unassigned?null:x.revenue-x.cost,order:x.order_id||id}};
 const impact=(ids,fn)=>[...new Set(ids)].map(id=>({id,before:fn(state,id),after:fn(s,id)}));
 const stock=(src,id)=>{const b=src.batches.find(x=>x.id===id);return b?{qty:b.remaining,reserved:!!b.reserved,cost:b.cost_known===false?null:b.remaining_cost}:null};
 const change={key:r.request_key,purchase:r.purchase,at,action:r.action,reason:r.reason.trim(),mode:revoke?undefined:r.mode,added,changes,orders:impact(orders,saleInfo),stock:impact([...changes.map(x=>(x.before||x.after).batch_id),...transfers],stock),gifts:impact(gifts,(src,id)=>{const g=src.gifts.find(x=>x.id===id);return g.cost_known===false?null:g.sent_cost+g.remaining_cost})};
 (s.purchase_changes??=[]).push(change);return {state:s,change};
}
