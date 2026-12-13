import {inventorySummaries,sameStyle} from './inventory-summary.mjs';

// Walk the same connected component as the home page, without building every other summary.
export function saleSources(state,id){
 const queue=state.items.filter(i=>i.id===Number(id)), seen=new Set(queue.map(i=>i.id));
 for(const item of queue)for(const other of state.items)if(!seen.has(other.id)&&sameStyle(item,other)){seen.add(other.id);queue.push(other)}
 return seen;
}
export function planSummarySale(state, request, assets) {
 const ids=saleSources(state,request.item_id);
 const group = inventorySummaries({...state,items:state.items.filter(i=>ids.has(i.id)),batches:state.batches.filter(b=>ids.has(b.item_id))}, assets).find(g => g.source_ids.includes(Number(request.item_id)));
 if (!group) throw Error('库存汇总不存在');
 if (!Array.isArray(request.cards) || !request.cards.length || request.cards.length > 500)
  throw Error('请选择要售出的卡面');
 const seen = new Set(), rows = new Map(), snapshot = [];
 for (const entry of request.cards) {
  const card = group.cards.find(c => c.id === entry.id);
  const qty = Number(entry.qty);
  if (!card || seen.has(entry.id) || !/^\d+$/.test(String(entry.qty)) || !Number.isSafeInteger(qty) || qty < 1)
   throw Error('卡面或数量有误，请重新选择');
  seen.add(entry.id);
  let remaining = qty;
  const batches = card.batches.filter(b => !b.reserved && b.remaining > 0 && b.date <= request.date)
   .sort((a,b) => a.date.localeCompare(b.date) || a.id-b.id);
  for (const batch of batches) {
   snapshot.push([card.id,batch.id,batch.remaining,batch.remaining_cost,batch.cost_known,batch.date]);
   if (!remaining) continue;
   const take = Math.min(remaining,batch.remaining), key = JSON.stringify([batch.item_id,batch.member]);
   if (!rows.has(key)) rows.set(key,{item_id:batch.item_id,member:batch.member,qty:0,limits:new Map()});
   const row = rows.get(key);
   row.qty += take;
   row.limits.set(batch.id,take);
   remaining -= take;
  }
  if (remaining) throw Error(card.name+'：所选日期可售库存不足');
 }
 return {rows:[...rows.values()],token:JSON.stringify([snapshot,request.cards,request.date,request.gross,request.shipping,request.fee||'0',request.note])};
}
