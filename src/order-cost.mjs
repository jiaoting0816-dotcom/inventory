import {splitCost} from './cost-math.mjs';

// Only orders created with this rule participate. Never run on load or as a migration.
export const rule='sold-cost-v1';
export function allocateOrder(order,lines){
 if(order?.allocation_rule!==rule||!lines.length)return;
 const pending=lines.some(x=>x.cost_known===false);
 const sum=lines.reduce((n,x)=>n+x.cost,0);
 const weights=lines.map(x=>sum?x.cost:x.qty);
 const base=weights.reduce((n,w)=>n+w,0);
 const net=order.gross-order.shipping-(order.fee||0);
 const parts=pending?[]:splitCost(Math.abs(net),weights);
 order.allocation_pending=pending;
 for(const [i,line] of lines.entries()){
  line.unassigned=pending;
  line.ratio=pending?null:weights[i]/base;
  line.revenue=pending?0:Math.sign(net)*parts[i]||0;
  line.price=Math.round(line.revenue/line.qty)||0;
 }
}
export function refreshAffected(state,changes){
 const ids=new Set(changes.map(c=>c.id));
 const selected=new Set(state.sales.filter(x=>ids.has(x.id)).map(x=>x.order_id));
 for(const o of state.orders||[])if(selected.has(o.id)&&o.allocation_rule===rule)
  allocateOrder(o,state.sales.filter(x=>x.order_id===o.id).sort((a,b)=>a.id-b.id));
}

// A cost correction on one card can change the net shares of its order siblings.
export function previewShares(state,changes){
 const affected=new Map(changes.map(x=>[x.id,x]));
 for(const o of state.orders||[]){
  if(o.allocation_rule!==rule)continue;
  const lines=state.sales.filter(s=>s.order_id===o.id).sort((a,b)=>a.id-b.id);
  if(!lines.some(l=>affected.has(l.id)))continue;
  const copy=lines.map(l=>({...l,...affected.get(l.id)}));
  allocateOrder({...o},copy);
  lines.forEach((s,i)=>{
   let c=affected.get(s.id);
   if(!c){
    c={id:s.id,before_cost:s.cost,before_known:s.cost_known!==false,cost:s.cost,cost_known:s.cost_known!==false,revenue:s.revenue,share_only:true};
    changes.push(c);
   }
   Object.assign(c,{before_pending:!!s.unassigned,after_pending:copy[i].unassigned,after_revenue:copy[i].revenue});
  });
 }
}
