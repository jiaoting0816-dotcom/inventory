// Navigation is not a purchase draft. Never discard pending request receipts here.
export function landing(store,search=''){
 const params=new URLSearchParams(search),requested=params.get('private');
 if(requested)return {id:'private:'+requested};
 if(params.get('public'))return {assetId:params.get('public')};
 store.current=null;
 if(params.get('return')!=='1'){store.tab='public';store.filters={};store.filtersByTab={};store.homeScroll=0;}
 return {id:null};
}
export function draftState(d){
 if(d?.pending)return '保存结果待确认';
 if(!d)return '';
 const filled=o=>Object.values(o||{}).some(v=>v!==''&&v!==undefined&&v!==null);
 return filled(d.quantities)||filled(d.costs)||filled(d.names)||d.totalCost||d.note||d.date?'有入库草稿':'';
}

// Old public draft keys include the display name. Relink only by unambiguous IDs.
export function relinkDrafts(drafts,pools){
 const variants=new Map(),assets=new Map();
 for(const p of pools)for(const a of p.assets){
  assets.set(a.id,p.id);
  for(const v of a.variants||[])variants.set(v.id,p.id);
 }
 for(const [key,d] of Object.entries(drafts)){
  if(!d||key.startsWith('private:'))continue;
  const refs=[...Object.keys(d.quantities||{}),...Object.keys(d.costs||{})].map(k=>variants.get(k));
  for(const id of [...(d.assetIds||[]),...Object.keys(d.names||{}),...(d.pending?.rows||[]).map(r=>r.shared_id)])refs.push(assets.get(id));
  const ids=new Set(refs.filter(Boolean));
  if(ids.size!==1)continue;
  const [next]=ids;
  if(next===key||next.startsWith('private:')||drafts[next])continue;
  drafts[next]=d;delete drafts[key];
 }
}
