import {cards, norm} from './pool-center-core.mjs';

// CPs keep a third of a desktop row even when they have multiple editions.
export function entryLayout(asset) {
  const isTeam = ['lykn', 'jasper', 'clover', 'felizz'].includes(norm(asset.ip));
  return !isTeam ? 'pair' : cards(asset).length >= 6 ? 'wide' : 'team';
}

// Filtering never changes the draft or which cards are submitted.
export function entryCards(asset, query = '', quantities = {}, onlyFilled = false) {
  const terms = String(query).trim().split(/\s+/).map(norm).filter(Boolean);
  const group = [asset.ip, ...(asset.search_aliases || [])].map(norm).join(' ');
  const all = cards(asset);
  const memberTerms = new Set(terms.filter(term => ![asset.ip,...(asset.search_aliases || [])].some(x=>norm(x)===term) && all.some(card => norm(card.label).includes(term))));
  return all.filter(card => {
    return terms.every(term => memberTerms.has(term)
      ? norm(card.label).includes(term) : group.includes(term)||norm(asset.catalog_refs?.[card.id]?.name).includes(term)||norm(asset.catalog_refs?.[card.id]?.number).includes(term)) &&
      (!onlyFilled || Number(quantities[card.id]) > 0);
  });
}

// Display projection only. Keep the assets used by buildRows and by old drafts intact.
export function entryGroups(assets){
 const groups=new Map();
 for(const a of assets){
  const key=a.pool_id&&a.cp_id?JSON.stringify([a.private_pool_id||'',a.pool_id,a.cp_id]):'asset:'+a.id;
  if(!groups.has(key))groups.set(key,{...a,viewAssets:[],catalog_refs:{},search_aliases:[]});
  const group=groups.get(key);
  group.viewAssets.push(a);
  Object.assign(group.catalog_refs,a.catalog_refs);
  group.search_aliases.push(a.ip,...(a.search_aliases||[]));
 }
 return [...groups.values()];
}
