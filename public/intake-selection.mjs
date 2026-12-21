
import {norm,cards,pools} from './pool-center-core.mjs';
import {displayMember,displayRole,roleRank} from './role-display.mjs';

export function quickName(series,role){
 const valid=v=>v&&!/^(?:未分类|未分组|未设置|无|通用|默认|其他|待归类|待分类|待确认|请选择.*|[-—]+)$/.test(v);
 return [series?.trim(),role?.trim()].filter(valid).join(' · ').slice(0,150);
}
export const poolKey=a=>a.private_pool_id?'private:'+a.private_pool_id:JSON.stringify([a.category,a.series]);
export function intakeScope(assets,ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>5||new Set(ids).size!==ids.length)throw Error('请选择 1 至 5 个不同卡池');
 const selected=assets.filter(a=>ids.includes(poolKey(a)));
 if(new Set(selected.map(poolKey)).size!==ids.length)throw Error('卡池已变更或无权访问，请重新选择');
 return selected;
}
export function faces(assets){
 return assets.flatMap(a=>cards(a).map(c=>{
  const ref=a.catalog_refs?.[c.id],label=displayMember(c.label);
  const version=label.split(/\s*·\s*/)[1]||label.match(/(?:^|[ -])(隐藏|普卡|SSR|SR|[A-D]|\d+)$/i)?.[1]||'';
  const title=[a.series,displayRole(a.ip),label,ref?.number].filter(Boolean).join(' · ');
  return {...c,asset:a,pool:poolKey(a),group:displayRole(a.ip),label,version,title,
    terms:[title,...(a.search_aliases||[]),ref?.name].filter(Boolean).map(norm)};
 })).sort((a,b)=>roleRank(a.asset.ip)-roleRank(b.asset.ip));
}
export function filteredFaces(all,{category,pool,group,version,q}){
 if(!pool)return [];
 const terms=String(q||'').trim().split(/\s+/).map(norm);
 return all.filter(c=>c.pool===pool&&(!category||category===c.asset.category)&&(!group||group===c.group)&&(!version||version===c.version)&&terms.every(t=>c.terms.some(s=>s.includes(t))));
}
export function poolList(assets){
 return pools(assets).map(p=>({...p,title:(p.private_pool_id?'我的 · ':'')+p.name,terms:[p.name,...p.sources.map(s=>s.name),...p.assets.flatMap(a=>[a.ip,...(a.search_aliases||[]),...a.variants.map(v=>v.name)])].map(norm)}));
}
export function priceParts(line){
 if(line.cost_mode!=='prices')return null;
 const parts=String(line.prices||'').trim().split(/\s*[、,，+＋和]\s*|\s+/);
 if(!parts.length||parts.length!==line.qty||!parts.every(x=>/^\d{1,9}(?:\.\d{1,2})?$/.test(x)&&+x<=1e8))throw Error('请逐张填写采购价，价格笔数要与数量一致');
 return parts.map(x=>Math.round(Number(x)*100));
}
export function amountOf(l){
 try{
  const parts=priceParts(l);if(parts)return parts.reduce((s,v)=>s+v,0);
  if(l.cost_mode!=='unit'&&l.total_amount===undefined)return l.total_cents;
  const unit=l.cost_mode==='unit',s=unit?l.unit_cost:l.total_amount;
  if(!s||!/^\d+(?:\.\d{1,6})?$/.test(s))return null;
  const [i,f='']=s.split('.');
  return Number(((BigInt(i)*1000000n+BigInt(f.padEnd(6,'0')))*BigInt(unit?l.qty:1)+5000n)/10000n);
 }catch{return null}
}
export function confirmation(l){
 return JSON.stringify([l.shared_id,l.variant_id,l.qty,l.keep,l.cost_mode,l.prices,l.total_amount,l.unit_cost,l.total_cents,l.evidence,l.note,l.date,l.source,l.batch,l.name,l.question]);
}
// Only collapse independently priced units with identical provenance.
// Keep group indices, different receipt metadata and each original price intact.
export function combineUnits(draft,text){
 if(draft.cost_groups?.length)return draft;
 const lines=[],groups=new Map();
 for(const l of draft.lines){
  const amount=amountOf(l);
  if(!l.shared_id||!l.variant_id||l.qty!==1||l.keep!==0||!Number.isSafeInteger(amount)||amount<0||!l.evidence||!text.includes(l.evidence)){
   lines.push(l);continue;
  }
  const key=JSON.stringify([l.shared_id,l.variant_id,l.name,l.note,l.batch,l.source,l.date,l.question]);
  const prev=groups.get(key);
  if(!prev){groups.set(key,{line:{...l},prices:[amount]});lines.push(groups.get(key).line);continue}
  const first=prev.line,from=text.indexOf(first.evidence),to=text.indexOf(l.evidence);
  prev.prices.push(amount);
  first.evidence=text.slice(Math.min(from,to),Math.max(from+first.evidence.length,to+l.evidence.length));
  Object.assign(first,{qty:prev.prices.length,prices:prev.prices.map(x=>(x/100).toFixed(2)).join(' + '),cost_mode:'prices',total_cents:null,unit_cost:undefined,total_amount:undefined});
 }
 return {...draft,lines};
}

export function validReceipt(receipt,request){
 if(!request?.request_key||receipt?.request_key!==request.request_key||!Array.isArray(receipt.lines)||!receipt.lines.length)return false;
 let qty=0;
 for(const row of receipt.lines){
  if(!row?.item_id||!row.batch_id||!Number.isSafeInteger(row.qty)||row.qty<=0||typeof row.cost_known!=='boolean'||(row.cost_known&&!Number.isSafeInteger(row.total_cost)))return false;
  qty+=row.qty;
 }
 return qty===receipt.quantity&&qty===request.rows.reduce((sum,r)=>sum+(r.variant_quantities?Object.values(r.variant_quantities).reduce((a,v)=>a+Number(v),0):Number(r.qty)),0);
}
