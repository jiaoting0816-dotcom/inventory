import {inventorySummaries,sameStyle} from './inventory-summary.mjs';

// Walk the same connected component as the home page, without building every other summary.
export function saleSources(state,id){
 const queue=state.items.filter(i=>i.id===Number(id)), seen=new Set(queue.map(i=>i.id));
 for(const item of queue)for(const other of state.items)if(!seen.has(other.id)&&sameStyle(item,other)){seen.add(other.id);queue.push(other)}
 return seen;
}
export function planSummarySale(state, request, assets) {
 if(request.cross_pool){
  if(!Array.isArray(request.cards)||!request.cards.length||request.cards.length>500)throw Error('请选择 1–500 款卡面');
  const byGroup=new Map(), ids=new Set(),groups=new Set();
  for(const [index,c] of request.cards.entries()){
   if(!Number.isSafeInteger(c.item_id))throw Error('请选择卡池与卡面');
   if(!byGroup.has(c.item_id))byGroup.set(c.item_id,[]);
   byGroup.get(c.item_id).push({...c,index});
  }
  const parts=[],rows=[];
  for(const [item_id,cards] of byGroup){
   if(groups.has(item_id))throw Error('请合并同一汇总的卡面选择');
   for(const id of saleSources(state,item_id))groups.add(id);
   const part=planSummarySale(state,{item_id,cards,date:request.date},assets);
   parts.push([item_id,part.token]);
   for(const row of part.rows){
    for(const id of row.limits.keys()){
     if(ids.has(id))throw Error('请勿重复选择同一卡面');
     ids.add(id);
    }
    rows.push(row);
   }
  }
  rows.sort((a,b)=>a.position-b.position);
  return {rows,token:JSON.stringify([parts,request.gross,request.shipping,request.fee,request.note,request.gifts,request.request_key])};
 }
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
  const batches = card.batches.filter(b => !b.deletion && !b.reserved && b.remaining > 0 && b.date <= request.date)
   .sort((a,b) => Number(b.id===entry.first)-Number(a.id===entry.first)||a.date.localeCompare(b.date) || a.id-b.id);
  if(entry.first&&!batches.some(b=>b.id===entry.first))throw Error(card.name+'：优先批次不可用，请重新核对日期和库存');
  if(entry.index!=null&&card.pending&&batches.length>1&&!entry.first)throw Error(card.name+'：待确认卡面，请指定优先批次');
  for (const batch of batches) {
   snapshot.push([card.id,batch.item_id,batch.member,batch.id,batch.remaining,batch.remaining_cost,batch.cost_known,batch.date]);
   if (!remaining) continue;
   const take = Math.min(remaining,batch.remaining), key = JSON.stringify([card.id,batch.item_id,batch.member]);
   if (!rows.has(key)) rows.set(key,{item_id:batch.item_id,member:batch.member,qty:0,limits:new Map(),position:entry.index,card_id:card.id});
   const row = rows.get(key);
   row.qty += take;
   row.limits.set(batch.id,take);
   remaining -= take;
  }
  if (remaining) throw Error(card.name+'：所选日期可售库存不足');
 }
 return {rows:[...rows.values()],token:JSON.stringify([snapshot,request.cards,request.date,request.gross,request.shipping,request.fee||'0',request.note])};
}
