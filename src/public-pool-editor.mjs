import {poolIdentity,roleIdentity} from './pool-identity.mjs';
import {publicAsset,assetImage} from './library.mjs';
import {confirmCard,confirmed,normalizeReview,changes,editable,fingerprint,invalidate} from '../public/link-review-core.mjs';
export async function digest(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
const parse=r=>JSON.parse(r.payload);
function labelFields(label,group){const parts=label.split(/\s*·\s*/);if(parts.length>1)return {member:parts[0],version:parts.slice(1).join(' · ')};if(label==='隐藏')return {member:group,version:'隐藏'};const match=label.match(/^(.*?)[- ](隐藏|普卡|普通|SR|SSR|[AB]|\d+)$/i);return match?{member:match[1],version:match[2]}:{member:label,version:'普通'}}
export async function attachPublicBaseline(p,rows){
 p.public_base=await Promise.all(rows.map(async r=>({id:r.id,hash:await digest(r.payload),active:r.active??1})));
 for(const c of p.cards){for(const r of rows.filter(r=>r.active!==0)){const q=parse(r),identity=poolIdentity(r.id,q),v=identity.variants.find(v=>v.id===(c.public_variant_id||c.target_variant||'source-shii-'+p.source_id+'-'+c.id));if(v){const was=confirmed(c);c.public_variant_id=v.id;c.asset_id=r.id;c.image=JSON.parse(publicAsset(r).member_images)[v.name]||'';if(was)confirmCard(c);break}}}
 // Keep directory cards that were not part of this source import. A refresh must never delete them.
 for(const r of rows.filter(r=>r.active!==0)){const q=parse(r),projection=publicAsset(r);for(const v of poolIdentity(r.id,q).variants){if(p.cards.some(c=>c.public_variant_id===v.id))continue;const parts=v.name.split(/\s*·\s*/);p.cards.push({id:await digest(p.pool_id+':existing:'+v.id),public_variant_id:v.id,asset_id:r.id,source_id:'catalog-'+v.id,source_name:v.name,source_number:q.source_cards?.[v.id]?.number||'',group_id:await digest(p.pool_id+':group:'+roleIdentity(q.ip)),group:q.ip,...labelFields(v.name,q.ip),image:JSON.parse(projection.member_images)[v.name]||'',confirmed:false})}}
}
export async function openPublic(db,a,assetId){
 if(a.role!=='owner')throw Object.assign(Error('仅管理员可编辑公共卡池'),{status:403});
 const all=(await db.prepare('SELECT * FROM shared_assets').all()).results,first=all.find(r=>r.id===assetId&&r.active);if(!first)throw Error('公共卡池不存在');const info=parse(first),rows=all.filter(r=>r.active&&parse(r).category===info.category&&parse(r).series===info.series);
 const imports=(await db.prepare('SELECT * FROM link_imports WHERE owner_id=? ORDER BY updated_at DESC').bind(a.id).all()).results;
 // The source record and the daily maintenance entry share the same draft when possible.
 let existing=imports.find(r=>{const x=parse(r);return x.saved?.scope==='public'&&(x.public_base?.some(b=>b.id===first.id)||x.source_id===info.source?.id)});
 if(existing){const p=normalizeReview(parse(existing));if(!p.public_base){await attachPublicBaseline(p,rows);p.published_snapshot=editable(catalogView(p,rows));await db.prepare('UPDATE link_imports SET payload=?,revision=revision+1 WHERE id=? AND revision=?').bind(JSON.stringify(p),existing.id,existing.revision).run();existing=await db.prepare('SELECT * FROM link_imports WHERE id=? AND owner_id=?').bind(existing.id,a.id).first()}
  return {id:existing.id,revision:existing.revision,...normalizeReview(parse(existing))};}
 const source='catalog:'+await digest(first.id),id=await digest(a.id+':'+source),poolid=await digest(id+':pool');
 const p={kind:'catalog',source_id:source,source_url:info.source?.url||'',pool_id:poolid,category:info.category,name:info.series,month:info.series_month||'',phase:'review',cards:[],changes:[],saved:{scope:'public',url:'/pools?public='+first.id,at:new Date().toISOString()}};
 for(const r of rows){const q=parse(r),projection=publicAsset(r);for(const v of poolIdentity(r.id,q).variants){const parts=v.name.split(/\s*·\s*/),member=parts[0]||v.name,version=parts.slice(1).join(' · ')||'普通';const c={id:await digest(poolid+':'+v.id),public_variant_id:v.id,asset_id:r.id,group_id:await digest(poolid+':'+r.id),group:q.ip,...labelFields(v.name,q.ip),label_original:v.name,image:JSON.parse(projection.member_images)[v.name]||'',source_name:v.name,source_number:q.source_cards?.[v.id]?.number||'',source_id:q.source_cards?.[v.id]?.card_id||v.id,evidence:'已发布目录资料',confirmed:false};p.cards.push(c)}}
 p.source_count=p.cards.length;await attachPublicBaseline(p,rows);p.published_snapshot=editable(p);
 await db.prepare('INSERT OR IGNORE INTO link_imports(id,owner_id,source_id,payload,updated_at) VALUES(?,?,?,?,?)').bind(id,a.id,source,JSON.stringify(p),new Date().toISOString()).run();const r=await db.prepare('SELECT * FROM link_imports WHERE id=? AND owner_id=?').bind(id,a.id).first();return {id:r.id,revision:r.revision,...normalizeReview(parse(r))};
}
// Build a whole-directory update. Historical media slots are append-only, even when a card moves.
export async function planPublicUpdate(db,a,p){
 if(a.role!=='owner')throw Object.assign(Error('仅管理员可编辑公共卡池'),{status:403});
 const existing=(await db.prepare('SELECT * FROM shared_assets').all()).results,base=[];
 for(const b of p.public_base){const r=existing.find(x=>x.id===b.id);if(!r||await digest(r.payload)!==b.hash||(r.active??1)!==b.active)throw Object.assign(Error('公共卡池已被其他窗口修改，当前草稿已保留；请载入最新目录并核对冲突'),{status:409});base.push(r)}
 const delta=changes(p.published_snapshot,p);if(!delta.cards.length&&!delta.fields.length)return {rows:base,guards:[],changes:delta,unchanged:true};
 if(existing.some(r=>r.active&&!base.some(b=>b.id===r.id)&&parse(r).category===p.category&&parse(r).series===p.name))throw Error('目标分类下已有同名卡池，请保留独立系列名称');
 const grouped=new Map();for(const c of p.cards){const k=roleIdentity(c.group);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(c)}
 const used=new Set(),rows=[],guards=base.map(r=>[r.id,r.payload,r.active]),poolId=poolIdentity(base[0].id,parse(base[0])).pool_id;
 for(const [role,cards] of grouped){
  let old=base.find(r=>!used.has(r.id)&&roleIdentity(parse(r).ip)===role);
  if(!old)old=base.find(r=>!used.has(r.id)&&cards.some(c=>c.asset_id===r.id)&&p.cards.filter(c=>c.asset_id===r.id).every(c=>roleIdentity(c.group)===role));
  const id=old?.id||await digest(p.pool_id+':public-group:'+role);if(used.has(id))throw Error('组合归属冲突');used.add(id);
  const previous=old?parse(old):{},slots=previous.media_slots?[...previous.media_slots]:Object.values(JSON.parse(previous.member_images||'{}')).filter(Boolean),images={},imageSlots={},variants={};
  for(const c of cards){
   const original=base.find(r=>r.id===c.asset_id),projected=original?publicAsset(original):null;
   const oldVariant=original?poolIdentity(original.id,parse(original)).variants.find(v=>v.id===c.public_variant_id):null;
   const baseline=p.published_snapshot?.cards.find(x=>x.id===c.id);const label=oldVariant&&baseline?.member===c.member&&baseline?.version===c.version?oldVariant.name:c.member+' · '+c.version;
   let raw='';const originalUrl=oldVariant?JSON.parse(projected.member_images)[oldVariant.name]||'':'';
   if(c.image&&c.image===originalUrl){raw=assetImage(original,c.image.split('/').at(-1))||''}
   else if(c.image?.startsWith('/api/private-media/')){const ref=await db.prepare('SELECT media_key FROM private_media WHERE id=? AND owner_id=? AND pool_id=?').bind(c.image.slice(19),a.id,p.pool_id).first();if(!ref)throw Error(`${c.group} / ${label}：图片不属于本人当前草稿`);raw='/api/media/'+ref.media_key}
   else if(c.image)throw Error(`${c.group} / ${label}：图片来源无效，请重新上传`);
   if(raw){let n=slots.indexOf(raw);if(n<0){n=slots.length;slots.push(raw)}images[label]=raw;imageSlots[label]=n}
   if(variants[label])throw Object.assign(Error('同一组合中存在重复成员版本，请核对具体卡面'),{issues:[{id:c.id,series:p.name,group:c.group,member:c.member,version:c.version,field:'version',reason:'同一组合已有该成员版本，请区分不同卡面'}]});
   variants[label]=c.public_variant_id||c.target_variant||'source-shii-'+p.source_id+'-'+c.id;
   if(c.public_variant_id&&!oldVariant)throw Error(`${c.group} / ${label}：原卡面已变化，请载入最新目录`);
  }
  const sourceCards=Object.fromEntries(cards.flatMap(c=>{
   const source=base.find(r=>r.id===c.asset_id);
   const metadata=source&&parse(source).source_cards?.[c.public_variant_id];
   return metadata?[[c.public_variant_id,metadata]]:[];
  }));
  const q={...previous,...(Object.keys(sourceCards).length||previous.source_cards?{source_cards:sourceCards}:{}),category:p.category,series:p.name,series_month:p.month,ip:cards[0].group,members:JSON.stringify(Object.keys(variants)),member_images:JSON.stringify(images),image:previous.image||'',media_slots:slots,member_image_slots:imageSlots,identity:{pool_id:old?poolIdentity(old.id,previous).pool_id:poolId,cp_id:old?poolIdentity(old.id,previous).cp_id:'cp-'+role,variants},source:previous.source||{url:p.source_url,id:p.source_id,date_basis:p.date_basis},editor:{at:new Date().toISOString(),import_id:p.id||'',source_url:p.source_url}};
  rows.push({id,payload:JSON.stringify(q),active:1});
 }
 for(const r of base)if(!used.has(r.id)){const q=parse(r);q.media_slots||=Object.values(JSON.parse(q.member_images||'{}')).filter(Boolean);q.members='[]';q.member_images='{}';q.member_image_slots={};rows.push({id:r.id,payload:JSON.stringify(q),active:0})}
 return {rows,guards,changes:delta};
}

export function catalogView(p,rows){const next=structuredClone(p);for(const c of next.cards){const row=rows.find(r=>poolIdentity(r.id,parse(r)).variants.some(v=>v.id===c.public_variant_id));if(!row)continue;const q=parse(row),v=poolIdentity(row.id,q).variants.find(v=>v.id===c.public_variant_id),parts=v.name.split(/\s*·\s*/);const previous=fingerprint(c);c.group=q.ip;Object.assign(c,labelFields(v.name,q.ip));c.asset_id=row.id;c.image=JSON.parse(publicAsset(row).member_images)[v.name]||'';if(previous!==fingerprint(c))invalidate(c)}const first=rows.find(r=>r.active);if(first){const q=parse(first);next.name=q.series;next.category=q.category;next.month=q.series_month||''}return next}
