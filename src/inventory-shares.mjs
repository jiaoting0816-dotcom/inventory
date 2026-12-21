import {imageCorrectionsFor} from './catalog-images.mjs';
import {inventorySummaries,sameStyle} from './inventory-summary.mjs';
import {roleConfig,displayAsset} from './standard-roles.mjs';
import {publicAsset,assetImage} from './library.mjs';
import {ownerPrivateAssets} from './private-pools.mjs';
import {imageStore} from './images.mjs';
import {hash} from './accounts.mjs';
import {directoryMedia} from './catalog-directory.mjs';
import {shareImage} from './share-images.mjs';

const missing=()=>Object.assign(Error('未找到库存分享'),{status:404});
const poolKey=(category,series,privateId)=>JSON.stringify(privateId?['private',privateId]:[category,series]);

async function lookupStock(db,owner,payload){
 const state=JSON.parse(payload);
 // Keep original image bytes out of the listing query. Resolve only the requested card in the media route.
 const assets=(await db.prepare(`SELECT id,active,json_object(
  'category',json_extract(payload,'$.category'),'series',json_extract(payload,'$.series'),
  'ip',json_extract(payload,'$.ip'),'identity',json_extract(payload,'$.identity'),
  'members',json_extract(payload,'$.members'),'member_image_slots',json_extract(payload,'$.member_image_slots'),
  'image',CASE WHEN json_extract(payload,'$.image')<>'' THEN 'present' ELSE '' END,
  'member_images',(SELECT json_group_object(key,CASE WHEN value<>'' THEN 'present' ELSE '' END)
   FROM json_each(json_extract(payload,'$.member_images')))||''
 ) AS payload FROM shared_assets WHERE active=1 ORDER BY created_at,id`).all()).results.map(publicAsset);
 if(db.prepare){const {config}=await roleConfig(db);assets.forEach((x,n)=>assets[n]=displayAsset(x,config))}
 assets.push(...await ownerPrivateAssets(db,owner));
 const pools=new Map(),itemsById=new Map(state.items.map(i=>[i.id,i]));
 const add=(key,series,anchor)=>{
  if(!pools.has(key))pools.set(key,{series,anchors:[],cards:[]});
  const pool=pools.get(key);pool.anchors.push(anchor);return pool;
 };
 for(const asset of assets)add(poolKey(asset.category,asset.series,asset.private_pool_id),asset.series,['asset',asset.id]);
 const verifiedImages=await imageCorrectionsFor(db,owner);
 for(const group of inventorySummaries(state,assets,verifiedImages)){
  const asset=assets.find(a=>group.source_ids.some(id=>sameStyle(itemsById.get(id),a)));
  const series=asset?.series||group.series,category=asset?.category||group.category;
  const key=poolKey(category,series,asset?.private_pool_id);
  const pool=add(key,series,['item',group.id]);
  for(const id of group.source_ids)if(id!==group.id)pool.anchors.push(['item',id]);
  for(const card of group.cards){
   const qty=card.batches.reduce((sum,b)=>sum+(!b.reserved?b.remaining:0),0);
   if(!qty)continue;
   pool.cards.push({aliases:asset?.private_pool_id?[]:asset?.search_aliases||[],group:asset?.ip||group.ip,name:card.name||'普通款',qty,
    image:card.image||(!card.name?group.image:''),id:await hash(JSON.stringify([owner,group.id,card.id]))});
  }
 }
 return [...pools.values()];
}

export function allowedStock(pools,grant){
 if(grant.scope==='all')return pools;
 const anchors=new Set(JSON.parse(grant.anchors).map(a=>JSON.stringify(a)));
 return pools.filter(pool=>pool.anchors.some(anchor=>anchors.has(JSON.stringify(anchor))));
}

function stockView(pools,owner){
 return pools.filter(p=>p.cards.length).map(p=>({series:p.series,cards:p.cards.map(c=>({
  group:c.group,aliases:c.aliases,name:c.name,qty:c.qty,image:c.image?'/api/inventory-share/image/'+owner+'/'+c.id:''
 }))}));
}

async function authorized(db,viewer,owner){
 const row=await db.prepare(`SELECT a.id,a.display_name,a.payload,g.scope,g.anchors FROM inventory_share_grants g
  JOIN accounts a ON a.id=g.owner_id
  LEFT JOIN inventory_share_settings s ON s.owner_id=a.id
  WHERE a.id=? AND g.viewer_id=? AND a.status='active' AND COALESCE(s.paused,0)=0`).bind(owner,viewer).first();
 if(!row)throw missing();
 return row;
}

