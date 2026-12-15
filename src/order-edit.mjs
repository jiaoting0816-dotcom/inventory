import {mutate} from './inventory.mjs';
import {inventorySummaries} from './inventory-summary.mjs';
import {giftPlan,recordGifts,restore} from './gift-expense.mjs';

function check(ok,msg){if(!ok)throw Error(msg)}
const key=(group,card)=>JSON.stringify([group,card]);
const money=v=>{
 check(typeof v==='string'&&/^\d+(\.\d{1,2})?$/.test(v)&&+v<=100000000,'金额须为非负数，最多两位小数');
 return Math.round(+v*100);
};
export function editResult(s,id){
 for(const o of s.orders||[]){
  const edit=o.edits?.find(e=>e.key===id);
  if(edit)return edit;
 }
}

// Keep physical gift lots, even when the same card came from several items.
// Only the increase consumes FIFO stock. Reductions unwind the latest gift first.
function reconcile(s,o,r,date,assets){
 const active=()=>s.gifts?.filter(g=>g.kind==='order'&&g.order_id===o.id&&g.sent)||[];
 const snapshot=()=>active().map(({id,batch_id,item_id,member,sent,sent_cost,cost_known})=>({id,batch_id,item_id,member,sent,sent_cost,cost_known}));
 const before=snapshot(),items=new Map(),byBatch=new Map();
 check(Array.isArray(r.gifts)&&r.gifts.length<=100,'请选择至多 100 款赠品');
 if(!before.length&&!r.gifts.length)return {before,after:[]};
 for(const g of inventorySummaries(s,assets))for(const c of g.cards){
  const row={item_id:g.id,id:c.id,original:[],count:0};
  items.set(key(g.id,c.id),row);
  for(const b of c.batches)byBatch.set(b.id,row);
 }
 for(const gift of active()){
  const row=byBatch.get(gift.batch_id);
  check(row&&s.batches.some(b=>b.id===gift.batch_id&&b.item_id===gift.item_id&&!b.deletion),'无法核实原赠品批次，请先核对原单');
  row.original.push(gift);row.count+=gift.sent;
 }
 for(const g of r.gifts){
  const row=items.get(key(g.item_id,g.id));
  check(row&&!row.target&&/^\d+$/.test(String(g.qty))&&Number.isSafeInteger(+g.qty)&&+g.qty>0,'赠品重复、数量无效或卡面已变化');
  row.target=+g.qty;
 }
 const gifts=[];
 for(const row of items.values())if(row.target>row.count)
  gifts.push({item_id:row.item_id,id:row.id,qty:String(row.target-row.count)});
 const input={gifts,request_key:r.request_key,date,_assets:assets,note:'调整随单赠品 #'+o.id};
 if(gifts.length){
  check(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,'原销售日期不明确，无法补赠');
  try{
   input.gift_token=giftPlan(s,input).token;
   recordGifts(s,input,o);
  }catch(e){throw Error('销售日 '+date+' 的可售批次核对失败，不能使用自留或之后购入的卡。'+e.message)}
 }
 for(const row of items.values()){
  let release=row.count-(row.target||0);
  for(const g of row.original.reverse()){
   if(release<=0)break;
   const qty=Math.min(release,g.sent);
   restore(s,input,g,qty);release-=qty;
  }
 }
 return {before,after:snapshot()};
}

export function planOrderEdit(state,r,assets=[]){
 check(/^[a-zA-Z0-9-]{16,80}$/.test(r.request_key),'修改编号无效');
 check(!editResult(state,r.request_key)&&!state.gift_events?.some(e=>e.key===r.request_key)&&!state.orders.some(o=>o.request_key===r.request_key),'修改编号已使用');
 const s=structuredClone(state),sale=s.sales.find(l=>l.id===r.id);
 check(sale,'订单已不存在，请重新核对');
 const lines=s.sales.filter(l=>sale.order_id?l.order_id===sale.order_id:l.id===sale.id).sort((a,b)=>a.id-b.id);
 let o=s.orders.find(x=>x.id===sale.order_id);
 check(!sale.order_id||o,'原订单关联缺失');
 check(typeof r.note==='string'&&r.note.length<=1000,'整单备注最多 1000 字');
 const common=lines.every(l=>(l.note||'')===(sale.note||''))?sale.note||'':'';
 const before={gross:o?.gross??sale.revenue,shipping:o?.shipping??0,fee:o?.fee??0,note:o?.note??common};
 const after={gross:money(r.gross),shipping:money(r.shipping),fee:money(r.fee),note:r.note};
 const priceChanged=['gross','shipping','fee'].some(k=>before[k]!==after[k]);
 if(priceChanged||!o){
  mutate(s,'edit-sale-order',{id:r.id,gross:r.gross,shipping:r.shipping,fee:r.fee});
  o=s.orders.find(x=>x.id===sale.order_id);
  o.edits.pop(); // replace amount-only audit with a single combined change
 }
 o.note=r.note;
 const gs=reconcile(s,o,r,lines.every(l=>l.date===sale.date)?sale.date:'',assets);
 before.gifts=gs.before;after.gifts=gs.after;
 const preview={order_id:o.id,before,after,changed:JSON.stringify(before)!==JSON.stringify(after),
  lines:lines.map(({id,qty,cost,cost_known,revenue,ratio,unassigned})=>({id,qty,cost,cost_known,revenue,ratio,unassigned}))};
 const change={at:new Date().toISOString(),key:r.request_key,before,after};
 (o.edits??=[]).push(change);
 return {state:s,preview,change};
}
