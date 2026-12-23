import {checkSourceKeys,printed} from './catalog-keys.mjs';
import index from './catalog-reference.json' with {type:'json'};
import {imageURL} from './link-source.mjs';
import {shareImage} from './share-images.mjs';

// Public source metadata only. Old matches remain read-only references, never saved on an item.
export function catalogAsset(asset) {
 if(asset.private_pool_id || asset.scope==='private')return asset;
 const refs={},types=new Set();
 for(const v of asset.variants){
  const original=asset.source_cards?.[v.id], known=index.lookups[v.id];
  const [pool,number,card]=known||[original?.collection_id,original?.number,original?.card_id];
  const source=index.sources[pool];
  if(!source||!card||original&&(original.card_id!==card||original.collection_id!==pool))continue;
  types.add(source[1]);
  refs[v.id]={collection_id:pool,number,card_id:card,name:source[0],date:source[2],source_type:source[3],series_key:source[4]};
 }
 if(!types.size)return asset;
 return {...asset,collectible:types.size===1?[...types][0]:'',catalog_refs:refs};
}
export function sourceDiff(pool,rows,assets){
 const sources=new Map(),assigned=new Map(),duplicates=new Set();
 const number=r=>r.coll_num??r.card_number??r.number;
 const unique=checkSourceKeys(rows.map(r=>({pool:r.collection_id,card:r.id,num:number(r)})));
 for(const asset of assets)for(const ref of Object.values(asset.catalog_refs||{})){
  if(sources.has(ref.card_id))duplicates.add(ref.card_id);
  sources.set(ref.card_id,ref);
  if(ref.collection_id===pool){
   const n=printed(ref.number);
   if(assigned.has(n))duplicates.add(assigned.get(n)),duplicates.add(ref.card_id);
   assigned.set(n,ref.card_id);
  }
 }
 const result={existing:0,added:[],conflicts:[]};
 for(const r of rows.filter(x=>x.collection_id===pool)){
  const no=printed(number(r)),owner=sources.get(r.id);
  if(!unique(pool,r.id,no)||duplicates.has(r.id)||index.quarantined.includes(r.id)||(owner&&(owner.collection_id!==pool||printed(owner.number)!==no))||(assigned.has(no)&&assigned.get(no)!==r.id))result.conflicts.push(r.id);
  else if(owner)result.existing++;
  else result.added.push({id:r.id,number:r.coll_num??r.number??no,name:r.name});
 }
 return result;
}
// On-demand public image proxy only. No remote write, cookies, redirects or background sync.
export async function directoryMedia(source,read=fetch){
 try{
  const url=imageURL(source);
  if(!url?.startsWith('https://img.cards.shiishopping.com/cards/'))return null;
  // Workers supports manual or follow. Reject all 3xx via response.ok below.
  const response=await read(url,{redirect:'manual',signal:AbortSignal.timeout(10000),cf:{cacheTtl:3600}});
  const type=response.headers.get('content-type')?.split(';')[0];
  if(!response.ok||!['image/webp','image/png','image/jpeg'].includes(type)||!response.body)return null;
  const reader=response.body.getReader(),parts=[];let total=0;
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if((total+=value.length)>2250000){await reader.cancel();return null}
   parts.push(value);
  }
  const bytes=new Uint8Array(total);let offset=0;
  for(const p of parts){bytes.set(p,offset);offset+=p.length}
  if(!shareImage(bytes,type))return null;
  return {body:bytes,httpMetadata:{contentType:type}};
 }catch{return null}
}
