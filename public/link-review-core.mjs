// Same review semantics in the browser and the server; never depends on list order.
export const cardFields=c=>({id:c.id,group:c.group||'',member:c.member||'',version:c.version||'',image:c.image||'',target_variant:c.target_variant||'',accept_source_image:!!c.accept_source_image});
export const fingerprint=c=>JSON.stringify(cardFields(c));
export const confirmed=c=>c.confirmed===true&&c.confirmation===fingerprint(c);
export function confirmCard(c){c.confirmed=true;c.confirmation=fingerprint(c);return c}
export function invalidate(c){c.confirmed=false;delete c.confirmation;return c}
export function normalizeReview(p){for(const c of p.cards||[]){if(c.confirmed===true&&!c.confirmation)confirmCard(c);if(c.confirmation&&!confirmed(c))invalidate(c)}return p}
export const editable=p=>({category:p.category||'',name:p.name||'',month:p.month||'',target:p.target||null,cards:(p.cards||[]).map(c=>({...cardFields(c),confirmed:confirmed(c),confirmation:c.confirmation||''})).sort((a,b)=>a.id.localeCompare(b.id))});
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function changes(before,after){const a=before?.cards||[],b=after.cards||[];const rows=b.filter(c=>!same(cardFields(a.find(x=>x.id===c.id)||{}),cardFields(c))).map(c=>({id:c.id,before:a.find(x=>x.id===c.id)||null,after:cardFields(c)}));return {cards:rows,fields:['category','name','month'].filter(k=>(before?.[k]||'')!==(after[k]||''))}}
export function dirtyCount(base,p){const a=base?.cards||[];return (p.cards||[]).filter(c=>!same({...cardFields(c),confirmed:confirmed(c)},(()=>{const old=a.find(x=>x.id===c.id)||{};return {...cardFields(old),confirmed:confirmed(old)}})())).length}
export function reviewIssues(p){const out=[],seen=new Set();for(const c of p.cards||[]){const add=(field,reason)=>out.push({id:c.id,series:p.name,member:c.member||c.source_name,group:c.group,version:c.version,field,reason});for(const k of ['group','member','version'])if(!String(c[k]||'').trim())add(k,({group:'请填写组合或单人归属',member:'请填写成员',version:'请填写版本'})[k]);if(!confirmed(c))add('confirmed','请人工勾选确认录入当前卡面资料');const key=JSON.stringify([c.group?.trim().toLowerCase(),c.member?.trim(),c.version?.trim()]);if(seen.has(key))add('version','同组合成员与版本重复，请区分实际卡面版本');seen.add(key)}return out}
export function recordState(p){if(p.phase!=='review')return '处理中';if(p.saved&&p.published_snapshot){const d=changes(p.published_snapshot,p);if(d.cards.length||d.fields.length)return '有未发布修改';return '已发布'}if(p.saved)return p.draft_saved_at>p.saved.at?'有未发布修改':'已发布';return (p.cards||[]).some(c=>!confirmed(c))?'待确认':'草稿已保存'}
// Three-way merge never silently chooses a local value over another window's edit.
export function mergeDraft(base,local,remote){const result=structuredClone(remote),conflicts=[];for(const k of ['category','name','month','target']){if(!same(base?.[k],local[k])){if(!same(base?.[k],remote[k])&&!same(local[k],remote[k])){conflicts.push({field:k,local:local[k],remote:remote[k]});result[k]=local[k];}else result[k]=local[k]}}
 for(const c of local.cards||[]){const b=base?.cards?.find(x=>x.id===c.id),r=result.cards.find(x=>x.id===c.id);if(!r){conflicts.push({id:c.id,field:'card',local:c,remote:null});continue}for(const k of ['group','member','version','image','target_variant','accept_source_image'])if(!same(b?.[k],c[k])){if(!same(b?.[k],r[k])&&!same(c[k],r[k])){conflicts.push({id:c.id,field:k,local:c[k],remote:r[k]});r[k]=c[k];}else r[k]=c[k]}if(confirmed(c)&&fingerprint(c)===fingerprint(r))confirmCard(r);else if(!same(b?.confirmation,c.confirmation)&&!confirmed(c))invalidate(r);if(!confirmed(r))invalidate(r)}return {draft:result,conflicts}}

// Compare only canonical source identifiers. Never infer a purchase from an import.
export function sourceMatch(value,records,catalog){
 let u;try{u=new URL(value)}catch{return null}
 const m=u.hash.match(/^#collection\/([a-zA-Z0-9-]{8,80})$/);
 if(!m||u.origin!=='https://cards.shiishopping.com'||u.username||u.password||u.search||u.pathname!=='/')return null;
 const record=records.find(r=>r.source_id===m[1]);
 const assetId=record?.saved?.url?.startsWith('/pools?public=')?new URLSearchParams(record.saved.url.split('?')[1]).get('public'):null;
 const asset=catalog.find(a=>record?.saved?.scope==='private'?a.private_pool_id===record.saved.id:
  a.scope!=='private'&&(a.id===assetId||a.source?.url===u.href||Object.values(a.catalog_refs||{}).some(x=>x.collection_id===m[1])||Object.values(a.source_cards||{}).some(x=>x.collection_id===m[1])));
 if(!record&&!asset)return null;
 const inStock=!!asset&&catalog.some(a=>(asset.private_pool_id?a.private_pool_id===asset.private_pool_id:
  !a.private_pool_id&&a.category===asset.category&&a.series===asset.series)&&a.has_intake);
 return {record,asset,inStock,...(asset?.catalog_refs?{catalogUrl:u.href}:{})};
}

export function needsReview(pool,card){
 if(confirmed(card))return false;
 if(!pool.saved||!pool.published_snapshot)return true;
 const original=pool.published_snapshot.cards.find(c=>c.id===card.id);
 return !original||fingerprint(original)!==fingerprint(card);
}

// Only a deliberate choice of a known candidate resolves an ambiguous solo.
export function suggestRegular(card){
 const normalize=s=>String(s||'').trim().toLowerCase();
 if(!card.suggest_regular||card.confirmed||card.version?.trim()||!card.member?.trim())return false;
 if(!card.candidates?.some(c=>normalize(c.group)===normalize(card.group)&&normalize(c.member)===normalize(card.member)))return false;
 card.version='普卡';return true;
}
