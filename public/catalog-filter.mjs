const key=x=>String(x??'').toLowerCase().replace(/[\s._/'’-]/g,'');
export function describePool(pool){
 const sources=new Map(),types=new Set();
 for(const a of pool.assets){
  if(a.private_pool_id)continue;
  if(a.collectible)types.add(a.collectible);
  for(const ref of Object.values(a.catalog_refs||{}))sources.set(ref.collection_id,ref);
 }
 if(types.size===1)pool.collectible=[...types][0];
 pool.sources=[...sources.values()];
 return pool;
}
export function catalogMatch(pool,{category='',series='',collectible='',role='',query=''}={}){
 if((category&&category!==pool.category)||(series&&series!==pool.id)||(collectible&&collectible!==pool.collectible))return false;
 if(!query.trim()&&!role)return true;
 const terms=query.trim().split(/\s+/).map(key);
 return pool.assets.some(a=>{
  const aliases=[a.ip,...(a.search_aliases||[])].map(key);
  const names=a.variants?.length?a.variants:JSON.parse(a.members||'[]').map(name=>({name}));
  const group=aliases.includes(key(role));
  const common=[key(pool.name),key(pool.category),...aliases];
  return (names.length?names:[{}]).some(v=>{
   const ref=a.catalog_refs?.[v.id];
   if(role&&!group&&key(v.name)!==key(role))return false;
   const fields=[...common,key(v.name),key(ref?.name),key(ref?.number)];
   return terms.every(term=>fields.some(f=>f.includes(term)));
  });
 });
}
