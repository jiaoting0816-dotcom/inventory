import {planSummarySale} from './summary-sale.mjs';
import {costPortion} from './cost-math.mjs';

function check(ok,msg){if(!ok) throw Error(msg)}
function keyOf(r){
 check(/^[a-zA-Z0-9-]{16,80}$/.test(r.request_key||''),'请刷新后重新选择赠品');
 return r.request_key;
}
// Use the same card IDs, eligible sources and FIFO as a sale, without creating any sale.
export function giftPlan(state,r){
 const key=keyOf(r),groups=new Map(),lines=[],source=new Map(state.batches.map(b=>[b.id,b]));
 check(Array.isArray(r.gifts)&&r.gifts.length>0&&r.gifts.length<=100,'请选择 1–100 个赠品卡面');
 for(const {item_id,id,qty} of r.gifts){
  check(Number.isSafeInteger(item_id)&&typeof id==='string','请选择具体卡面');
  if(!groups.has(item_id))groups.set(item_id,[]);
  groups.get(item_id).push({id,qty});
 }
 const used=new Set();
 for(const [item_id,cards] of groups){
  const {rows}=planSummarySale(state,{item_id,cards,date:r.date||'9999-12-31'},r._assets||[]);
  for(const row of rows)for(const [id,qty] of row.limits){
   check(!used.has(id),'赠品卡面重复');used.add(id);
   const b=source.get(id);
   lines.push({id,item_id:b.item_id,member:b.member,qty,cost:costPortion(b.remaining_cost,qty,b.remaining),known:b.cost_known!==false,remaining:b.remaining,remaining_cost:b.remaining_cost});
  }
 }
 return {token:JSON.stringify([key,r.gifts,lines,r.note]),lines};
}
function event(s,r,g,action){
 (s.gift_events??=[]).push({key:r.request_key,at:new Date().toISOString(),action,kind:g.kind,gift_id:g.id,batch_id:g.batch_id,order_id:g.order_id,item_id:g.item_id,member:g.member,qty:g.sent,cost:g.sent_cost,cost_known:g.cost_known,note:r.note});
}
export function recordGifts(s,r,order=null){
 const key=keyOf(r);
 if(s.gift_events?.some(e=>e.key===key))return;
 const plan=giftPlan(s,r);
 check(plan.token===r.gift_token,'赠品库存或成本已变化，请重新预览');
 const note=order?'随订单 #'+order.id:r.note;
 check(typeof note==='string'&&note.trim()&&note.length<=1000,'请填写转入原因');
 const gifts=s.gifts??=[];
 let n=gifts.reduce((n,g)=>Math.max(n,g.id),0);
 for(const line of plan.lines){
  const b=s.batches.find(b=>b.id===line.id);
  b.remaining-=line.qty;b.remaining_cost-=line.cost;
  const g={id:++n,batch_id:b.id,item_id:b.item_id,member:b.member,qty:line.qty,remaining:0,remaining_cost:0,sent:line.qty,sent_cost:line.cost,cost_known:line.known,note,kind:order?'order':'loose',order_id:order?.id,request_key:order?order.request_key:key};
  gifts.push(g);event(s,{...r,note},g,'transfer');
 }
 return plan;
}
export function restore(s,r,g,qty=g.sent){
 const b=s.batches.find(b=>b.id===g.batch_id);
 check(b&&!b.deletion&&b.item_id===g.item_id&&b.remaining+g.sent<=b.qty,'来源批次已变化，请先核对');
 const cost=costPortion(g.sent_cost,qty,g.sent);
 event(s,r,{...g,sent:qty,sent_cost:cost},'return');
 b.remaining+=qty;b.remaining_cost+=cost;
 g.qty-=qty;g.sent-=qty;g.sent_cost-=cost;
 if(!g.sent)g.reversed_at=new Date().toISOString();
}
export function reverseLoose(s,r){
 const key=keyOf(r);
 if(s.gift_events?.some(e=>e.key===key))return;
 const g=s.gifts?.find(x=>x.id===r.id);
 check(g?.kind==='loose'&&g.sent>0&&g.sent===r.qty&&g.sent_cost===r.cost&&g.cost_known===r.known,'转入信息已变化，请重新核对');
 check(typeof r.note==='string'&&r.note.trim()&&r.note.length<=1000,'请填写更正原因');
 restore(s,r,g);
}
export function undoOrderGifts(s,id){
 for(const g of s.gifts||[])if(g.kind==='order'&&g.order_id===id&&g.sent)
  restore(s,{request_key:'undo-'+g.request_key,note:'撤销随单赠品 #'+id},g);
}
export function displayPrefs(p){
 if(!p)return {};
 const keys=['cost','average','net','profit','after','gift','category','series'];
 check(keys.every(k=>typeof p[k]==='boolean')&&['all','stock','available','held','empty'].includes(p.scope),'显示设置无效');
 const display=Object.fromEntries([...keys,'scope'].map(k=>[k,p[k]]));
 if(p.sections){
  display.sections={};
  for(const name of ['home','cat','series','detail','batch','preview','order','more','warehouse']){
   const cols=p.sections[name];if(['more','warehouse'].includes(name)&&cols===undefined)continue;
   check(Array.isArray(cols)&&cols.length<=20&&cols.every(x=>typeof x==='string'&&/^[a-z]{1,12}$/.test(x)),'显示栏目无效');
   display.sections[name]=[...new Set(cols)];
  }
 }
 return {display};
}
