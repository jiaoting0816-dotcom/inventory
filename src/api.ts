import {catalogAsset,directoryMedia} from './catalog-directory.mjs';
import {roleConfig,rolesRequest,displayAsset,standardId,roleOptions,canonicalInput} from './standard-roles.mjs';
import {imageCorrectionsFor} from './catalog-images.mjs';
import {shareGet,sharePost} from './inventory-shares.mjs';
import {importGet,importPost} from './link-import.mjs';
import {previewBatchDeletion,previewBatchDeletions} from './batch-deletion.mjs';
import {validId,validatePrivatePool,ownerPrivateAssets} from './private-pools.mjs';
import {modelFailure} from './text-model.mjs';
import {intakeScope} from '../public/intake-selection.mjs';
import {structuredPurchase,narrow,reviewedPurchase} from './purchase-text.mjs';
import {organizeText} from './text-model.mjs';
import {previewBatchCorrection} from './batch-correction.mjs';
import {inventorySummaries,catalogForViewer} from './inventory-summary.mjs';
import {receiptFor} from './intake-records.mjs';
import {sameRole,roleIdentity} from './pool-identity.mjs';
import {financePreview,salesPreview,financeGroups} from './bulk-finance.mjs';
import {validateCardPackage,applyCardGroup,previewCardPackage} from './card-package.mjs';
import {sharedRecord,publicAsset,assetImage,applyAsset,replaceSharedImages,validateSharedImport} from './library.mjs';
import {imageStore} from './images.mjs';
import {validateBackup} from './backup.mjs';
import { env } from 'cloudflare:workers';


import { mutate,previewBulkSale,previewSummarySale } from './inventory.mjs';
import {purchaseHistory,planPurchase,purchaseResult} from './purchases.mjs';
import {giftPlan} from './gift-expense.mjs';
import {countCards} from './card-count.mjs';
import {editResult,planOrderEdit} from './order-edit.mjs';
import {saleSources} from './summary-sale.mjs';
import {isOwnerSetup,random,hash,passwordHash,same,credentials,emptyState,ownsImage,accountInfo,rateLimit,sessionAccount,newSession} from './accounts.mjs';

const json=(x:any,status=200,headers:any={})=>Response.json(x,{status,headers:{'Cache-Control':'no-store',...headers}});
const db=()=> (env as any).DB;
const clearCookie='merch_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
export async function GET(req:Request){try{let path=new URL(req.url).pathname.slice(5),a=await sessionAccount(db(),req);
 if(path==='auth/status'){let owner=await db().prepare("SELECT value FROM settings WHERE key='owner'").first();return json({account:a?accountInfo(a):null,canSetup:!owner,ownerReady:!!owner})}
 if(!a)return json({error:'请登录后使用'},401);
 if(path.startsWith('inventory-share/')){
  const result=await shareGet(db(),a,path.slice(16),new URL(req.url));
  return result instanceof Response?result:json(result);
 }
 if(path==='role-options'||path==='standard-roles'){
  if(path==='standard-roles'&&a.role!=='owner')return json({error:'仅管理员可维护标准名称'},403);
  if(path==='role-options')return json(roleOptions([],(await roleConfig(db())).config).roles);
  const assets=(await db().prepare('SELECT * FROM shared_assets WHERE active=1 ORDER BY id').all()).results.map(publicAsset);
  return json(await rolesRequest(db(),a,assets,null))
 }
 if(path==='account')return json(accountInfo(a));
 if(path==='link-import')return json(await importGet(db(),a,new URL(req.url).searchParams.get('id')));
 if(path==='text-intake/config')return json({configured:!!(env as any).DEEPSEEK_API_KEY,enabled:(env as any).TEXT_MODEL_ENABLED==='true',daily_usd:1,monthly_usd:5});
 if(path==='text-intake/status'){const key=new URL(req.url).searchParams.get('key')||'';const row=await db().prepare('SELECT status,result FROM text_model_requests WHERE account_id=? AND request_key=?').bind(a.id,key).first();return json(modelFailure(row)||(row?.status==='complete'?{draft:JSON.parse(row.result)}:{pending:!!row,missing:!row}))}
 if(path==='accounts'){if(a.role!=='owner')return json({error:'仅管理员可操作'},403);let rows=await db().prepare('SELECT id,username,display_name,role,status,created_at,last_seen FROM accounts ORDER BY created_at').all();let inv=await db().prepare('SELECT hash,label,created_at,expires,used_by,revoked FROM invites ORDER BY created_at DESC').all();return json({accounts:rows.results.map(accountInfo),invites:inv.results})}
 let state=JSON.parse(a.payload);
 if(path==='purchases')return json({account:a.id,revision:a.revision,entries:purchaseHistory(state)});
 if(path==='purchase/status'){const key=new URL(req.url).searchParams.get('key');return json({account:a.id,change:purchaseResult(state,key)||null})}
 if(path==='intake/history')return json(state.intake_receipts||[]);
 if(path==='intake/status'){const key=new URL(req.url).searchParams.get('key')||'';return json({saved:!!state.intake_requests?.includes(key),receipt:receiptFor(state,key)})}
 if(path==='private-pools'){const rows=await db().prepare('SELECT * FROM private_pools WHERE owner_id=? ORDER BY updated_at DESC').bind(a.id).all();return json(rows.results.map(r=>({id:r.id,draft:JSON.parse(r.payload),published:!!r.published_payload,published_card_ids:r.published_payload?JSON.parse(r.published_payload).cards.map(c=>c.id):[],revision:r.revision,updated_at:r.updated_at})))}
 if(path==='catalog'){const rows=await db().prepare('SELECT * FROM shared_assets WHERE active=1 ORDER BY created_at,id').all();const {config}=await roleConfig(db());return json(catalogForViewer(state,[...rows.results.map(publicAsset).map(catalogAsset).map(x=>displayAsset(x,config)),...await ownerPrivateAssets(db(),a.id)]))}
 if(path.startsWith('private-media/')){const id=path.slice(14),ref=await db().prepare('SELECT media_key FROM private_media WHERE id=? AND owner_id=?').bind(id,a.id).first();if(!ref)return json({error:'未找到图片'},404);const obj=await imageStore(db()).get(ref.media_key);if(!obj)return json({error:'未找到图片'},404);return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata.contentType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
 if(path==='library'){let rows=await db().prepare('SELECT * FROM shared_assets WHERE active=1 ORDER BY created_at,id').all();return json(rows.results.map(publicAsset))}
 if(path.startsWith('library-media/')){let [,id,part]=path.split('/'),row=await db().prepare('SELECT * FROM shared_assets WHERE id=?').bind(id).first();if(!row||(!row.active&&!ownsImage(state,'/api/'+path)))return json({error:'未找到图片'},404);let source=assetImage(row,part);if(!source)return json({error:'未找到图片'},404);let obj=source.startsWith('/api/media/')?await imageStore(db()).get(source.slice(11)):null;if(!obj&&source.startsWith('https://'))obj=await directoryMedia(source);if(!obj&&source.startsWith('data:image/')){let[h,b]=source.split(',');obj={body:Uint8Array.from(atob(b),c=>c.charCodeAt(0)),httpMetadata:{contentType:h.slice(5).split(';')[0]}}}if(!obj)return json({error:'未找到图片'},404);return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata.contentType,'Cache-Control':'private, max-age=300'}})}

 if(path.startsWith('media/')){if(!ownsImage(state,'/api/'+path))return json({error:'未找到图片'},404);let obj=await imageStore(db()).get(path.slice(6));if(!obj)return json({error:'未找到图片'},404);return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'image/jpeg','Cache-Control':'no-store'}})}
 if(path==='state'){const assets=(await db().prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset);const {config}=await roleConfig(db());const directory=[...assets,...await ownerPrivateAssets(db(),a.id)];return json({...state,order_revision:a.revision,order_account:a.id,finance_groups:financeGroups(state,directory),inventory_summaries:inventorySummaries(state,directory.map(x=>displayAsset(x,config)),await imageCorrectionsFor(db(),a.id))})}if(path==='backup')return json(state);return json({error:'未找到'},404)
 }catch(e:any){return json({error:e.status===404?'未找到记录':'读取失败，请稍后重试'},e.status===404?404:500)}}
