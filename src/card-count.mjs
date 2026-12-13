import {inventorySummaries} from './inventory-summary.mjs';
import {saleSources} from './summary-sale.mjs';
import {costPortion} from './cost-math.mjs';

const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const quantity=v=>/^\d+$/.test(String(v))&&+v<=1000000;
const sum=(rows,key)=>rows.reduce((n,b)=>n+b[key],0);

// Plan against the same fixed card projection as the inventory page, then commit once.
export function countCards(state,r,preview=false){
 const key=r.request_key;
 check(typeof key==='string'&&/^[a-zA-Z0-9-]{16,80}$/.test(key),'请求编号无效');
 if(state.items.some(i=>i.stock_adjustments?.some(e=>e.key===key)))return;
 const ids=saleSources(state,r.item_id);
 const g=inventorySummaries({...state,items:state.items.filter(i=>ids.has(i.id)),batches:state.batches.filter(b=>ids.has(b.item_id))},r._assets||[])[0];
 check(g&&Array.isArray(r.cards)&&r.cards.length&&r.cards.length<=500,'请选择需要调整的卡面');
 check(typeof r.reason==='string'&&r.reason.trim()&&r.reason.length<=500,'请填写调整原因');
 const seen=new Set(),changes=[],before=[],after=[],rows=[],snapshot=[];
 const at=new Date().toISOString(),copy=structuredClone(state);
 let next=Math.max(0,...state.batches.map(b=>b.id))+1;
 const batchMap=new Map(copy.batches.map(b=>[b.id,b]));
 for(const row of r.cards){
  const c=g.cards.find(x=>x.id===row.id);
  check(c&&!seen.has(row.id),'卡面重复或已变化');seen.add(row.id);
  check(quantity(row.qty)&&quantity(row.held)&&+row.held<=+row.qty,c.name+'：请填写有效库存，自留不得超过实际库存');
  const previous=[false,true].map(flag=>sum(c.batches.filter(b=>!!b.reserved===flag),'remaining'));
  check(previous[0]+previous[1]===row.old&&previous[1]===row.keep,c.name+'：库存已变化，请刷新核对');
  const delta=[row.qty-row.held-previous[0],+row.held-previous[1]];
  if(!delta[0]&&!delta[1])continue;
  const gain=delta[0]+delta[1]>0,known=row.unit!=null&&row.unit!=='';
  if(gain&&known)check(/^\d+(?:\.\d{1,2})?$/.test(String(row.unit))&&+row.unit<=1e6,'新增单价应为非负金额，最多两位小数');
  const impact={name:c.name,cost:0,pending:0,refs:[]};
  snapshot.push([c.id,c.batches.map(b=>[b.id,b.item_id,b.member,b.variant_id,b.reserved,b.remaining,b.remaining_cost,b.cost_known,b.date])]);
  const moved=[];
  for(const side of [0,1]){
   const old={member:c.name,reserved:!!side,qty:previous[side]};
   before.push(old);after.push({...old,qty:previous[side]+delta[side]});
   if(delta[side]>=0)continue;
   const first=side?row.firstHeld:row.first;
   const options=c.batches.filter(b=>!!b.reserved===!!side&&b.remaining>0)
    .sort((a,b)=>Number(b.id===first)-Number(a.id===first)||b.id-a.id);
   check(!first||options.some(b=>b.id===first),c.name+'：优先批次与可售或自留范围不符');
   if(c.pending&&options.length>1&&!first)throw Error(c.name+'：待确认卡面，请指定优先批次');
   let need=-delta[side];
   for(const original of options){
    const b=batchMap.get(original.id),qty=Math.min(b.remaining,need),cost=costPortion(b.remaining_cost,qty,b.remaining);
    b.remaining-=qty;b.remaining_cost-=cost;need-=qty;
    changes.push({batch_id:b.id,qty:-qty,cost:-cost});
    moved.push({b,qty,cost});
    impact.refs.push({id:b.id,qty,cost,known:b.cost_known!==false,reserved:!!side});
    if(!need)break;
   }
   check(!need,'可扣库存不足');
  }
  for(const side of [0,1]){
   let need=delta[side];
   while(need>0){
    const part=moved.find(x=>x.qty>0),source=part?.b;
    const qty=part?Math.min(need,part.qty):need;
    const cost=part?costPortion(part.cost,qty,part.qty):known?Math.round(+row.unit*100)*qty:0;
    check(Number.isSafeInteger(cost)&&cost<=1e12,'新增成本超出范围');
    const anchor=source||c.batches[0];
    if(!source){
     check(!c.pending||c.batches.length===1,'请先关联待确认卡面，再填写盘盈数量');
     if(known)impact.cost+=cost;else impact.pending+=qty;
    }
    const batch={id:next++,item_id:anchor?.item_id||g.id,member:anchor?.member??c.name,
     variant_id:c.legacy?anchor?.variant_id:c.id,source_batch_id:source?.id,reserved:!!side,
     intake_source:'adjustment',saved_at:at,qty,remaining:qty,total_cost:cost,remaining_cost:cost,
     cost:Math.round(cost/qty),cost_known:source?source.cost_known!==false:known,cost_estimated:!!source?.cost_estimated,
     date:source?.date||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'}),location:source?.location||'',note:'手动调整：'+r.reason.trim()};
    copy.batches.push(batch);changes.push({batch_id:batch.id,qty,cost});
    if(part){part.qty-=qty;part.cost-=cost}
    need-=qty;
   }
  }
  for(const part of moved)if(part.b.cost_known===false)impact.pending-=part.qty;else impact.cost-=part.cost;
  rows.push(impact);
 }
 check(rows.length,'数量没有变化');
 const token=JSON.stringify([key,g.id,r.cards,r.reason,snapshot]);
 if(preview)return {token,rows};
 check(r.token===token,'库存或成本已变化，请重新预览');
 const target=copy.items.find(i=>i.id===g.id);
 (target.stock_adjustments??=[]).push({key,at,source:'manual',reason:r.reason.trim(),before,after,changes,rows,removed_cost:rows.reduce((n,x)=>n+Math.max(0,-x.cost),0)});
 Object.assign(state,copy);
}
