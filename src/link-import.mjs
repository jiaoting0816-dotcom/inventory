import {catalogAsset,sourceDiff} from './catalog-directory.mjs';
import {normalizeReview,confirmed,fingerprint,invalidate,editable,reviewIssues,changes,recordState} from '../public/link-review-core.mjs';
import {openPublic,attachPublicBaseline,planPublicUpdate,catalogView} from './public-pool-editor.mjs';
import {mergePublicGroup,privateMerge} from './link-catalog.mjs';
import {collectionURL,readPublicJSON,parseCards,mergeSource,imageURL,importCounts} from './link-source.mjs';
import {imageStore} from './images.mjs';
import {publicAsset,replaceSharedImages} from './library.mjs';
import {validatePrivatePool,validId} from './private-pools.mjs';
import {standardId,displayAsset} from './standard-roles.mjs';
import {poolIdentity} from './pool-identity.mjs';
const normalized=s=>String(s||'').trim().toLowerCase();
const now=()=>new Date().toISOString();
async function stable(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
const visible=r=>({id:r.id,revision:r.revision,updated_at:r.updated_at,...normalizeReview(JSON.parse(r.payload))});
async function owned(db,a,id){const r=await db.prepare('SELECT * FROM link_imports WHERE id=? AND owner_id=?').bind(id,a.id).first();if(!r)throw Object.assign(Error('未找到本人导入草稿'),{status:404});return r}
async function save(db,row,p){const r=await db.prepare('UPDATE link_imports SET payload=?,revision=revision+1,updated_at=? WHERE id=? AND owner_id=? AND revision=?').bind(JSON.stringify(p),now(),row.id,row.owner_id,row.revision).run();if(!r.meta.changes)throw Object.assign(Error('草稿已在另一窗口更新，请重新读取；填写内容仍保留'),{status:409});return {id:row.id,revision:row.revision+1,...p}}
export async function importGet(db,a,id){if(id)return visible(await owned(db,a,id));const r=await db.prepare('SELECT * FROM link_imports WHERE owner_id=? ORDER BY updated_at DESC').bind(a.id).all();return r.results.map(r=>{const p=visible(r);return {id:p.id,name:p.name,source_id:p.source_id,source_url:p.source_url,updated_at:p.updated_at,state:recordState(p),card_count:p.cards.length,confirmed_count:p.cards.filter(confirmed).length,saved:p.saved}})}
export async function importPost(db,a,action,body,config={roles:{}}){
 const roleIdentity=value=>standardId(config,value);
 if(action==='catalog-diff'){
  if(a.role!=='owner')throw Object.assign(Error('仅管理员可检查公共来源'),{status:403});
  const {id}=collectionURL(body.url);
  const directory=(await db.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset).map(catalogAsset);
  if(!directory.some(x=>Object.values(x.catalog_refs||{}).some(c=>c.collection_id===id)))throw Error('来源未收录');
  const rows=await readPublicJSON('cards');
  if(!Array.isArray(rows)||!rows.some(c=>c.collection_id===id))throw Error('未收到有效来源资料');
  return sourceDiff(id,rows,directory);
 }
 if(action==='open-public')return openPublic(db,a,body.asset_id);
 if(action==='start'){const source=collectionURL(body.url),id=await stable(a.id+':shii:'+source.id),p={source_id:source.id,source_url:source.url,pool_id:await stable(id+':pool'),category:'小卡',name:'',month:'',phase:'meta',cards:[],changes:[],source_count:null};const inserted=await db.prepare('INSERT OR IGNORE INTO link_imports(id,owner_id,source_id,payload,updated_at) VALUES(?,?,?,?,?)').bind(id,a.id,source.id,JSON.stringify(p),now()).run();return {...visible(await owned(db,a,id)),reused:inserted.meta.changes===0}}
 const row=await owned(db,a,body.id),p=normalizeReview(JSON.parse(row.payload));
 if(action==='commit'&&body.request_key){if(!validId(body.request_key))throw Error('保存请求编号无效');if(p.commit_receipts?.some(r=>r.request_key===body.request_key))return visible(row)}
 if(action==='edit'&&body.request_key&&(p.edit_receipts||[]).includes(body.request_key))return visible(row);
 if(body.revision!==row.revision)throw Object.assign(Error('草稿版本已变化，请重新读取后核对；填写内容仍保留'),{status:409});
 if(action==='read'){
  const assets=(await db.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset);
  if(p.phase==='meta'){const meta=await readPublicJSON('meta'),c=meta.collections.find(c=>c.id===p.source_id&&!c.is_hidden);if(!c)throw Error('来源系列不存在或非公开系列');p.source_collection=c;p.artists=meta.artists;p.name||=c.name;p.month||=/^20\d\d-\d\d-\d\d$/.test(c.release_date||'')?c.release_date.slice(0,7):'';p.date_basis='源站 release_date 字段（活动日期线索，非确认发售日期）';p.phase='cards'}
  else if(p.phase==='cards'){const all=await readPublicJSON('cards'),fresh=parseCards(p.source_collection,all,p.artists,assets.map(x=>displayAsset(x,config)));for(const c of fresh){c.id=await stable(p.pool_id+':'+c.source_id);c.group_id=await stable(p.pool_id+':group:'+roleIdentity(c.group));const raw=all.find(x=>x.id===c.source_id);try{c.source_image=imageURL(raw?.image_url)}catch(e){c.image_error=e.message}}const merged=mergeSource(p.cards,fresh);p.cards=merged.cards;p.changes=merged.changes;p.source_count=fresh.length;p.fetched_at=now();p.phase='image-index';delete p.artists}
  else if(p.phase==='image-index'){const index=await readPublicJSON('card-images'),map=new Map(index.map(i=>[i.id,i.image_url]));for(const c of p.cards){try{const url=imageURL(map.get(c.source_id)||c.latest_source?.source_image||c.source_image);if(!c.source_image)c.source_image=url;else if(url!==c.source_image)c.suggested_image=url}catch(e){c.image_error=e.message}if(!c.source_image)c.image_status='missing'}p.phase='images'}
  else throw Error('资料读取完成，请下载图片或保存');return save(db,row,p);
 }
 if(action==='refresh'){if(p.fetched_at&&Date.now()-Date.parse(p.fetched_at)<300000)throw Error('资料刚刚读取，5分钟后再检查来源更新；当前草稿仍可继续保存');p.phase='meta';return save(db,row,p)}
 if(action==='images'){
  const selected=p.cards.filter(c=>!c.image&&c.source_image&&(body.retry||c.image_status!=='failed')).slice(0,3);
  for(const c of selected){try{const url=imageURL(c.source_image),mid=await stable(a.id+':'+p.pool_id+':'+c.source_id+':'+url),key=a.id+'/private/'+mid;
    const ref=await db.prepare('SELECT id FROM private_media WHERE id=? AND owner_id=? AND pool_id=?').bind(mid,a.id,p.pool_id).first();if(!ref){const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('图片HTTP '+r.status);const type=r.headers.get('content-type')?.split(';')[0];if(!['image/jpeg','image/png','image/webp'].includes(type))throw Error('图片类型不受支持');const reader=r.body.getReader(),chunks=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2250000){await reader.cancel();throw Error('原图超过2.25MB')}chunks.push(value)}const bytes=new Uint8Array(size);let off=0;for(const b of chunks){bytes.set(b,off);off+=b.length}const existing=await imageStore(db).get(key);if(!existing)await imageStore(db).put(key,bytes,{httpMetadata:{contentType:type}});await db.prepare('INSERT OR IGNORE INTO private_media(id,owner_id,pool_id,media_key,request_key,created_at) VALUES(?,?,?,?,?,?)').bind(mid,a.id,p.pool_id,key,mid,now()).run()}c.image='/api/private-media/'+mid;c.image_status='ready';delete c.image_error;
   }catch(e){c.image_status='failed';c.image_error=e.message}}
  if(!p.cards.some(c=>!c.image&&c.source_image&&c.image_status!=='failed'))p.phase='review';return save(db,row,p);
 }
 if(action==='reconcile'){if(p.saved?.scope!=='private')throw Error('仅私人卡池支持重新载入校对');const current=await db.prepare('SELECT * FROM private_pools WHERE id=? AND owner_id=?').bind(p.saved.id,a.id).first();if(!current?.published_payload)throw Error('原私人卡池不存在');const pool=JSON.parse(current.published_payload);for(const c of p.cards){const old=pool.cards.find(x=>x.id===(c.target_variant||c.id));if(old){c.group=old.group;c.member=old.member;c.version=old.version;invalidate(c);}}p.saved.pool_revision=current.revision;return save(db,row,p)}
 if(action==='reconcile-public'){
  if(a.role!=='owner'||p.saved?.scope!=='public')throw Object.assign(Error('仅管理员可编辑公共卡池'),{status:403});
  const all=(await db.prepare('SELECT * FROM shared_assets').all()).results;const anchor=all.find(r=>r.active&&p.public_base?.some(b=>b.id===r.id));const info=anchor?JSON.parse(anchor.payload):null;const rows=all.filter(r=>p.public_base?.some(b=>b.id===r.id)||(r.active&&info&&JSON.parse(r.payload).category===info.category&&JSON.parse(r.payload).series===info.series));if(!rows.length)throw Error('原公共目录不存在');
  const latest=catalogView(p,rows);await attachPublicBaseline(latest,rows);latest.published_snapshot=editable(latest);return save(db,row,latest);
 }
 if(action==='edit'){
  const beforeEdit=editable(p);
  if(p.saved?.scope==='private'&&!p.published_snapshot){const r=await db.prepare('SELECT * FROM private_pools WHERE id=? AND owner_id=?').bind(p.saved.id,a.id).first();if(r?.published_payload){const current=JSON.parse(r.published_payload),snapshot=structuredClone(p);for(const c of snapshot.cards){const actual=current.cards.find(v=>v.id===(c.target_variant||c.id));if(actual)for(const k of ['group','member','version','image'])c[k]=actual[k];}snapshot.name=current.name;snapshot.category=current.category;snapshot.month=current.month;p.published_snapshot=editable(snapshot);}}

  if(p.saved?.scope==='public'&&!p.public_base){const all=(await db.prepare('SELECT * FROM shared_assets').all()).results;const rows=all.filter(r=>JSON.parse(r.payload).source?.id===p.source_id);if(!rows.length)throw Error('请从卡池中心的编辑卡池入口载入最新目录');await attachPublicBaseline(p,rows);p.published_snapshot=editable(catalogView(p,rows));}

  for(const k of ['category','name','month'])if(typeof body[k]==='string')p[k]=body[k].trim().slice(0,150);
  if(body.target!==undefined){if(p.saved&&JSON.stringify(body.target||null)!==JSON.stringify(p.target||null))throw Error('已保存的来源关联不能直接更换');p.target=body.target||null}
  if(!Array.isArray(body.cards)||body.cards.length!==p.cards.length)throw Error('校对卡面数量不一致');
  const ids=new Set();for(const patch of body.cards){const c=p.cards.find(c=>c.id===patch.id);if(!c||ids.has(c.id))throw Error('校对卡面编号无效或重复');ids.add(c.id);const previous=fingerprint(c);for(const k of ['group','member','version'])if(typeof patch[k]==='string')c[k]=patch[k].trim().slice(0,k==='member'?80:60);
   if(typeof patch.image==='string'&&patch.image!==c.image){if(patch.image){const ref=await db.prepare('SELECT id FROM private_media WHERE id=? AND owner_id=? AND pool_id=?').bind(patch.image.slice(19),a.id,p.pool_id).first();if(!patch.image.startsWith('/api/private-media/')||!ref)throw Error('图片必须来自本人当前草稿上传')}c.image=patch.image;c.replace_image=true;}
   if(!p.saved)c.target_variant=typeof patch.target_variant==='string'?patch.target_variant:'';
   c.accept_source_image=patch.accept_source_image===true;
   c.confirmed=patch.confirmed===true&&(patch.confirmation===fingerprint(c)||(previous===fingerprint(c)&&confirmed(c)));c.confirmation=c.confirmed?fingerprint(c):undefined;
   if(c.accept_source_image&&c.suggested_image){c.source_image=imageURL(c.suggested_image);c.image='';c.image_status='pending';c.replace_image=true;delete c.suggested_image;delete c.accept_source_image;invalidate(c);p.phase='images';}
   c.group_id=await stable(p.pool_id+':group:'+roleIdentity(c.group));
  }
  const delta=changes(beforeEdit,p),confirmations=p.cards.filter(c=>confirmed(c)!==confirmed(beforeEdit.cards.find(x=>x.id===c.id)||{})).map(c=>({id:c.id,confirmed:confirmed(c)}));if(delta.cards.length||delta.fields.length||confirmations.length){p.review_history||=[];p.review_history.push({at:now(),kind:'人工校对',diff:delta,confirmations});}
  p.last_edit_key=body.request_key||null;p.edit_receipts=[...(p.edit_receipts||[]),...(body.request_key?[body.request_key]:[])].slice(-100);p.draft_saved_at=now();
  return save(db,row,p);
 }
 if(action==='commit'){
  const scope=body.scope;if(!['private','public'].includes(scope))throw Error('请选择保存范围');if(scope==='public'&&a.role!=='owner')throw Object.assign(Error('仅管理员可确认发布公共卡池'),{status:403});
  if(p.target&&p.target.scope!==scope)throw Error('保存范围必须与关联卡池一致');if(p.saved&&p.saved.scope!==scope)throw Error('该来源已有保存范围，请继续更新原卡池');
  if(p.phase!=='review'||!p.source_count)throw Error('请完成资料读取和图片检查；部分结果可先保留草稿');
  const required=p.saved&&p.published_snapshot?new Set(changes(p.published_snapshot,p).cards.map(c=>c.id)):null;
  const issues=reviewIssues(p).filter(i=>i.field!=='confirmed'||!required||required.has(i.id));if(issues.length)throw Object.assign(Error('卡池未更新，请确认或修改以下卡面；填写已保留'),{issues});
  const groupNames=new Map();for(const c of p.cards)if(!groupNames.has(c.group_id))groupNames.set(c.group_id,c.group);
  const pool=validatePrivatePool({id:p.pool_id,category:p.category,name:p.name,month:p.month,originals:[],cards:p.cards.map(c=>({...c,group:groupNames.get(c.group_id),image:scope==='public'?'':c.image}))},null,true);if(scope==='public')for(const c of pool.cards)c.image=p.cards.find(x=>x.id===c.id).image;
  const statements=[];let result;
  if(scope==='private'){
   const destination=p.saved?.id||(p.target?.scope==='private'?p.target.id:pool.id);
   const old=await db.prepare('SELECT * FROM private_pools WHERE id=? AND owner_id=?').bind(destination,a.id).first();if(destination!==pool.id&&!old?.published_payload)throw Error('所选私人卡池不存在或不属于本人');
   if(p.saved?.pool_revision&&old?.revision!==p.saved.pool_revision)throw Error('私人卡池已在其他页面更新，请核对后再关联更新，导入草稿保留');
   let prepared=pool;
   if(old?.published_payload){const previous=JSON.parse(old.published_payload);prepared=privateMerge(previous,pool.cards.map(c=>{const source=p.cards.find(x=>x.id===c.id);return {...c,target_variant:source.target_variant||'',replace_image:source.replace_image===true}}));}
   prepared.id=destination;if(!p.target){prepared.category=pool.category;prepared.name=pool.name;prepared.month=pool.month;}
   // Media has its own owner/pool binding; linking creates an owner-scoped reference, never makes it public.
   if(destination!==p.pool_id)for(const card of prepared.cards){if(!card.image)continue;const ref=await db.prepare('SELECT * FROM private_media WHERE id=? AND owner_id=?').bind(card.image.slice(19),a.id).first();if(!ref)throw Error('图片归属无效');if(ref.pool_id!==destination){const mid=await stable(destination+':'+ref.id);statements.push(db.prepare('INSERT OR IGNORE INTO private_media(id,owner_id,pool_id,media_key,request_key,created_at) VALUES(?,?,?,?,?,?)').bind(mid,a.id,destination,ref.media_key,mid,now()));card.image='/api/private-media/'+mid}}
   prepared=validatePrivatePool(prepared,old?.published_payload?JSON.parse(old.published_payload):null,true,true);
   const other=(await db.prepare('SELECT id,published_payload FROM private_pools WHERE owner_id=? AND id<>? AND published_payload IS NOT NULL').bind(a.id,destination).all()).results.find(r=>{const x=JSON.parse(r.published_payload);return x.category===prepared.category&&normalized(x.name)===normalized(prepared.name)});if(other)throw Error('我的卡池已有同名系列，请关联已有目录，不能重复创建');
   const payload=JSON.stringify(prepared);
   if(old)statements.unshift(db.prepare('INSERT INTO link_import_guard(id) SELECT CASE WHEN EXISTS(SELECT 1 FROM private_pools WHERE id=? AND owner_id=? AND revision=?) THEN ? ELSE NULL END').bind(destination,a.id,old.revision,crypto.randomUUID()));
   statements.push(db.prepare('INSERT INTO private_pools(id,owner_id,payload,published_payload,revision,request_key,updated_at) VALUES(?,?,?,?,1,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,published_payload=excluded.published_payload,revision=private_pools.revision+1,request_key=excluded.request_key,updated_at=excluded.updated_at').bind(destination,a.id,payload,payload,row.id+':'+row.revision,now()));result={scope,id:destination,pool_revision:(old?.revision||0)+1,url:'/pools?private='+destination};
  }else if(p.public_base){
   const plan=await planPublicUpdate(db,a,p);
   statements.push(db.prepare("INSERT INTO link_import_guard(id) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM shared_assets WHERE active=1 AND json_extract(payload,'$.category')=? AND json_extract(payload,'$.series')=? AND id NOT IN (SELECT value FROM json_each(?))) THEN ? ELSE NULL END").bind(p.category,p.name,JSON.stringify(p.public_base.map(b=>b.id)),crypto.randomUUID()));
   for(let i=0;i<plan.guards.length;i+=20){const part=plan.guards.slice(i,i+20);statements.push(db.prepare('INSERT INTO link_import_guard(id) SELECT CASE WHEN '+part.map(()=> 'EXISTS(SELECT 1 FROM shared_assets WHERE id=? AND payload=? AND active=?)').join(' AND ')+' THEN ? ELSE NULL END').bind(...part.flat(),crypto.randomUUID()))}
   if(!plan.unchanged)for(let i=0;i<plan.rows.length;i+=20){const part=plan.rows.slice(i,i+20);statements.push(db.prepare('INSERT INTO shared_assets(id,payload,active,created_at) VALUES '+part.map(()=>'(?,?,?,?)').join(',')+' ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,active=excluded.active').bind(...part.flatMap(r=>[r.id,r.payload,r.active,Date.now()])))}
   await attachPublicBaseline(p,plan.rows);result={scope,url:'/pools?public='+plan.rows.find(r=>r.active).id,changed_cards:plan.changes.cards.length,changed_fields:plan.changes.fields,diff:plan.changes,unchanged:!!plan.unchanged};
  }else{
   const current=(await db.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results;
   if(current.some(r=>Object.values(catalogAsset(publicAsset(r)).catalog_refs||{}).some(ref=>ref.collection_id===p.source_id)))throw Error('此来源已收录，请从原卡池查看差异，不能重复发布');
   const publication=await db.prepare('SELECT * FROM link_publications WHERE source_id=?').bind(p.source_id).first();if(publication&&publication.import_id!==row.id)throw Error('该来源已发布，请使用原发布账号的导入记录更新');
   statements.push(db.prepare('INSERT INTO link_import_guard(id) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM link_publications WHERE source_id=? AND import_id<>?) THEN ? ELSE NULL END').bind(p.source_id,row.id,crypto.randomUUID()));
   const existing=(await db.prepare('SELECT * FROM shared_assets').all()).results;
   const same=existing.filter(r=>{const q=JSON.parse(r.payload);return q.category===pool.category&&q.series===pool.name});if(same.length&&!publication&&!p.target)throw Error('公共目录已有同名系列，需先关联原卡池及卡面，不能重复发布');
   const mediaRows=(await db.prepare('SELECT id,media_key FROM private_media WHERE owner_id=? AND pool_id=?').bind(a.id,p.pool_id).all()).results,mediaMap=new Map(mediaRows.map(x=>[x.id,x.media_key])),upserts=[],guards=[];
   if(!publication&&!p.target)statements.push(db.prepare("INSERT INTO link_import_guard(id) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM shared_assets WHERE json_extract(payload,'$.category')=? AND json_extract(payload,'$.series')=?) THEN ? ELSE NULL END").bind(pool.category,pool.name,crypto.randomUUID()));
   const groupIds=[...new Set(pool.cards.map(c=>c.group_id))],mapping={},prior=publication?JSON.parse(publication.payload):{};const target=p.target?.scope==='public'?existing.filter(r=>JSON.stringify([JSON.parse(r.payload).category,JSON.parse(r.payload).series])===p.target.id):[];if(p.target&&p.target.scope!=='public')throw Error('关联目标不是公共卡池');if(p.target&&!target.length)throw Error('关联公共卡池不存在');const used=new Set();
   for(const gid of groupIds){const cs=pool.cards.filter(c=>c.group_id===gid),labels=cs.map(c=>c.member+' · '+c.version),matching=target.filter(r=>roleIdentity(JSON.parse(r.payload).ip)===roleIdentity(cs[0].group)),id=prior[gid]||(matching.length===1?matching[0].id:await stable('shii:'+p.source_id+':'+gid)),imgs={};if(matching.length>1)throw Error('目标组合不唯一，请先核对目录');if(used.has(id))throw Error('多个组合匹配到同一目录，请统一组合名称');used.add(id);for(let i=0;i<cs.length;i++){const c=cs[i];if(c.image){const mediaKey=mediaMap.get(c.image.slice(19));if(!mediaKey)throw Error('图片不属于本导入');imgs[labels[i]]='/api/media/'+mediaKey}}
    const targetInfo=target[0]?JSON.parse(target[0].payload):null;const incoming={category:targetInfo?.category||pool.category,series:targetInfo?.series||pool.name,series_month:pool.month,ip:cs[0].group,members:JSON.stringify(labels),member_images:JSON.stringify(imgs),image:'',identity:{pool_id:target[0]?poolIdentity(target[0].id,targetInfo).pool_id:'source-shii-'+p.source_id,cp_id:'cp-'+roleIdentity(cs[0].group),variants:Object.fromEntries(cs.map((c,i)=>[labels[i],'source-shii-'+p.source_id+'-'+c.id]))},source:{url:p.source_url,id:p.source_id,date_basis:p.date_basis,at:now(),cards:cs.map(c=>({id:c.id,source_id:p.cards.find(x=>x.id===c.id).source_id}))}};
    const old=existing.find(r=>r.id===id);if(!old&&cs.some(c=>p.cards.find(x=>x.id===c.id).target_variant))throw Error('所选原卡面与组合不符，请核对组合归属');let payload=incoming;if(old){const prev=JSON.parse(old.payload);payload=mergePublicGroup({id:old.id,payload:prev},{cards:cs.map((c,i)=>({label:labels[i],variant_id:incoming.identity.variants[labels[i]],target_variant:p.cards.find(x=>x.id===c.id).target_variant,replace_image:p.cards.find(x=>x.id===c.id).replace_image===true,image:imgs[labels[i]]}))});payload.source=incoming.source;if(!p.target){payload.category=pool.category;payload.series=pool.name;payload.series_month=pool.month;payload.ip=cs[0].group;}guards.push([id,old.payload])}mapping[gid]=id;upserts.push([id,JSON.stringify(payload),Date.now()])}
   for(let i=0;i<guards.length;i+=20){const part=guards.slice(i,i+20);statements.push(db.prepare('INSERT INTO link_import_guard(id) SELECT CASE WHEN '+part.map(()=> 'EXISTS(SELECT 1 FROM shared_assets WHERE id=? AND payload=?)').join(' AND ')+' THEN ? ELSE NULL END').bind(...part.flat(),crypto.randomUUID()))}
   for(let i=0;i<upserts.length;i+=20){const part=upserts.slice(i,i+20);statements.push(db.prepare('INSERT INTO shared_assets(id,payload,active,created_at) VALUES '+part.map(()=>'(?,?,1,?)').join(',')+' ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,active=1').bind(...part.flat()))}
   statements.push(db.prepare('INSERT INTO link_publications(source_id,import_id,owner_id,payload,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(source_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at').bind(p.source_id,row.id,a.id,JSON.stringify(mapping),now()));await attachPublicBaseline(p,upserts.map(([id,payload])=>({id,payload,active:1})));const actual=JSON.parse(upserts[0][1]);p.category=actual.category;p.name=actual.series;p.month=actual.series_month||'';result={scope,url:'/pools?public='+upserts[0][0],changed_cards:p.cards.length};
  }
  p.published_snapshot=editable(p);
  p.saved={...result,at:now(),request_key:body.request_key||row.id+':'+row.revision};p.commit_receipts||=[];p.commit_receipts.push({...p.saved});for(const c of p.cards)delete c.replace_image;
  // Compare-and-swap guard is first, and a failing guard aborts the entire D1 transaction.
  statements.unshift(db.prepare("INSERT INTO link_import_guard(id) SELECT CASE WHEN EXISTS(SELECT 1 FROM link_imports WHERE id=? AND owner_id=? AND revision=?) THEN ? ELSE NULL END").bind(row.id,a.id,row.revision,crypto.randomUUID()));
  statements.push(db.prepare('UPDATE link_imports SET payload=?,revision=revision+1,updated_at=? WHERE id=? AND owner_id=? AND revision=?').bind(JSON.stringify(p),now(),row.id,a.id,row.revision));statements.push(db.prepare('DELETE FROM link_import_guard'));await db.batch(statements);return {id:row.id,revision:row.revision+1,...p};
 }
 throw Error('未知导入操作');
}
