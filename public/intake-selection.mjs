
import {entryGroups} from './pool-entry-filter.mjs';
import {norm,cards,pools} from './pool-center-core.mjs';
import {displayMember,displayRole,roleRank} from './role-display.mjs';

export function quickName(series,role){
 const valid=v=>v&&!/^(?:未指定|未分类|未分组|未设置|无|通用|默认|其他|待归类|待分类|待确认|请选择.*|[-—]+)$/.test(v);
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
 const labels=new Map();
 for(const g of entryGroups(assets))for(const a of g.viewAssets)labels.set(a,{group:displayRole(g.ip),groupId:g.id,aliases:g.search_aliases});
 return assets.flatMap(a=>cards(a).map(c=>{
  const ref=a.catalog_refs?.[c.id],label=displayMember(c.label);
  const version=label.split(/\s*·\s*/)[1]||label.match(/(?:^|[ -])(隐藏|普卡|SSR|SR|[A-D]|\d+)$/i)?.[1]||'';
  const {group,groupId,aliases}=labels.get(a);
  const short=norm(label.split('·')[0])===norm(group)&&version?version:label;
  const title=[a.series,group,short,ref?.number].filter(Boolean).join(' · ');
  return {...c,asset:a,pool:poolKey(a),group,groupId,label:short,version,title,
    terms:[title,...aliases,ref?.name].filter(Boolean).map(norm)};
 })).sort((a,b)=>roleRank(a.asset.ip)-roleRank(b.asset.ip));
}
export function filteredFaces(all,{category,pool,group,version,q}){
 if(!pool)return [];
 const terms=String(q||'').trim().split(/\s+/).map(norm);
 return all.filter(c=>c.pool===pool&&(!category||category===c.asset.category)&&(!group||group===c.groupId)&&(!version||version===c.version)&&terms.every(t=>c.terms.some(s=>s.includes(t))));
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
 return JSON.stringify([l.shared_id,l.variant_id,l.qty,l.keep,l.cost_mode,l.prices,l.total_amount,l.unit_cost,l.total_cents,l.evidence,l.note,l.date,l.source,l.batch,l.name,l.question,l.direction]);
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
 const seen=new Set();
 let qty=0,index=0;
 // Receipt rows are appended in request order. One chosen face can split
 // into saleable / reserved lots, but their cost and quantity must reconcile.
 for(const row of request.rows){
  const entries=Object.entries(row.variant_quantities||{}).filter(([,v])=>+v>0);
  if(entries.length>1)return false;
  const [variant,n]=entries[0]||['',Number(row.qty)];
  const known=row.total_cost!==''&&row.total_cost!=null;
  let left=Number(n),cost=0,reserved=0;
  if(!Number.isSafeInteger(left)||left<=0)return false;
  while(left>0){
   const b=receipt.lines[index++];
   if(!b?.item_id||!b.batch_id||seen.has(String(b.batch_id))||!Number.isSafeInteger(b.qty)||b.qty<=0||b.qty>left||b.cost_known!==known)return false;
   if(variant&&b.variant_id!==variant)return false;
   if(known&&(!Number.isSafeInteger(b.total_cost)||b.total_cost<0))return false;
   seen.add(String(b.batch_id));left-=b.qty;qty+=b.qty;
   if(b.reserved)reserved+=b.qty;
   if(known)cost+=b.total_cost;
  }
  if(known&&cost!==Math.round(Number(row.total_cost)*100))return false;
  if(reserved!==String(row.keep_qty||0).split('-').reduce((s,v)=>s+Number(v),0))return false;
 }
 return index===receipt.lines.length&&qty===receipt.quantity;
}

// Evaluate the recipient in each clause before proposing a zero-cost purchase.
export function giftDirection(raw){
 const s=String(raw||'').replace(/\s/g,'');
 if(/卖出|售出|赠出|送出|我(?:已|要|在)?(?:赠送|送给)|(?:给|送|赠)(?:了|给)?(?:买家|客户|朋友|顾客|他人|对方|粉丝|别人|她|他)/.test(s))return 'out';
 if(/获赠|收到.*[送赠]|(?:赠|送)(?:了)?给我|卖家赠我/.test(s))return 'in';
 if(/赠|送给|白送/.test(s))return 'ask';
 return '';
}