export async function shareGet(db,a,path,url){
 if(path==='incoming'){
  const rows=(await db.prepare(`SELECT a.id,a.display_name AS name,a.username FROM inventory_share_grants g
   JOIN accounts a ON a.id=g.owner_id LEFT JOIN inventory_share_settings s ON s.owner_id=a.id
   WHERE g.viewer_id=? AND a.status='active' AND COALESCE(s.paused,0)=0 ORDER BY a.display_name`).bind(a.id).all()).results;
  return {owners:rows};
 }
 if(path==='search'){
  const q=(url.searchParams.get('username')||'').trim().toLowerCase();
  if(!/^[a-z0-9_]{3,32}$/.test(q))return {users:[]};
  const row=await db.prepare("SELECT id,username,display_name AS name FROM accounts WHERE username=? AND status='active' AND id<>?").bind(q,a.id).first();
  return {users:row?[row]:[]};
 }
 if(path==='manage'){
  const settings=await db.prepare('SELECT paused FROM inventory_share_settings WHERE owner_id=?').bind(a.id).first();
  const grants=(await db.prepare(`SELECT a.id,a.username,a.display_name AS name,g.scope,g.anchors FROM inventory_share_grants g
   JOIN accounts a ON a.id=g.viewer_id WHERE g.owner_id=? ORDER BY a.display_name`).bind(a.id).all()).results;
  const pools=await lookupStock(db,a.id,a.payload);
  return {owner_id:a.id,paused:!!settings?.paused,pools:pools.map(p=>({id:JSON.stringify(p.anchors[0]),series:p.series})),
   grants:grants.map(g=>({id:g.id,name:g.name,username:g.username,scope:g.scope,
    pools:allowedStock(pools,g).map(p=>JSON.stringify(p.anchors[0]))}))};
 }
 const [action,owner,cardId]=path.split('/');
 if(!['view','image'].includes(action)||!owner)throw missing();
 const grant=await authorized(db,a.id,owner);
 const pools=allowedStock(await lookupStock(db,owner,grant.payload),grant);
 if(action==='view')return {name:grant.display_name,pools:stockView(pools,owner)};
 const card=pools.flatMap(p=>p.cards).find(c=>c.id===cardId);
 if(!card?.image)throw missing();
 let source=card.image;
 let publicImage=false;
 if(source.startsWith('/api/library-media/')){
  const [,id,part]=source.slice(5).split('/');
  const asset=await db.prepare('SELECT * FROM shared_assets WHERE id=?').bind(id).first();
  source=asset?assetImage(asset,part):null;
  publicImage=true;
 }else if(source.startsWith('/api/private-media/')){
  const media=await db.prepare('SELECT media_key FROM private_media WHERE id=? AND owner_id=?').bind(source.slice(19),owner).first();
  source=media?'/api/media/'+media.media_key:null;
 }
 let obj=null;
 if(source?.startsWith('/api/media/')&&(publicImage||source.startsWith('/api/media/'+owner+'/')))obj=await imageStore(db).get(source.slice(11));
 if(source?.startsWith('data:image/')){
  const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(source);
  if(match)obj={body:Uint8Array.from(atob(match[2]),x=>x.charCodeAt(0)),httpMetadata:{contentType:match[1]}};
 }
 if(publicImage&&source?.startsWith('https://'))obj=await directoryMedia(source);
 if(!obj)throw missing();
 const type=obj.httpMetadata.contentType,body=shareImage(obj.body,type);
 if(!body)throw missing();
 return new Response(body,{headers:{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

export async function sharePost(db,a,path,body){
 if(path==='pause'){
  if(typeof body.paused!=='boolean')throw Error('请选择分享状态');
  await db.prepare(`INSERT INTO inventory_share_settings(owner_id,paused) VALUES(?,?)
   ON CONFLICT(owner_id) DO UPDATE SET paused=excluded.paused`).bind(a.id,Number(body.paused)).run();
  return {ok:true};
 }
 if(path==='remove'){
  await db.prepare('DELETE FROM inventory_share_grants WHERE owner_id=? AND viewer_id=?').bind(a.id,String(body.viewer_id)).run();
  return {ok:true};
 }
 if(path!=='grant')throw missing();
 const target=await db.prepare("SELECT id FROM accounts WHERE id=? AND id<>? AND status='active'").bind(String(body.viewer_id),a.id).first();
 if(!target||!['all','selected'].includes(body.scope))throw Error('请选择有效的账号及分享范围');
 let anchors=[];
 if(body.scope==='selected'){
  const pools=await lookupStock(db,a.id,a.payload);
  if(!Array.isArray(body.pools)||!body.pools.length||body.pools.length>500)throw Error('请至少选择一个卡池');
  anchors=[...new Set(body.pools)].flatMap(id=>{
   const pool=pools.find(p=>JSON.stringify(p.anchors[0])===id);
   if(!pool)throw Error('卡池列表已更新，请刷新后重选');
   // Keep one stable account or directory reference. Choosing unrelated name reuse cannot widen access.
   return pool.anchors.filter(anchor=>anchor[0]===pool.anchors[0][0]);
  });
 }
 await db.prepare(`INSERT INTO inventory_share_grants(owner_id,viewer_id,scope,anchors) VALUES(?,?,?,?)
  ON CONFLICT(owner_id,viewer_id) DO UPDATE SET scope=excluded.scope,anchors=excluded.anchors`)
 .bind(a.id,target.id,body.scope,JSON.stringify(anchors)).run();
 return {ok:true};
}