export async function POST(req:Request){
 const path=new URL(req.url).pathname.slice(5);
 if(!path.startsWith('order-edit/'))return dispatch(req);
 const supplied=req.headers.get('x-request-id')||'';
 const trace=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(supplied)?supplied:crypto.randomUUID();
 const timing=Date.now();
 const stage=(step:string)=>console.info(JSON.stringify({trace,step,path:path==='order-edit/save'?'save':'preview',elapsed:Date.now()-timing}));
 stage('start');
 try{
  const result=await dispatch(req,stage);
  result.headers.set('X-Request-Id',trace);
  stage('response-'+result.status);
  return result;
 }catch{
  stage('unhandled');return json({trace,error:'服务暂时无法完成核对'},503);
 }
}
async function dispatch(req:Request,stage=(_step:string)=>{}){let url=new URL(req.url),path=url.pathname.slice(5);if(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return json({error:'不允许跨站请求'},403);if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'需要JSON'},415);
 try{let raw=await req.text();if(raw.length>12000000)throw Error('请求过大');let body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error('无效请求');let d=db();
 if(path==='auth/logout'){let token=req.headers.get('cookie')?.match(/merch_session=([a-f0-9]{64})/)?.[1];if(token)await d.prepare('DELETE FROM sessions WHERE hash=?').bind(await hash(token)).run();return json({ok:true},200,{'Set-Cookie':clearCookie})}
 if(['auth/login','auth/register','auth/setup'].includes(path)){
 let {username,password}=credentials(body);await rateLimit(d,req,username);
 if(path==='auth/login'){let a=await d.prepare('SELECT * FROM accounts WHERE username=?').bind(username).first();let actual=await passwordHash(password,a?.salt||'dummy-salt-for-constant-work');if(!a||!same(actual,a.password_hash)||a.status!=='active')throw Error('用户名、密码不正确，或账号已停用');await d.prepare('UPDATE accounts SET last_seen=? WHERE id=?').bind(Date.now(),a.id).run();return json({ok:true},200,{'Set-Cookie':await newSession(d,a.id)})}
 let setup=path==='auth/setup';if(setup&&!await isOwnerSetup(body.setupToken,(env as any).ADMIN_SETUP_HASH))return json({error:'管理员初始化密钥不正确'},403);
 let salt=random(),ph=await passwordHash(password,salt),id=crypto.randomUUID(),now=Date.now(),name=String(body.displayName||username).trim().slice(0,60)||username;
 let state=emptyState();
 // New account screen defaults. Existing settings and export choices stay independent.
 Object.assign(state.preferences,{display:{
  scope:'all',category:true,series:true,net:true,cost:false,average:false,profit:false,gift:false,after:false,
  sections:{home:['qty','available','held','sold','net','profit','gift','after'],cat:['qty','profit'],
   series:['groups','qty','available','profit'],more:['held','sold','net','gift','after'],
   detail:['qty','available','held'],batch:['date','src','counts'],order:['paid','ship','fee','net','profit','gift','after'],
   preview:['net','profit','gift','after'],warehouse:['gift']}
 }});
 let params=[id,username,name,ph,salt,setup?'owner':'member','active',now,now,0,JSON.stringify(state)],insert='INSERT INTO accounts(id,username,display_name,password_hash,salt,role,status,created_at,last_seen,revision,payload) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ';
 let results;if(setup){results=await d.batch([d.prepare(insert+"NOT EXISTS(SELECT 1 FROM settings WHERE key='owner')").bind(...params),d.prepare("INSERT OR IGNORE INTO settings(key,value) SELECT 'owner',id FROM accounts WHERE id=?").bind(id)])}
 else{let code=String(body.invite||'').trim();if(!/^[a-f0-9]{64}$/.test(code))throw Error('邀请码无效');let ih=await hash(code);results=await d.batch([d.prepare(insert+'EXISTS(SELECT 1 FROM invites WHERE hash=? AND used_by IS NULL AND revoked=0 AND expires>?)').bind(...params,ih,now),d.prepare('UPDATE invites SET used_by=? WHERE hash=? AND used_by IS NULL AND EXISTS(SELECT 1 FROM accounts WHERE id=?)').bind(id,ih,id)])}
 if(!results[0].meta.changes)throw Error(setup?'管理员已设置，请登录':'邀请码无效、已使用或已过期');return json({ok:true},200,{'Set-Cookie':await newSession(d,id)})}
 let a=await sessionAccount(d,req);if(!a)return json({error:'请登录后使用'},401);
 if(path==='account/profile'){let name=String(body.displayName||'').trim();if(!name||name.length>60)throw Error('昵称须为1–60个字符');await d.prepare('UPDATE accounts SET display_name=? WHERE id=?').bind(name,a.id).run();return json({ok:true})}
 if(path==='account/password'){await rateLimit(d,req,a.username);if(typeof body.currentPassword!=='string'||body.currentPassword.length>128||!same(await passwordHash(body.currentPassword,a.salt),a.password_hash))throw Error('当前密码不正确');let {password}=credentials({username:a.username,password:body.password}),salt=random(),ph=await passwordHash(password,salt);await d.batch([d.prepare('UPDATE accounts SET password_hash=?,salt=? WHERE id=?').bind(ph,salt,a.id),d.prepare('DELETE FROM sessions WHERE account_id=?').bind(a.id)]);return json({ok:true},200,{'Set-Cookie':await newSession(d,a.id)})}
 if(path.startsWith('accounts/')){if(a.role!=='owner')return json({error:'仅管理员可操作'},403);
 if(path==='accounts/invite'){let code=random();await d.prepare('INSERT INTO invites(hash,label,created_at,expires,revoked) VALUES(?,?,?,?,0)').bind(await hash(code),String(body.label||'测试邀请').slice(0,60),Date.now(),Date.now()+604800000).run();return json({code,expires:Date.now()+604800000})}
 if(path==='accounts/revoke'){await d.prepare('UPDATE invites SET revoked=1 WHERE hash=? AND used_by IS NULL').bind(String(body.hash)).run();return json({ok:true})}
 if(path==='accounts/status'){let target=await d.prepare('SELECT role FROM accounts WHERE id=?').bind(String(body.id)).first();if(!target||target.role==='owner'||!['active','disabled'].includes(body.status))throw Error('不能更改该账号');await d.batch([d.prepare('UPDATE accounts SET status=? WHERE id=?').bind(body.status,body.id),d.prepare('DELETE FROM sessions WHERE account_id=?').bind(body.id)]);return json({ok:true})}
 return json({error:'未知操作'},404)}

 if(body.expected_account_id&&body.expected_account_id!==a.id)return json({error:'登录账号已变化，请刷新后重试'},409);
 if(path==='standard-roles'){
  if(a.role!=='owner')return json({error:'仅管理员可维护标准名称'},403)
  const roles=(await d.prepare('SELECT * FROM shared_assets WHERE active=1 ORDER BY id').all()).results.map(publicAsset)
  return json(await rolesRequest(d,a,roles,body))
 }
 if(path.startsWith('inventory-share/'))return json(await sharePost(d,a,path.slice(16),body));
 if(path.startsWith('link-import/'))return json(await importPost(d,a,path.slice(12),body,(await roleConfig(d)).config));
 if(path==='private-pools/upload'){
 if(!validId(body.pool_id)||!validId(body.request_key))throw Error('上传编号无效');const previous=await d.prepare('SELECT id FROM private_media WHERE owner_id=? AND request_key=?').bind(a.id,body.request_key).first();if(previous)return json({url:'/api/private-media/'+previous.id});
 if(typeof body.data!=='string'||body.data.length>3000000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(body.data))throw Error('图片须为PNG、JPEG或WebP，原图最大2.25MB；请另存压缩副本后上传');
 const [header,b64]=body.data.split(','),bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),id=crypto.randomUUID(),key=a.id+'/private/'+id;
 await imageStore(d).put(key,bytes,{httpMetadata:{contentType:header.slice(5).split(';')[0]}});
 await d.prepare('INSERT OR IGNORE INTO private_media(id,owner_id,pool_id,media_key,request_key,created_at) VALUES(?,?,?,?,?,?)').bind(id,a.id,body.pool_id,key,body.request_key,new Date().toISOString()).run();const ref=await d.prepare('SELECT id FROM private_media WHERE owner_id=? AND request_key=?').bind(a.id,body.request_key).first();return json({url:'/api/private-media/'+ref.id});
 }
 if(path==='private-pools/save'){
 if(typeof body.publish!=='boolean'||!Number.isSafeInteger(body.revision)||body.revision<0)throw Error('保存模式或草稿版本无效');
 if(!validId(body.request_key))throw Error('保存编号无效');const id=body.pool?.id;if(!validId(id))throw Error('卡池编号无效');const old=await d.prepare('SELECT * FROM private_pools WHERE id=? AND owner_id=?').bind(id,a.id).first();if(old?.request_key===body.request_key)return json({ok:true,id,revision:old.revision,published:!!old.published_payload});
 const p=validatePrivatePool(body.pool,old?.published_payload?JSON.parse(old.published_payload):null,body.publish===true);
 const refs=[...new Set([...p.originals.map(o=>o.url),...p.cards.map(c=>c.image)].filter(Boolean))];for(const url of refs){const ref=await d.prepare('SELECT id FROM private_media WHERE id=? AND owner_id=? AND pool_id=?').bind(url.slice(19),a.id,id).first();if(!ref)throw Error('图片不属于当前账号及卡池，请重新上传')}
 if(body.publish){const others=(await d.prepare('SELECT id,published_payload FROM private_pools WHERE owner_id=? AND id<>? AND published_payload IS NOT NULL').bind(a.id,id).all()).results;if(others.some(r=>{const x=JSON.parse(r.published_payload);return x.category===p.category&&x.name===p.name}))throw Error('我的卡池中已有同名系列，请打开已有卡池追加卡面或入库')}
 const payload=JSON.stringify(p),published=body.publish?payload:old?.published_payload||null,now=new Date().toISOString();let result;
 if(old){if(body.revision!==old.revision)return json({error:'草稿已在其他窗口更新，请重新载入后继续；本机填写仍保留'},409);result=await d.prepare('UPDATE private_pools SET payload=?,published_payload=?,revision=revision+1,request_key=?,updated_at=? WHERE id=? AND owner_id=? AND revision=?').bind(payload,published,body.request_key,now,id,a.id,old.revision).run()}
 else result=await d.prepare('INSERT OR IGNORE INTO private_pools(id,owner_id,payload,published_payload,revision,request_key,updated_at) VALUES(?,?,?,?,1,?,?)').bind(id,a.id,payload,published,body.request_key,now).run();
 if(!result.meta.changes)return json({error:'保存结果待确认，请使用原请求重试或重新载入草稿'},409);return json({ok:true,id,revision:(old?.revision||0)+1,published:!!published});
 }
 if(path==='text-intake/organize'||path==='text-intake/preview'){
  if(body.expected_account_id!==a.id)return json({error:'账号已变化，请重新核对'},409);
  const all=(await d.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset);
  const assets=intakeScope([...all,...await ownerPrivateAssets(d,a.id)],body.pool_ids);
  if(!body.text?.trim()||body.text.length>12000)throw Error('请填写 1 至 12000 字的采购原文');
  if(path==='text-intake/organize'){
   const draft=structuredPurchase(body.text,assets);
   if(draft)return json({draft,local:true});
   if(body.local_only)return json({missing:true});
   if(assets.some(x=>x.private_pool_id))throw Error('私人卡池不发送给模型，请在当前清单手动选卡');
   const {config}=await roleConfig(d);
   return json(await organizeText({db:d,env,account:a.id,body,assets:narrow(body.text,assets.map(x=>displayAsset(x,config)))}));
  }
  const preview=reviewedPurchase(body.draft,assets,body.text);
  if(preview.issues.length)return json(preview,400);
  const state=JSON.parse(a.payload);
  mutate(state,'intake',{source:'text',rows:preview.rows.map(r=>applyAsset(r,assets.find(a=>a.id===r.shared_id)))});
  return json(preview)
 }
 if(path==='order-edit/preview'||path==='order-edit/save'){
  if(body.expected_account_id!==a.id)return json({error:'账号已变化，请重新核对'},409);
  const {token,...input}=body,state=JSON.parse(a.payload);
  const fingerprint=await hash(JSON.stringify(input));
  const replay=(p:any)=>p.fingerprint===fingerprint?json({saved:true}):json({error:'修改编号冲突，请重新核对'},409);
  const previous=editResult(state,input.request_key);
  if(previous)return replay(previous);
  const conflict=()=>json({error:'订单或库存已变化，请刷新并重新核对'},409);
  if(input.revision!==a.revision)return conflict();
  if(!Array.isArray(input.gifts)||input.gifts.length>100)throw Error('请核对赠品选择');
  const oid=state.sales.find(l=>l.id===input.id)?.order_id;
  const giftItems=[...input.gifts,...(state.gifts||[]).filter(g=>oid&&g.kind==='order'&&g.order_id===oid&&g.sent)];
  const ids=new Set<number>();
  for(const g of giftItems)if(!ids.has(g.item_id))for(const id of saleSources(state,g.item_id))ids.add(id);
  const items=state.items.filter(i=>ids.has(i.id));
  const values=(key:string)=>JSON.stringify([...new Set(items.map(i=>i[key]).filter(Boolean))]);
  stage('catalog');
  const assets=items.length?(await d.prepare("SELECT * FROM shared_assets WHERE active=1 AND (id IN (SELECT value FROM json_each(?)) OR json_extract(payload,'$.series') IN (SELECT value FROM json_each(?)) OR json_extract(payload,'$.pool_id') IN (SELECT value FROM json_each(?)))").bind(values('shared_id'),values('series'),values('pool_id')).all()).results.map(publicAsset):[];
  if(items.some(i=>i.pool_id?.startsWith('private-')))assets.push(...await ownerPrivateAssets(d,a.id));
  stage('calculate');
  const plan=planOrderEdit(state,input,assets);
  const expected=await hash(JSON.stringify([fingerprint,plan.preview]));
  if(path==='order-edit/preview')return json({...plan.preview,token:expected});
  if(token!==expected||!plan.preview.changed)return json({error:'请重新核对本次修改'},409);
  Object.assign(plan.change,{fingerprint});stage('commit');
  const saved=await d.prepare("UPDATE accounts SET payload=?,revision=revision+1 WHERE id=? AND revision=? AND status='active'").bind(JSON.stringify(plan.state),a.id,a.revision).run();
  if(!saved.meta.changes){
   const latest=await d.prepare("SELECT payload FROM accounts WHERE id=? AND status='active'").bind(a.id).first();
   const edit=latest&&editResult(JSON.parse(latest.payload),input.request_key);
   return edit?replay(edit):conflict();
  }
  return json({saved:true});
 }
 if(path==='purchase/preview'||path==='purchase/save'){
  if(body.expected_account_id!==a.id)return json({error:'账号已变化，请重新核对'},409);
  const {token,...input}=body, fingerprint=await hash(JSON.stringify(input));
  const state=JSON.parse(a.payload),previous=purchaseResult(state,input.request_key);
  const replay=(p:any)=>p?.fingerprint===fingerprint?json({change:p,saved:true}):json({error:'请求编号冲突，请重新核对'},409);
  if(previous)return replay(previous);
  if(input.revision!==a.revision)return json({error:'其他窗口已更新，请重新载入并核对变动'},409);
  const ids=new Set(input.rows?.filter((r:any)=>r.batch_id==null).map((r:any)=>r.shared_id));
  const assets=ids.size?[...(await d.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset),...await ownerPrivateAssets(d,a.id)].filter(x=>ids.has(x.id)):[];
  const expected=await hash(JSON.stringify([fingerprint,assets]));
  if(path==='purchase/save'&&token!==expected)return json({error:'预览已变化，请重新核对'},409);
  const planned=planPurchase(state,input,assets);
  if(path==='purchase/preview')return json({change:planned.change,token:expected});
  Object.assign(planned.change,{fingerprint});
  const saved=await d.prepare("UPDATE accounts SET payload=?,revision=revision+1 WHERE id=? AND revision=? AND status='active'").bind(JSON.stringify(planned.state),a.id,a.revision).run();
  if(!saved.meta.changes){const latest=await d.prepare("SELECT payload FROM accounts WHERE id=? AND status='active'").bind(a.id).first();const p=latest&&purchaseResult(JSON.parse(latest.payload),input.request_key);return p?replay(p):json({error:'其他窗口已更新，本次未保存，请重新载入核对'},409)}
  return json({change:planned.change,saved:true});
 }
 if(path==='count-cards'||path==='count-cards/preview'){
  if(body.expected_account_id!==a.id)throw Error('账号已变化，请刷新');
  body._assets=[...(await d.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset),...await ownerPrivateAssets(d,a.id)];
  if(path.endsWith('/preview'))return json(countCards(JSON.parse(a.payload),body,true));
 }
 if(path==='adjust-group/preview'){
  const before=JSON.parse(a.payload),after=structuredClone(before);
  mutate(after,'adjust-group',body);
  const ids=new Set(body.operations.map(o=>+o.item_id));
  const totals=state=>state.batches.filter(b=>ids.has(b.item_id)&&b.remaining>0).reduce((n,b)=>{
   n[b.reserved?'reserved':'available']+=b.remaining;
   if(b.cost_known===false)n.pending+=b.remaining;
   else n.cost+=b.remaining_cost;
   return n;
  },{available:0,reserved:0,pending:0,cost:0});
  return json({before:totals(before),after:totals(after)});
 }
 if(path==='gift-move/preview'){const state=JSON.parse(a.payload);mutate(state,'gift-move',body);return json({ok:true})}
 if(path==='delete-batches/preview')return json(previewBatchDeletions(JSON.parse(a.payload),body));
 if(path==='delete-batch/preview')return json(previewBatchDeletion(JSON.parse(a.payload),body));
 if(path==='correct-batch/preview')return json(previewBatchCorrection(JSON.parse(a.payload),body));
 if(['gift-expense','gift-expense/preview','reverse-loose'].includes(path)&&body.expected_account_id!==a.id)return json({error:'账号已改变，请重新登录'},409);
 if(path==='gift-expense'||path==='gift-expense/preview'||(path.startsWith('bulk-sale-new')&&body.gifts?.length)||path==='summary-sale'||path==='summary-sale/preview'){
  const current=JSON.parse(a.payload),ids=saleSources(current,body.item_id),items=current.items.filter(i=>ids.has(i.id));
  if(path.startsWith('summary-sale')&&body.cross_pool){
   if(body.expected_account_id!==a.id||!Array.isArray(body.cards)||body.cards.length>500)throw Error('请重新核对账号与卡面');
   for(const c of body.cards)if(!ids.has(c.item_id))for(const id of saleSources(current,c.item_id)){ids.add(id);items.push(current.items.find(i=>i.id===id))}
  }
  if(Array.isArray(body.gifts))for(const g of body.gifts.slice(0,100))for(const id of saleSources(current,g.item_id)){if(!ids.has(id)){ids.add(id);items.push(current.items.find(i=>i.id===id))}}
  const values=(key:string)=>JSON.stringify([...new Set(items.map(i=>i[key]).filter(Boolean))]);
  const rows=(await d.prepare(`SELECT * FROM shared_assets WHERE active=1 AND (id IN (SELECT value FROM json_each(?)) OR json_extract(payload,'$.series') IN (SELECT value FROM json_each(?)) OR json_extract(payload,'$.pool_id') IN (SELECT value FROM json_each(?)))`).bind(values('shared_id'),values('series'),values('pool_id')).all()).results;
  body._assets=[...rows.map(publicAsset),...items.some(i=>i.pool_id?.startsWith('private-'))?await ownerPrivateAssets(d,a.id):[]];
  if(path.startsWith('gift-expense')){delete body.date;if(path.endsWith('/preview'))return json(giftPlan(current,body))}
  else if(path==='summary-sale/preview')return json(previewSummarySale(current,body));
 }
 if(path==='bulk-sale-new/preview')return json(previewBulkSale(JSON.parse(a.payload),body));
 if(path==='bulk-sales/preview')return json(salesPreview(JSON.parse(a.payload),body));
 if(path.startsWith('bulk-cost')&&body.expected_account_id&&body.expected_account_id!==a.id)return json({error:'登录账号已变化，请刷新后重新核对'},409);
 const financeAssets=path==='bulk-cost'||path==='bulk-cost/preview'
  ?[...(await d.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset),...await ownerPrivateAssets(d,a.id)]:[];
 if(path==='bulk-cost/preview')return json(financePreview(JSON.parse(a.payload),body,financeAssets));
 if(path==='library/import'){if(a.role!=='owner')return json({error:'仅管理员可导入共享卡图'},403);const {config}=await roleConfig(d);const incoming=validateSharedImport(Array.isArray(body.groups)?body.groups.map(g=>({...g,ip:canonicalInput(config,g.ip)})):body.groups),statements=[];for(const p of incoming){const rows=(await d.prepare("SELECT * FROM shared_assets WHERE json_extract(payload,'$.category')=? AND json_extract(payload,'$.series')=?").bind(p.category,p.series).all()).results.filter(row=>sameRole(JSON.parse(row.payload).ip,p.ip));if(rows.length){for(const row of rows)statements.push(d.prepare('UPDATE shared_assets SET payload=? WHERE id=?').bind(JSON.stringify(replaceSharedImages(JSON.parse(row.payload),p)),row.id));const chosen=rows.find(x=>x.active)||rows[0];statements.push(d.prepare('UPDATE shared_assets SET active=1 WHERE id=?').bind(chosen.id))}else{const id=await hash(JSON.stringify([p.category,p.series,roleIdentity(p.ip)]));statements.push(d.prepare('INSERT INTO shared_assets(id,payload,active,created_at) VALUES(?,?,1,?)').bind(id,JSON.stringify(p),Date.now()))}}await d.batch(statements);return json({ok:true,count:incoming.length})}
 if(path==='library/publish'){if(a.role!=='owner')return json({error:'仅管理员可分享卡图'},403);if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>100)throw Error('每次选择1至100组卡图');const {config}=await roleConfig(d);let state=JSON.parse(a.payload),records=[],existing=(await d.prepare('SELECT * FROM shared_assets').all()).results;for(let id of [...new Set(body.ids)]){let item=state.items.find(i=>i.id===id);if(!item)throw Error('物品不存在');let p=sharedRecord(item);p.ip=canonicalInput(config,p.ip);if(!p.image&&!Object.values(JSON.parse(p.member_images)).some(Boolean))throw Error('选中物品没有图片');for(let v of [p.image,...Object.values(JSON.parse(p.member_images))])if(v&&!String(v).startsWith('/api/media/')&&!String(v).startsWith('data:image/'))throw Error('该卡图已来自共享库，无需重复分享');let matches=existing.filter(r=>{let old=JSON.parse(r.payload);return old.category===p.category&&old.series===p.series&&sameRole(old.ip,p.ip)});if(matches.length){for(const row of matches)records.push(d.prepare('UPDATE shared_assets SET payload=? WHERE id=?').bind(JSON.stringify(replaceSharedImages(JSON.parse(row.payload),p)),row.id));let chosen=matches.find(r=>r.active)||matches[0];records.push(d.prepare('UPDATE shared_assets SET active=1 WHERE id=?').bind(chosen.id))}else{let payload=JSON.stringify(p),key=await hash(JSON.stringify([p.category,p.series,roleIdentity(p.ip)]));records.push(d.prepare('INSERT INTO shared_assets(id,payload,active,created_at) VALUES(?,?,1,?) ON CONFLICT(id) DO UPDATE SET active=1').bind(key,payload,Date.now()))}}for(let n=0;n<records.length;n+=25)await d.batch(records.slice(n,n+25));return json({ok:true,count:records.length})}
 if(path==='library/unpublish'){if(a.role!=='owner')return json({error:'仅管理员可操作'},403);await d.prepare('UPDATE shared_assets SET active=0 WHERE id=?').bind(String(body.id)).run();return json({ok:true})}
 if(path==='link-card'){body._assets=(await d.prepare('SELECT * FROM shared_assets WHERE active=1').all()).results.map(publicAsset)}
 if(path==='allocate-members'){delete body._asset;if(body.shared_id){const asset=await d.prepare('SELECT * FROM shared_assets WHERE id=? AND active=1').bind(String(body.shared_id)).first();if(!asset)throw Error('公共卡款不存在');body._asset=publicAsset(asset)}}
 if(path==='intake'&&body.expected_account_id&&body.expected_account_id!==a.id)return json({error:'登录账号已变化，请刷新页面后在当前账号下重新填写'},409);
 if(path==='intake'&&body.request_key&&JSON.parse(a.payload).intake_requests?.includes(body.request_key))return json({ok:true,receipt:receiptFor(JSON.parse(a.payload),body.request_key)});
 if(path==='intake'||path==='intake/preview'){if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>500)throw Error('每批支持1至500行');let rows=await d.prepare('SELECT * FROM shared_assets WHERE active=1').all(),assets=[...rows.results.map(publicAsset),...await ownerPrivateAssets(d,a.id)];const {config}=await roleConfig(d);if(body.source==='text'){
  if(body.expected_account_id!==a.id||!body.request_key)throw Error('请重新核对登录账号和本次清单');
  const verified=reviewedPurchase(body.draft,intakeScope(assets,body.pool_ids),body.text);
  if(verified.issues.length)return json(verified,400);
  if(JSON.stringify(verified.rows)!==JSON.stringify(body.rows))throw Error('清单或卡池已变更，请重新核对');
  body.rows=verified.rows;
 }
 body.rows=body.rows.map(input=>{let r={...input};delete r._asset;delete r._intake_error;let found=r.shared_id?assets.filter(x=>x.id===r.shared_id):!r.item_id&&r.series&&r.ip?assets.filter(x=>(!r.category||x.category===r.category)&&x.series===r.series&&(sameRole(x.ip,r.ip)||!x.private_pool_id&&x.cp_id==='cp-'+standardId(config,r.ip))):[];if(r.shared_id&&!found.length)r._intake_error='卡款不存在、尚未发布或不属于当前账号，请重新选择';if(found.length>1)r._intake_error='存在多个同名卡款，请从共享卡图库明确选择';if(found.length===1&&r.member&&r.version&&!r.variant_quantities){
 const clean=v=>String(v).replace(/[· _-]/g,'').toLowerCase()
 const variants=found[0].variants.filter(v=>clean(v.name)===clean(r.member+r.version)||(r.version==='普卡'&&clean(v.name)===clean(r.member)))
 if(variants.length!==1)r._intake_error='请核对成员和版本，或从卡池中心选卡'
 else r.variant_quantities={[variants[0].id]:r.qty}
 }return found.length===1?applyAsset(r,found[0]):r});if(path==='intake/preview'){let state=JSON.parse(a.payload),start=state.batches.length;mutate(state,'intake',body);let added=state.batches.slice(start);return json({rows:body.rows.map(r=>({name:r.name,category:r.category||'未分类',series:r.series||'未分类',ip:r.ip||'未分组',qty:r.qty||Object.values(r.member_quantities||{}).join('-'),matched:!!r._asset,date:r.date||'今天（系统填入）',costKnown:r.cost_mode==='total'?r.total_cost!==''&&r.total_cost!==undefined:r.cost!==''&&r.cost!==undefined})),quantity:added.reduce((n,b)=>n+b.qty,0)})}}
 if(path==='card-package/preview'||path==='card-package/import'){
 validateCardPackage(body);if(path.endsWith('/preview'))return json({groups:previewCardPackage(JSON.parse(a.payload),body)});
 if(body.groups.length!==1)throw Error('每次保存一组卡图，方便安全续传');
 let group=body.groups[0],pre=applyCardGroup(JSON.parse(a.payload),body.id,group);if(pre.status==='skipped')return json(pre);
 let prepared=structuredClone(group);prepared.member_images={};for(const [member,data] of Object.entries(group.member_images||{})){let [header,encoded]=String(data).split(','),key=a.id+'/'+crypto.randomUUID();await imageStore(d).put(key,Uint8Array.from(atob(encoded),(c:any)=>c.charCodeAt(0)),{httpMetadata:{contentType:header.slice(5).split(';')[0]}});prepared.member_images[member]='/api/media/'+key}
 for(let attempt=0;attempt<4;attempt++){let row=await d.prepare("SELECT revision,payload FROM accounts WHERE id=? AND status='active'").bind(a.id).first();if(!row)return json({error:'账号已停用'},403);let state=JSON.parse(row.payload),result=applyCardGroup(state,body.id,prepared);if(result.status==='skipped')return json(result);let saved=await d.prepare("UPDATE accounts SET payload=?,revision=revision+1 WHERE id=? AND revision=? AND status='active'").bind(JSON.stringify(state),a.id,row.revision).run();if(saved.meta.changes)return json(result)}return json({error:'库存刚刚更新，请重试；已入库组不会重复'},409)
 }
 if(path==='account/import'){let state=validateBackup(body),existing=JSON.parse(a.payload);state.preferences=state.preferences||existing.preferences;if(existing.items.length||existing.sales.length||existing.batches.length)throw Error('仅空仓库可以导入备份，避免覆盖现有记录');const cache=new Map();async function upload(data){if(!data)return '';if(cache.has(data))return cache.get(data);let [header,b64]=data.split(','),key=a.id+'/'+crypto.randomUUID();await imageStore(db()).put(key,Uint8Array.from(atob(b64),(c:any)=>c.charCodeAt(0)),{httpMetadata:{contentType:header.slice(5).split(';')[0]}});let url='/api/media/'+key;cache.set(data,url);return url}for(let item of state.items){item.image=await upload(item.image);let images=JSON.parse(item.member_images||'{}');for(let key of Object.keys(images))images[key]=await upload(images[key]);item.member_images=JSON.stringify(images)}let result=await d.prepare("UPDATE accounts SET payload=?,revision=revision+1 WHERE id=? AND revision=? AND status='active'").bind(JSON.stringify(state),a.id,a.revision).run();if(!result.meta.changes)throw Error('仓库刚刚有更新，请刷新后再导入');return json({ok:true})}
 for(let row of body.rows||[]){if(row.image){if(!/^data:image\/(jpeg|png|webp);base64,/.test(row.image)||row.image.length>3000000)throw Error('图片格式无效或过大');let [header,data]=row.image.split(','),bytes=Uint8Array.from(atob(data),(c:any)=>c.charCodeAt(0)),key=a.id+'/'+crypto.randomUUID();await imageStore(db()).put(key,bytes,{httpMetadata:{contentType:header.slice(5).split(';')[0]}});row.image='/api/media/'+key}}
 for(let attempt=0;attempt<4;attempt++){let row=attempt===0?a:await d.prepare("SELECT revision,payload FROM accounts WHERE id=? AND status='active'").bind(a.id).first();if(!row)return json({error:'账号已停用'},403);let state=JSON.parse(row.payload);mutate(state,path,body,financeAssets);let result=await d.prepare("UPDATE accounts SET payload=?,revision=revision+1 WHERE id=? AND revision=? AND status='active'").bind(JSON.stringify(state),a.id,row.revision).run();if(result.meta.changes)return json({ok:true,...(path==='intake'?{receipt:body.request_key?receiptFor(state,body.request_key):state.intake_receipts?.at(-1)}:{})})}return json({error:'其他设备刚更新了库存，请重试'},409)
  }catch(e:any){let message=e.message||'保存失败';
 if(path.startsWith('order-edit/')){
  const code=message.match(/SQLITE_[A-Z_]+|D1_[A-Z_]+|exceededResources/i)?.[0];
  const internal=code||/database|resource limit/i.test(message)||!(e instanceof Error)||e.constructor!==Error;
  stage(code||(internal?'internal':'validation'));
  return json({error:internal?'订单服务暂时不可用':message},internal?503:400);
 }
 if(['summary-sale','summary-sale/preview','purchase/save','purchase/preview'].includes(path)){
  const id=req.headers.get('x-request-id')||'',trace=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)?id:crypto.randomUUID();
  const internal=/D1_|SQLITE|database|exceededResources/i.test(message)||e instanceof TypeError||e instanceof SyntaxError||e instanceof RangeError;
  const reason=message.match(/SQLITE_[A-Z_]+|D1_[A-Z_]+|exceededResources/i)?.[0]||(internal?'internal':e.status===409?'conflict':'validation');
  console.error(JSON.stringify({stage:path,trace,ray:req.headers.get('cf-ray'),reason}));
  return json({error:internal?(path.endsWith('preview')?'暂时无法预览，请稍后再试':'保存结果待确认，请核查原请求'):message,trace},internal?503:[403,404,409].includes(e.status)?e.status:400);
 }if(/UNIQUE constraint/.test(message))message=path.startsWith('link-import/')?'目录存在冲突，请关联已有卡池或核查原请求':path.startsWith('private-pools/')?'该私人卡池已存在，请刷新目录后继续编辑原卡池':'用户名已被使用，请换一个';else if(/D1_|SQLITE|database/i.test(message))return json({error:'保存结果待确认，请核查原请求结果'},503);return json({error:message,...(e.issues?{issues:e.issues}:{})},[403,404,409].includes(e.status)?e.status:400)}}
